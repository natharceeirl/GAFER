import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { avisar } from '../../../../../shared/ui/AvisoBreve';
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
  cambiarActividadEstaciones,
  cambiarTipoDispositivoEstacion,
  conReposicionSegunActividad,
  copiarCeboALote,
  claveEstacion,
  crearEstacionDrt,
  esTrampa,
  marcarNoInspeccionadas,
} from '../../../model/estaciones-drt';
import {
  estacionDesdeServidor,
  numeroAlUbicar,
  siguienteNumeroLibre,
  ubicarEstacion,
  type EstacionMapa,
  type EstacionServidor,
} from '../../../model/mapa-estaciones';
import { claveEstacionDeFaltante, type Faltante } from '../../../model/acta-faltantes';
import { calcularResultadosDrt, ceboParaEstacion, type CeboVisita } from '../../../model/drt-visita';
import type { AccionesEstacion } from '../EstacionCard';
import type { ResumenEstaciones } from '../estaciones-ui';
import { etiquetasCebo, useEtiquetasFormulario } from '../../../model/etiquetas-formulario';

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
  /**
   * Una estación cambió de clave (sin plano que se ubica en uno, renumerada si su número ya estaba ocupado): lo que
   * se guarda aparte por clave (p. ej. el cebo propio) la sigue.
   */
  onClaveCambiada?: (anterior: string, nueva: string) => void;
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
  onClaveCambiada,
}: UseEstacionesDrtParams) {
  const [estacionSeleccionada, setEstacionSeleccionada] = useState<string | null>(null);
  const autoSeleccionSuspendida = useRef(false);
  const [cantidadAgregar, setCantidadAgregar] = useState(1);
  const yTarjetaEstacion = useRef<number | null>(null);
  const yCuerpoPaso = useRef(0);
  const ultimaActaRef = useRef(acta);
  ultimaActaRef.current = acta;
  const onClaveCambiadaRef = useRef(onClaveCambiada);
  onClaveCambiadaRef.current = onClaveCambiada;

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
      } else if (est.estado === 'SIN_ACCESO') sinAcceso++;
      else if (est.estado === 'EXTRAVIADA') extraviada++;
      totalRepuestoGramos += est.cantidadReposicion ?? est.repuestoGramos ?? 0;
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
      cebosRepuestos: calcularResultadosDrt(prev.planillaEstaciones).cebosRepuestos,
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
   * Instalación equivale a primera visita: las estaciones nuevas nacen instaladas con el cebo de la visita. Cambiar la
   * actividad no borra lo registrado ni convierte en nuevas las que el plano ya tenía.
   */
  const handleCambiarActividad = useCallback(
    (actividad: ActividadDrt) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      const esPrimera = actividad === 'INSTALACION';
      setActa((prev) => ({
        ...prev,
        actividad,
        primeraVisita: esPrimera,
        planillaEstaciones: cambiarActividadEstaciones(
          prev.planillaEstaciones,
          actividad,
          { tipoCebo: prev.tipoCebo, ...ceboParaEstacion(ceboVisitaRef?.current) },
          meta,
        ),
      }));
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
      avisar('Sin estaciones de cebo: todas son trampas y no llevan formulación de cebo.');
      return;
    }
    const tipoCebo = ref.tipoCebo || actual.tipoCebo;
    if (!tipoCebo || !ref.cantidadGramos || !ref.lote?.trim() || !ref.vencimiento) {
      avisar(
        `Complete la primera estación de cebo: indique tipo de cebo, gramos, lote y vencimiento de la estación #${ref.numero} antes de replicarlos a las demás.`,
        { tipo: 'error' },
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

    avisar(
      `Cebo replicado. Se aplicó la formulación (${etiquetasCebo(useEtiquetasFormulario.getState().etiquetas)[cebo.tipoCebo as TipoCeboDrt] ?? cebo.tipoCebo}, ${cebo.cantidadGramos} g, lote ${cebo.lote}, venc. ${cebo.vencimiento}) a todas las estaciones de cebo raticida.`,
    );
  }, [estaBloqueadaRef, metaActualizacionEstacion, setActa]);

  const cambiarEstadoEstacion = (clave: string, nuevoEstado: EstadoEstacionPlanilla) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? conReposicionSegunActividad(est, actualizarEstadoEstacion(est, nuevoEstado, meta), prev.actividad) : est,
      ),
    }));
  };

  const cambiarConsumoPorcentaje = (
    clave: string,
    huboConsumo: boolean,
    porcentaje?: PorcentajeConsumo,
  ) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? conReposicionSegunActividad(est, actualizarConsumoEstacion(est, huboConsumo, porcentaje, meta), prev.actividad) : est,
      ),
    }));
  };

  const cambiarCantidadGramosEstacion = (clave: string, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? actualizarCantidadGramosEstacion(est, gramos, meta) : est,
      ),
    }));
  };

  const cambiarEstadoFisico = (clave: string, estadoFisico: EstadoFisicoEstacion) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave
          ? actualizarEstadoFisicoEstacion(est, estadoFisico, undefined, meta)
          : est,
      ),
    }));
  };

  const cambiarPlanoEstacion = (est: ItemEstacionPlanilla, planoId: string | undefined) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    const claveVieja = claveEstacion(est);
    // La clave cambia con el plano: la selección acompaña a la estación.
    setEstacionSeleccionada((actual) => (actual === claveVieja ? claveEstacion({ planoId, numero: est.numero }) : actual));
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((e) => {
        if (claveEstacion(e) !== claveVieja) return e;
        // Cambiar de plano invalida el lugar sobre la imagen del plano anterior.
        const { planoId: _anterior, posicionEnImagen: _pos, estacionId: _id, reubicada: _r, ...resto } = e as EstacionMapa;
        return planoId ? { ...resto, planoId, ...meta } : { ...resto, ...meta };
      }),
    }));
  };

  const cambiarTipoDispositivo = (clave: string, tipo: TipoDispositivoElegible) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? cambiarTipoDispositivoEstacion(est, tipo, meta) : est,
      ),
    }));
  };

  const cambiarDatoEstacion = <K extends keyof ItemEstacionPlanilla>(
    clave: string,
    campo: K,
    valor: ItemEstacionPlanilla[K],
  ) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? { ...est, [campo]: valor, ...meta } : est,
      ),
    }));
  };

  const cambiarConsumoEstacion = (clave: string, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const valorSeguro = Number.isFinite(gramos) && gramos >= 0 ? gramos : 0;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? { ...est, consumoGramos: valorSeguro, ...meta } : est,
      ),
    }));
  };

  const cambiarRepuestoEstacion = (clave: string, gramos: number) => {
    if (estaBloqueadaRef.current) return;
    const valorSeguro = Number.isFinite(gramos) && gramos >= 0 ? gramos : 0;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave
          ? { ...est, repuestoGramos: valorSeguro, cantidadReposicion: valorSeguro, ...meta }
          : est,
      ),
    }));
  };

  const cambiarNotaEstacion = (clave: string, observaciones: string) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        claveEstacion(est) === clave ? { ...est, observaciones, ...meta } : est,
      ),
    }));
  };

  /** Pone una estación del borrador en un lugar del plano (0 a 1); marca "reubicada" si ya tenía otro en el servidor. */
  const ubicarEstacionEnPlano = useCallback(
    (clave: string, planoId: string, posicion: { x: number; y: number }, servidor: readonly EstacionServidor[]) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      // Ubicar una estación sin plano le da el plano (y con él una clave nueva): la selección la acompaña.
      const previa = ultimaActaRef.current.planillaEstaciones.find((e) => claveEstacion(e) === clave);
      if (previa && !previa.planoId) {
        const numero = numeroAlUbicar(previa as EstacionMapa, planoId, ultimaActaRef.current.planillaEstaciones as EstacionMapa[], servidor);
        const nueva = claveEstacion({ planoId, numero });
        setEstacionSeleccionada((actual) => (actual === clave ? nueva : actual));
        onClaveCambiadaRef.current?.(clave, nueva);
      }
      setActa((prev) => ({
        ...prev,
        planillaEstaciones: prev.planillaEstaciones
          .map((e) => {
            if (claveEstacion(e) !== clave) return e;
            // Sin plano y con el número ya usado en el plano: se renumera en vez de dejar una clave repetida.
            const numero = numeroAlUbicar(e as EstacionMapa, planoId, prev.planillaEstaciones as EstacionMapa[], servidor);
            return { ...ubicarEstacion({ ...(e as EstacionMapa), numero }, planoId, posicion, servidor), ...meta };
          })
          .sort((x, y) => x.numero - y.numero),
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
        if (prev.planillaEstaciones.some((e) => claveEstacion(e) === claveEstacion({ planoId: datos.planoId, numero: datos.numero }))) {
          return prev;
        }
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
        setEstacionSeleccionada(claveEstacion({ planoId: datos.planoId, numero: datos.numero }));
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
        const porClave = new Map<string, EstacionMapa>(prev.planillaEstaciones.map((e) => [claveEstacion(e), e as EstacionMapa]));
        for (const s of estaciones) {
          const clave = claveEstacion({ planoId, numero: s.numero });
          const existente = porClave.get(clave);
          porClave.set(
            clave,
            existente
              ? { ...(s.posicion ? ubicarEstacion(existente, planoId, s.posicion, [s]) : { ...existente, estacionId: s.estacionId }), ...meta }
              : estacionDesdeServidor(s, planoId, {
                  // Ya estaba instalada: en una ampliación se inspecciona, no se vuelve a instalar.
                  esInstalacion: false,
                  cebo: ceboParaEstacion(ceboVisitaRef?.current),
                  meta,
                }),
          );
        }
        return {
          ...prev,
          planillaEstaciones: [...porClave.values()].sort((a, b) => a.numero - b.numero),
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
    (clave: string, existeEnServidor: boolean) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const est = prev.planillaEstaciones.find((e) => claveEstacion(e) === clave) as EstacionMapa | undefined;
        if (!est) return prev;
        const conocida = existeEnServidor || Boolean(est.estacionId);
        return {
          ...prev,
          planillaEstaciones: conocida
            ? prev.planillaEstaciones.map((e) => (claveEstacion(e) === clave ? { ...e, retirada: true, ...meta } : e))
            : prev.planillaEstaciones.filter((e) => claveEstacion(e) !== clave),
        };
      });
    },
    [estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  /** Deja sin inspección, con su motivo, las estaciones que no se revisaron en esta visita. */
  const marcarPendientesNoInspeccionadas = useCallback(
    (motivo: string) => {
      if (estaBloqueadaRef.current) return;
      const meta = metaActualizacionEstacion();
      setActa((prev) => ({ ...prev, planillaEstaciones: marcarNoInspeccionadas(prev.planillaEstaciones, motivo, meta) }));
    },
    [estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  const agregarEstaciones = useCallback(
    (cantidad = 1, opciones?: { estadoFisico?: EstadoFisicoEstacion }) => {
      if (estaBloqueadaRef.current) return;
      // La numeración es por plano: la estación de la Lista nace sin plano y toma el siguiente número libre entre ellas.
      const primerNumero = siguienteNumeroLibre(ultimaActaRef.current.planillaEstaciones as EstacionMapa[], []);
      autoSeleccionSuspendida.current = false;
      const meta = metaActualizacionEstacion();
      setActa((prev) => {
        const actuales = [...prev.planillaEstaciones];
        const nuevas: ItemEstacionPlanilla[] = [];
        for (let i = 1; i <= cantidad; i++) {
          const numero = siguienteNumeroLibre([...actuales, ...nuevas] as EstacionMapa[], []);
          if (numero === null) break;
          nuevas.push(
            crearEstacionDrt(numero, {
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
          planillaEstaciones: [...actuales, ...nuevas].sort((a, b) => a.numero - b.numero),
        };
      });
      // Después de sumar la estación: así no hay un instante con una elección que la lista aún no contiene.
      if (primerNumero !== null) setEstacionSeleccionada(claveEstacion({ numero: primerNumero }));
    },
    [ceboVisitaRef, estaBloqueadaRef, metaActualizacionEstacion, setActa],
  );

  const accionesRef = useRef<AccionesEstacion | null>(null);
  accionesRef.current = {
    cambiarDato: cambiarDatoEstacion,
    cambiarEstado: cambiarEstadoEstacion,
    cambiarPorcentaje: (clave, porcentaje) => cambiarConsumoPorcentaje(clave, true, porcentaje),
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
      cambiarDato: (clave, campo, valor) => accionesRef.current?.cambiarDato(clave, campo, valor),
      cambiarEstado: (clave, estado) => accionesRef.current?.cambiarEstado(clave, estado),
      cambiarPorcentaje: (clave, p) => accionesRef.current?.cambiarPorcentaje(clave, p),
      cambiarGramosBase: (clave, g) => accionesRef.current?.cambiarGramosBase(clave, g),
      cambiarEstadoFisico: (clave, ef) => accionesRef.current?.cambiarEstadoFisico(clave, ef),
      cambiarConsumo: (clave, g) => accionesRef.current?.cambiarConsumo(clave, g),
      cambiarRepuesto: (clave, g) => accionesRef.current?.cambiarRepuesto(clave, g),
      cambiarNota: (clave, t) => accionesRef.current?.cambiarNota(clave, t),
      cambiarPlano: (est, planoId) => accionesRef.current?.cambiarPlano(est, planoId),
      cambiarTipoDispositivo: (clave, tipo) => accionesRef.current?.cambiarTipoDispositivo(clave, tipo),
    }),
    [],
  );

  const faltantesPorEstacion = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const f of faltantes) {
      const clave = claveEstacionDeFaltante(f.campo);
      if (clave !== undefined) cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
    }
    return cuenta;
  }, [faltantes]);

  const estacionActiva = useMemo(
    () => acta.planillaEstaciones.find((e) => claveEstacion(e) === estacionSeleccionada) ?? null,
    [acta.planillaEstaciones, estacionSeleccionada],
  );

  const vecinas = useMemo(() => {
    const lista = acta.planillaEstaciones;
    const actual = lista.find((e) => claveEstacion(e) === estacionSeleccionada);
    if (!actual) return { anterior: null, siguiente: null };
    // Las flechas recorren el plano de la estación elegida (las sin plano, entre ellas), en orden de número.
    const delPlano = lista.filter((e) => (e.planoId ?? '') === (actual.planoId ?? '')).sort((a, b) => a.numero - b.numero);
    const i = delPlano.findIndex((e) => claveEstacion(e) === estacionSeleccionada);
    return {
      anterior: i > 0 ? claveEstacion(delPlano[i - 1]) : null,
      siguiente: i >= 0 && i < delPlano.length - 1 ? claveEstacion(delPlano[i + 1]) : null,
    };
  }, [acta.planillaEstaciones, estacionSeleccionada]);

  const mensajesEstacionActiva = useMemo(
    () =>
      faltantesVisibles
        .filter((f) => estacionSeleccionada !== null && claveEstacionDeFaltante(f.campo) === estacionSeleccionada)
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
      if (faltantesPorEstacion.has(claveEstacion(est))) {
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
    if (estacionSeleccionada === null || !lista.some((e) => claveEstacion(e) === estacionSeleccionada)) {
      // Celular: deseleccionar o crear sin elegir deja el plano libre; no se vuelve a elegir sola.
      if (autoSeleccionSuspendida.current || !autoSeleccionar) {
        if (estacionSeleccionada !== null) setEstacionSeleccionada(null);
        return;
      }
      setEstacionSeleccionada(claveEstacion(lista.find((e) => faltantesPorEstacion.has(claveEstacion(e))) ?? lista[0]));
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
  const elegirEstacion = useCallback((clave: string) => {
    autoSeleccionSuspendida.current = false;
    setEstacionSeleccionada(clave);
  }, []);

  /** Deja el recorrido sin estación elegida (celular: el plano toma todo el alto). */
  const deseleccionarEstacion = useCallback(() => {
    autoSeleccionSuspendida.current = true;
    setEstacionSeleccionada(null);
  }, []);

  const seleccionarEstacion = useCallback(
    (clave: string) => {
      autoSeleccionSuspendida.current = false;
      setEstacionSeleccionada(clave);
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
    marcarPendientesNoInspeccionadas,
    onLayoutCuerpoEstaciones,
    onLayoutTarjetaEstacion,
  };
}
