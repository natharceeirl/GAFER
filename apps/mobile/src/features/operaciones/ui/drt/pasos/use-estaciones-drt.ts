import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import type {
  ActaServicioDrtBorrador,
  ActividadDrt,
  EstadoEstacionPlanilla,
  EstadoFisicoEstacion,
  ItemEstacionPlanilla,
  PorcentajeConsumo,
  TipoCeboDrt,
  TipoDispositivoElegible,
} from '@gafer/contracts';
import { tipoEstacionDe } from '@gafer/contracts';
import {
  actualizarCantidadGramosEstacion,
  actualizarConsumoEstacion,
  actualizarEstadoEstacion,
  actualizarEstadoFisicoEstacion,
  aplicarPrimeraVisita,
  cambiarTipoDispositivoEstacion,
  copiarCeboALote,
  crearEstacionDrt,
  esTrampa,
} from '../../../model/estaciones-drt';
import {
  estacionDesdeServidor,
  ubicarEstacion,
  type EstacionMapa,
  type EstacionServidor,
} from '../../../model/mapa-estaciones';
import type { Faltante } from '../../../model/acta-faltantes';
import { ceboParaEstacion, type CeboVisita } from '../../../model/drt-visita';
import type { AccionesEstacion } from '../EstacionCard';
import type { ResumenEstaciones } from '../estaciones-ui';
import { LABELS_CEBO } from './constantes';

export interface UseEstacionesDrtParams {
  acta: ActaServicioDrtBorrador;
  setActa: React.Dispatch<React.SetStateAction<ActaServicioDrtBorrador>>;
  estaBloqueadaRef: React.MutableRefObject<boolean>;
  tecnicoNombre: string;
  faltantes: readonly Faltante[];
  faltantesVisibles: readonly Faltante[];
  scrollRef: React.RefObject<ScrollView | null>;
  /** Cebo de la visita: lo copian las estaciones de cebo nuevas y la instalación inicial. */
  ceboVisitaRef?: React.MutableRefObject<CeboVisita | undefined>;
  /**
   * Elegir sola una estación cuando no hay ninguna (por defecto sí). El recorrido en celular lo apaga: con una
   * estación elegida el plano se achica y el primer toque caería en un vacío que la suelta.
   */
  autoSeleccionar?: boolean;
}

/**
 * Estado y mutadores compartidos de la planilla de estaciones DRT (tablero, tarjeta activa,
 * primera visita, réplica de cebo, posiciones y scroll a tarjeta). Reutilizado por el flujo
 * unificado en FormularioCampoScreen y por FormularioDrtScreen.
 */
export function useEstacionesDrt({
  acta,
  setActa,
  estaBloqueadaRef,
  tecnicoNombre,
  faltantes,
  faltantesVisibles,
  scrollRef,
  ceboVisitaRef,
  autoSeleccionar = true,
}: UseEstacionesDrtParams) {
  const [estacionSeleccionada, setEstacionSeleccionada] = useState<number | null>(null);
  const autoSeleccionSuspendida = useRef(false);
  const [cantidadAgregar, setCantidadAgregar] = useState(1);
  const yTarjetaEstacion = useRef<number | null>(null);
  const yCuerpoPaso = useRef(0);
  const ultimaActaRef = useRef(acta);
  ultimaActaRef.current = acta;

  const metaActualizacionEstacion = useCallback(
    () => ({
      actualizadoEn: new Date().toISOString(),
      actualizadoPor: tecnicoNombre,
    }),
    [tecnicoNombre],
  );

  const metricasEstaciones = useMemo(() => {
    let sinActividad = 0;
    let conConsumo = 0;
    let sinAcceso = 0;
    let extraviada = 0;
    let totalConsumoGramos = 0;
    let totalRepuestoGramos = 0;

    for (const est of acta.planillaEstaciones) {
      if (est.estado === 'SIN_ACTIVIDAD') sinActividad++;
      else if (est.estado === 'CON_CONSUMO') {
        conConsumo++;
        totalConsumoGramos += est.consumoGramos || 0;
        totalRepuestoGramos += est.cantidadReposicion ?? est.repuestoGramos ?? 0;
      } else if (est.estado === 'SIN_ACCESO') sinAcceso++;
      else if (est.estado === 'EXTRAVIADA') extraviada++;
    }

    return {
      total: acta.planillaEstaciones.length,
      sinActividad,
      conConsumo,
      sinAcceso,
      extraviada,
      totalConsumoGramos,
      totalRepuestoGramos,
    };
  }, [acta.planillaEstaciones]);

  const actualizarConteoDesdePlanilla = useCallback(() => {
    if (estaBloqueadaRef.current) return;
    setActa((prev) => ({
      ...prev,
      cebosConsumidos: metricasEstaciones.conConsumo,
      cebosRepuestos: metricasEstaciones.conConsumo,
    }));
  }, [estaBloqueadaRef, metricasEstaciones.conConsumo, setActa]);

  const handleTogglePrimeraVisita = useCallback(
    (esPrimera: boolean) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const estacionesActualizadas = aplicarPrimeraVisita(
          prev.planillaEstaciones,
          esPrimera,
          { tipoCebo: prev.tipoCebo },
          meta,
        );
        return {
          ...prev,
          primeraVisita: esPrimera,
          actividad: esPrimera
            ? 'INSTALACION'
            : prev.actividad === 'INSTALACION'
              ? 'MONITOREO'
              : prev.actividad,
          planillaEstaciones: estacionesActualizadas,
        };
      });
    },
    [estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  /**
   * La Actividad decide si la visita es la primera: Instalación equivale a primera visita (se instalan estaciones
   * con el cebo de la visita y no se evalúa consumo). Cualquier otra actividad es una visita de seguimiento.
   */
  const handleCambiarActividad = useCallback(
    (actividad: ActividadDrt) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      const esPrimera = actividad === 'INSTALACION';
      setActa((prev) => {
        const cambiaPrimera = !!prev.primeraVisita !== esPrimera;
        return {
          ...prev,
          actividad,
          primeraVisita: esPrimera,
          planillaEstaciones: cambiaPrimera
            ? aplicarPrimeraVisita(
                prev.planillaEstaciones,
                esPrimera,
                { tipoCebo: prev.tipoCebo, ...ceboParaEstacion(ceboVisitaRef?.current) },
                meta,
              )
            : prev.planillaEstaciones,
        };
      });
    },
    [ceboVisitaRef, estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  const handleCopiarCeboATodas = useCallback(() => {
    if (estaBloqueadaRef.current) return;
    const actual = ultimaActaRef.current;
    if (actual.planillaEstaciones.length === 0) return;
    // Las trampas no llevan cebo (GAF-102): se replica desde la primera estación de cebo raticida.
    const ref = actual.planillaEstaciones.find((e) => !esTrampa(e));
    if (!ref) {
      Alert.alert('Sin estaciones de cebo', 'Todas las estaciones son trampas: no llevan formulación de cebo.');
      return;
    }
    const tipoCebo = ref.tipoCebo || actual.tipoCebo;
    if (!tipoCebo || !ref.cantidadGramos || !ref.lote?.trim() || !ref.vencimiento) {
      Alert.alert(
        'Complete la primera estación de cebo',
        `Indique tipo de cebo, gramos, lote y vencimiento de la estación #${ref.numero} antes de replicarlos a las demás.`,
      );
      return;
    }
    const cebo = {
      tipoCebo,
      cantidadGramos: ref.cantidadGramos,
      lote: ref.lote,
      vencimiento: ref.vencimiento,
    };
    const meta = metaActualizacionEstacion();

    setActa((prev) => ({
      ...prev,
      planillaEstaciones: copiarCeboALote(prev.planillaEstaciones, cebo, meta),
    }));

    Alert.alert(
      'Cebo replicado',
      `Se aplicó la formulación (${LABELS_CEBO[cebo.tipoCebo as TipoCeboDrt] ?? cebo.tipoCebo}, ${cebo.cantidadGramos} g, lote ${cebo.lote}, venc. ${cebo.vencimiento}) a todas las estaciones de cebo raticida.`,
    );
  }, [estaBloqueadaRef, metaActualizacionEstacion, setActa]);

  const cambiarEstadoEstacion = (numero: number, nuevoEstado: EstadoEstacionPlanilla) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? actualizarEstadoEstacion(est, nuevoEstado, meta) : est,
      ),
    }));
  };

  const cambiarConsumoPorcentaje = (
    numero: number,
    huboConsumo: boolean,
    porcentaje?: PorcentajeConsumo,
  ) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? actualizarConsumoEstacion(est, huboConsumo, porcentaje, meta) : est,
      ),
    }));
  };

  const cambiarCantidadGramosEstacion = (numero: number, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? actualizarCantidadGramosEstacion(est, gramos, meta) : est,
      ),
    }));
  };

  const cambiarEstadoFisico = (numero: number, estadoFisico: EstadoFisicoEstacion) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero
          ? actualizarEstadoFisicoEstacion(est, estadoFisico, undefined, meta)
          : est,
      ),
    }));
  };

  const cambiarPlanoEstacion = (est: ItemEstacionPlanilla, planoId: string | undefined) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((e) => {
        if (e.numero !== est.numero) return e;
        // Cambiar de plano invalida el lugar sobre la imagen del plano anterior.
        const { planoId: _anterior, posicionEnImagen: _pos, estacionId: _id, reubicada: _r, ...resto } = e as EstacionMapa;
        return planoId ? { ...resto, planoId, ...meta } : { ...resto, ...meta };
      }),
    }));
  };

  const cambiarTipoDispositivo = (numero: number, tipo: TipoDispositivoElegible) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? cambiarTipoDispositivoEstacion(est, tipo, meta) : est,
      ),
    }));
  };

  const cambiarDatoEstacion = <K extends keyof ItemEstacionPlanilla>(
    numero: number,
    campo: K,
    valor: ItemEstacionPlanilla[K],
  ) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? { ...est, [campo]: valor, ...meta } : est,
      ),
    }));
  };

  const cambiarConsumoEstacion = (numero: number, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const valorSeguro = Number.isFinite(gramos) && gramos >= 0 ? gramos : 0;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? { ...est, consumoGramos: valorSeguro, ...meta } : est,
      ),
    }));
  };

  const cambiarRepuestoEstacion = (numero: number, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const valorSeguro = Number.isFinite(gramos) && gramos >= 0 ? gramos : 0;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero
          ? { ...est, repuestoGramos: valorSeguro, cantidadReposicion: valorSeguro, ...meta }
          : est,
      ),
    }));
  };

  const cambiarNotaEstacion = (numero: number, observaciones: string) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? { ...est, observaciones, ...meta } : est,
      ),
    }));
  };

  /** Pone una estación del borrador en un lugar del plano (0 a 1); marca "reubicada" si ya tenía otro en el servidor. */
  const ubicarEstacionEnPlano = useCallback(
    (numero: number, planoId: string, posicion: { x: number; y: number }, servidor: readonly EstacionServidor[]) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => ({
        ...prev,
        planillaEstaciones: prev.planillaEstaciones.map((e) =>
          e.numero === numero ? { ...ubicarEstacion(e as EstacionMapa, planoId, posicion, servidor), ...meta } : e,
        ),
      }));
    },
    [estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  /** Estación nueva puesta desde el mapa (se instala en esta visita, con su tipo y lugar). */
  const crearEstacionEnMapa = useCallback(
    (datos: {
      numero: number;
      tipoDispositivo: TipoDispositivoElegible;
      planoId: string;
      posicion: { x: number; y: number };
      /** Recorrido: la estación nace con este estado físico (Bueno), sin pedirlo después. */
      estadoFisico?: EstadoFisicoEstacion;
      /** false: la estación se crea sin elegirla (celular en Editar: el plano sigue libre para crear la siguiente). */
      seleccionar?: boolean;
    }) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        if (prev.planillaEstaciones.some((e) => e.numero === datos.numero)) return prev;
        const nueva: EstacionMapa = {
          ...crearEstacionDrt(datos.numero, {
            esInstalacion: true,
            tipoDispositivo: datos.tipoDispositivo,
            tipoEstacion: tipoEstacionDe(datos.tipoDispositivo),
            ...(datos.tipoDispositivo === 'CEBO_RATICIDA' ? ceboParaEstacion(ceboVisitaRef?.current) : {}),
            ...(datos.estadoFisico ? { estadoFisico: datos.estadoFisico } : {}),
            ...meta,
          }),
          planoId: datos.planoId,
          posicionEnImagen: datos.posicion,
        };
        return {
          ...prev,
          planillaEstaciones: [...prev.planillaEstaciones, nueva].sort((a, b) => a.numero - b.numero),
        };
      });
      if (datos.seleccionar === false) autoSeleccionSuspendida.current = true;
      else {
        autoSeleccionSuspendida.current = false;
        setEstacionSeleccionada(datos.numero);
      }
    },
    [ceboVisitaRef, estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  /** Suma al borrador estaciones del servidor (en su lugar actual) para registrar su inspección de esta visita. */
  const vincularEstacionesDelPlano = useCallback(
    (planoId: string, estaciones: readonly EstacionServidor[]) => {
      if (estaBloqueadaRef.current || estaciones.length === 0) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const porNumero = new Map<number, EstacionMapa>(prev.planillaEstaciones.map((e) => [e.numero, e as EstacionMapa]));
        for (const s of estaciones) {
          if (!s.posicion) continue;
          const existente = porNumero.get(s.numero);
          porNumero.set(
            s.numero,
            existente
              ? { ...ubicarEstacion(existente, planoId, s.posicion, [s]), ...meta }
              : estacionDesdeServidor(s, planoId, {
                  esInstalacion: !!prev.primeraVisita,
                  cebo: ceboParaEstacion(ceboVisitaRef?.current),
                  meta,
                }),
          );
        }
        return {
          ...prev,
          planillaEstaciones: [...porNumero.values()].sort((a, b) => a.numero - b.numero),
        };
      });
    },
    [ceboVisitaRef, estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  /**
   * Quita una estación del plano de esta visita. Si el servidor ya la conoce (o ya se enlazó con ella) se marca como
   * retirada y se envía así; si solo existía en el borrador, se descarta sin dejar rastro.
   */
  const retirarEstacion = useCallback(
    (numero: number, existeEnServidor: boolean) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const est = prev.planillaEstaciones.find((e) => e.numero === numero) as EstacionMapa | undefined;
        if (!est) return prev;
        const conocida = existeEnServidor || Boolean(est.estacionId);
        return {
          ...prev,
          planillaEstaciones: conocida
            ? prev.planillaEstaciones.map((e) => (e.numero === numero ? { ...e, retirada: true, ...meta } : e))
            : prev.planillaEstaciones.filter((e) => e.numero !== numero),
        };
      });
    },
    [estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  const agregarEstaciones = useCallback(
    (cantidad = 1, opciones?: { estadoFisico?: EstadoFisicoEstacion }) => {
      if (estaBloqueadaRef.current) return;
      const ultima = ultimaActaRef.current.planillaEstaciones;
      autoSeleccionSuspendida.current = false;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const actuales = [...prev.planillaEstaciones];
        const ultimoNumero = actuales.length > 0 ? actuales[actuales.length - 1].numero : 0;
        const nuevas: ItemEstacionPlanilla[] = [];
        for (let i = 1; i <= cantidad; i++) {
          nuevas.push(
            crearEstacionDrt(ultimoNumero + i, {
              esInstalacion: !!prev.primeraVisita,
              ...ceboParaEstacion(ceboVisitaRef?.current),
              // Recorrido en una instalación: la estación nace en buen estado; solo falta ubicarla.
              ...(opciones?.estadoFisico && prev.primeraVisita ? { estadoFisico: opciones.estadoFisico } : {}),
              ...meta,
            }),
          );
        }
        return {
          ...prev,
          planillaEstaciones: [...actuales, ...nuevas],
        };
      });
      // Después de sumar la estación: así no hay un instante con una elección que la lista aún no contiene.
      setEstacionSeleccionada((ultima.length > 0 ? ultima[ultima.length - 1].numero : 0) + 1);
    },
    [ceboVisitaRef, estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  const accionesRef = useRef<AccionesEstacion | null>(null);
  accionesRef.current = {
    cambiarDato: cambiarDatoEstacion,
    cambiarEstado: cambiarEstadoEstacion,
    cambiarPorcentaje: (numero, porcentaje) => cambiarConsumoPorcentaje(numero, true, porcentaje),
    cambiarGramosBase: cambiarCantidadGramosEstacion,
    cambiarEstadoFisico,
    cambiarConsumo: cambiarConsumoEstacion,
    cambiarRepuesto: cambiarRepuestoEstacion,
    cambiarNota: cambiarNotaEstacion,
    cambiarPlano: cambiarPlanoEstacion,
    cambiarTipoDispositivo,
  };
  const accionesEstacion = useMemo<AccionesEstacion>(
    () => ({
      cambiarDato: (numero, campo, valor) => accionesRef.current?.cambiarDato(numero, campo, valor),
      cambiarEstado: (numero, estado) => accionesRef.current?.cambiarEstado(numero, estado),
      cambiarPorcentaje: (numero, p) => accionesRef.current?.cambiarPorcentaje(numero, p),
      cambiarGramosBase: (numero, g) => accionesRef.current?.cambiarGramosBase(numero, g),
      cambiarEstadoFisico: (numero, ef) => accionesRef.current?.cambiarEstadoFisico(numero, ef),
      cambiarConsumo: (numero, g) => accionesRef.current?.cambiarConsumo(numero, g),
      cambiarRepuesto: (numero, g) => accionesRef.current?.cambiarRepuesto(numero, g),
      cambiarNota: (numero, t) => accionesRef.current?.cambiarNota(numero, t),
      cambiarPlano: (est, planoId) => accionesRef.current?.cambiarPlano(est, planoId),
    cambiarTipoDispositivo: (numero, tipo) => accionesRef.current?.cambiarTipoDispositivo(numero, tipo),
    }),
    [],
  );

  const faltantesPorEstacion = useMemo(() => {
    const cuenta = new Map<number, number>();
    for (const f of faltantes) {
      const m = /^estacion\.(\d+)$/.exec(f.campo);
      if (m) cuenta.set(Number(m[1]), (cuenta.get(Number(m[1])) ?? 0) + 1);
    }
    return cuenta;
  }, [faltantes]);

  const estacionActiva = useMemo(
    () => acta.planillaEstaciones.find((e) => e.numero === estacionSeleccionada) ?? null,
    [acta.planillaEstaciones, estacionSeleccionada],
  );

  const vecinas = useMemo(() => {
    const lista = acta.planillaEstaciones;
    const i = lista.findIndex((e) => e.numero === estacionSeleccionada);
    return {
      anterior: i > 0 ? lista[i - 1].numero : null,
      siguiente: i >= 0 && i < lista.length - 1 ? lista[i + 1].numero : null,
    };
  }, [acta.planillaEstaciones, estacionSeleccionada]);

  const mensajesEstacionActiva = useMemo(
    () =>
      faltantesVisibles
        .filter((f) => f.campo === `estacion.${estacionSeleccionada}`)
        .map((f) => f.mensaje),
    [faltantesVisibles, estacionSeleccionada],
  );

  const resumenEstaciones = useMemo<ResumenEstaciones>(() => {
    const r: ResumenEstaciones = {
      total: acta.planillaEstaciones.length,
      intactas: 0,
      conConsumo: 0,
      sinAcceso: 0,
      extraviadas: 0,
      incompletas: 0,
    };
    for (const est of acta.planillaEstaciones) {
      if (faltantesPorEstacion.has(est.numero)) {
        r.incompletas++;
      } else if (est.estado === 'SIN_ACTIVIDAD') r.intactas++;
      else if (est.estado === 'CON_CONSUMO') r.conConsumo++;
      else if (est.estado === 'SIN_ACCESO') r.sinAcceso++;
      else if (est.estado === 'EXTRAVIADA') r.extraviadas++;
    }
    return r;
  }, [acta.planillaEstaciones, faltantesPorEstacion]);

  useEffect(() => {
    const lista = acta.planillaEstaciones;
    if (lista.length === 0) {
      autoSeleccionSuspendida.current = false;
      if (estacionSeleccionada !== null) setEstacionSeleccionada(null);
      return;
    }
    if (estacionSeleccionada === null || !lista.some((e) => e.numero === estacionSeleccionada)) {
      // Celular: deseleccionar o crear sin elegir deja el plano libre; no se vuelve a elegir sola.
      if (autoSeleccionSuspendida.current || !autoSeleccionar) {
        if (estacionSeleccionada !== null) setEstacionSeleccionada(null);
        return;
      }
      setEstacionSeleccionada((lista.find((e) => faltantesPorEstacion.has(e.numero)) ?? lista[0]).numero);
    }
  }, [acta.planillaEstaciones, estacionSeleccionada, faltantesPorEstacion, autoSeleccionar]);

  const desplazarATarjetaEstacion = useCallback(() => {
    setTimeout(() => {
      try {
        const y = yTarjetaEstacion.current;
        if (y === null) return;
        scrollRef.current?.scrollTo({
          y: Math.max(0, yCuerpoPaso.current + y - 8),
          animated: true,
        });
      } catch {
        // Sin ScrollView montado la estación queda elegida igual; solo no se desplaza la pantalla.
      }
    }, 80);
  }, [scrollRef]);

  /** Elige la estación sin desplazar la pantalla (el recorrido no usa el scroll del formulario). */
  const elegirEstacion = useCallback((numero: number) => {
    autoSeleccionSuspendida.current = false;
    setEstacionSeleccionada(numero);
  }, []);

  /** Deja el recorrido sin estación elegida (celular: el plano toma todo el alto). */
  const deseleccionarEstacion = useCallback(() => {
    autoSeleccionSuspendida.current = true;
    setEstacionSeleccionada(null);
  }, []);

  const seleccionarEstacion = useCallback(
    (numero: number) => {
      autoSeleccionSuspendida.current = false;
      setEstacionSeleccionada(numero);
      desplazarATarjetaEstacion();
    },
    [desplazarATarjetaEstacion],
  );

  const onLayoutCuerpoEstaciones = useCallback((y: number) => {
    yCuerpoPaso.current = y;
  }, []);

  const onLayoutTarjetaEstacion = useCallback((y: number) => {
    yTarjetaEstacion.current = y;
  }, []);

  return {
    metricasEstaciones,
    actualizarConteoDesdePlanilla,
    handleTogglePrimeraVisita,
    handleCambiarActividad,
    handleCopiarCeboATodas,
    agregarEstaciones,
    accionesEstacion,
    estacionSeleccionada,
    seleccionarEstacion,
    elegirEstacion,
    deseleccionarEstacion,
    retirarEstacion,
    cantidadAgregar,
    setCantidadAgregar,
    estacionActiva,
    vecinas,
    mensajesEstacionActiva,
    faltantesPorEstacion,
    resumenEstaciones,
    ubicarEstacionEnPlano,
    crearEstacionEnMapa,
    vincularEstacionesDelPlano,
    onLayoutCuerpoEstaciones,
    onLayoutTarjetaEstacion,
  };
}
