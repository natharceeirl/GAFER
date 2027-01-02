import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ActividadDrt, EstadoEstacionPlanilla, ItemEstacionPlanilla, TipoDispositivoElegible } from '@gafer/contracts';
import { LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { mostrarDialogo } from '../../../../../shared/ui/DialogoConfirmacion';
import { esPantallaBaja } from '../../../../../shared/ui/pantalla-baja';
import type { OrigenImagenPlano } from '../../../model/captura-plano';
import { claveEstacion, seInstalaHoy, sinInspeccion, tipoDispositivoEnPlanilla } from '../../../model/estaciones-drt';
import {
  construirMarcadores,
  numeroAlUbicar,
  siguienteNumeroLibre,
  type EstacionMapa,
  type EstacionServidor,
  type MarcadorMapa,
} from '../../../model/mapa-estaciones';
import type { PuntoNormalizado } from '../../../model/mapa-geometria';
import type { DatosPlanoMapa, PlanoMapa } from '../../../model/mapa-murino.service';
import {
  contarRevisadas,
  disposicionRecorrido,
  estacionesParaVincular,
  estacionRevisada,
  historialReciente,
  siguientePendiente,
  ultimaReposicion,
} from '../../../model/recorrido-estaciones';
import type { AccionesEstacion, CeboVisitaEnTarjeta } from '../EstacionCard';
import { useOpcionesCebo } from '../pasos/constantes';
import { BarraRecorrido, type AvancePlano, type ModoRecorrido, type VistaRecorrido } from './BarraRecorrido';
import { LeyendaMapaModal } from './LeyendaMapaModal';
import { ListaRecorrido } from './ListaRecorrido';
import { MapaRecorrido, type AvisoMapa } from './MapaRecorrido';
import { ModalNuevoPlano } from './ModalNuevoPlano';
import { PanelEstacion } from './PanelEstacion';

const SIN_ESTACIONES: EstacionServidor[] = [];
const SIN_PLANOS: readonly PlanoMapa[] = [];
const SIN_MENSAJES: readonly string[] = [];
const DURACION_AVISO_MS = 8000;
const ListaRecorridoMemo = React.memo(ListaRecorrido);

/** Lo que el recorrido necesita del Mapa Murino del proyecto; sin él solo existe la vista Lista. */
export interface MapaRecorridoDeps {
  planos: readonly PlanoMapa[];
  datos: Record<string, DatosPlanoMapa | undefined>;
  cargandoDatos: boolean;
  errorPlano: string | null;
  onCargarDatos: (plano: PlanoMapa) => void;
  onCrearPlano: (nombre: string, origen: OrigenImagenPlano) => Promise<PlanoMapa | null>;
  onUbicar: (clave: string, planoId: string, posicion: PuntoNormalizado, servidor: readonly EstacionServidor[]) => void;
  onCrearEstacion: (datos: {
    numero: number;
    tipoDispositivo: TipoDispositivoElegible;
    planoId: string;
    posicion: PuntoNormalizado;
    estadoFisico?: 'BUENAS_CONDICIONES';
    /** false: no elegir la estación recién creada (celular en Editar). */
    seleccionar?: boolean;
  }) => void;
  onVincular: (planoId: string, estaciones: readonly EstacionServidor[]) => void;
  /** Plano rechazado por el servidor: lo renombra y vuelve a la cola. */
  onReintentarPlano?: (planoId: string, nombre: string) => Promise<void>;
}

export interface RecorridoEstacionesProps {
  /** Actividad Instalación: en las estaciones nuevas no se evalúa consumo. */
  primeraVisita: boolean;
  /** Actividad de la visita: decide qué se propone (reposición, edición del plano, no inspeccionar las demás). */
  actividad?: ActividadDrt;
  /** Deja sin inspección, con este motivo, todas las estaciones pendientes de la visita. */
  onMarcarNoInspeccionadas?: (motivo: string) => void;
  estaciones: readonly ItemEstacionPlanilla[];
  bloqueada: boolean;
  /** Clave (plano y número) de la estación elegida: la numeración es por plano. */
  estacionSeleccionada: string | null;
  /** Claves de la estación anterior y la siguiente dentro de su plano. */
  vecinas: { anterior: string | null; siguiente: string | null };
  faltantesPorEstacion: ReadonlyMap<string, number>;
  mensajesEstacionActiva: readonly string[];
  mapa?: MapaRecorridoDeps;
  accionesEstacion: AccionesEstacion;
  /** Cebo de la visita: las estaciones de cebo lo muestran colapsado. */
  ceboVisita?: {
    resumen: string;
    propias: readonly string[];
    coincide: (est: ItemEstacionPlanilla) => boolean;
    onMarcarPropio: (clave: string) => void;
    onUsarVisita: (clave: string) => void;
  } & Pick<CeboVisitaEnTarjeta, 'lotes' | 'lotesActualizadosEn' | 'fechaServicio' | 'falta' | 'onCompletar'>;
  /** Elige la estación (sin desplazar el formulario). */
  onSeleccionarEstacion: (clave: string) => void;
  /** Celular, Inspeccionar: tocar un vacío del plano deja el recorrido sin estación elegida (el plano toma todo el alto). */
  onDeseleccionarEstacion?: () => void;
  /** Sin pendientes, "Continuar a Insumos" avanza al paso siguiente del formulario. */
  onContinuar?: () => void;
  /** Agrega la siguiente estación sin ubicarla (vista Lista). */
  onAgregarEstacion: () => void;
  /** Quita una estación de esta visita (retirada si ya existe en el servidor; descartada si solo era del borrador). */
  onRetirarEstacion: (clave: string, existeEnServidor: boolean) => void;
}

/** Actividades en las que es normal no revisar todas las estaciones, con el motivo que queda registrado. */
const MOTIVO_NO_INSPECCION: Partial<Record<ActividadDrt, string>> = {
  EMERGENCIA: 'No inspeccionada: visita de emergencia',
  INSTALACION: 'No inspeccionada: visita de instalación',
};

/** Máximo de acciones que se pueden deshacer en una sesión de Editar. */
export const MAX_PILA_DESHACER = 20;

/**
 * Foto de la estación en un instante (no un delta): su identidad (plano + número) y lo que había, para restaurarla
 * exactamente. Una entrada nunca toca otra estación con el mismo número de otro plano: opera solo sobre `clave`.
 */
interface EstadoPrevio {
  clave: string;
  planoId: string;
  numero: number;
  existia: boolean;
  /** Existe en el borrador pero está retirada de la visita. */
  retirada: boolean;
  posicion: PuntoNormalizado | undefined;
  tipoDispositivo: TipoDispositivoElegible | undefined;
  /** El servidor ya la conoce (o ya se enlazó): retirarla la marca retirada en vez de descartarla. */
  conocida: boolean;
}

/**
 * `previo`: la estación antes de la acción (lo que restaura Deshacer). `posterior`: la foto completa de después de la
 * acción, tomada al deshacerla (lo que vuelve a aplicar Rehacer).
 */
type Deshacer = {
  accion: 'crear' | 'mover' | 'tipo' | 'retirar';
  previo: EstadoPrevio;
  posterior?: EstadoPrevio;
};

const MISMO_PUNTO = 1e-6;
const mismoPunto = (a: PuntoNormalizado | undefined, b: PuntoNormalizado | undefined) =>
  a !== undefined && b !== undefined && Math.abs(a.x - b.x) < MISMO_PUNTO && Math.abs(a.y - b.y) < MISMO_PUNTO;

/**
 * Recorrido de estaciones (paso 3 del DRT): el mapa es la pantalla. Celular vertical: plano arriba (~55 %) y panel de
 * la estación debajo; tablet o apaisado: plano a la izquierda (~60 %) y panel fijo a la derecha. Ocupa todo el alto
 * que le da el formulario, sin ScrollView externo: los gestos del plano no compiten con el scroll.
 */
export const RecorridoEstaciones: React.FC<RecorridoEstacionesProps> = ({
  primeraVisita,
  actividad,
  onMarcarNoInspeccionadas,
  estaciones,
  bloqueada,
  estacionSeleccionada,
  vecinas,
  faltantesPorEstacion,
  mensajesEstacionActiva,
  mapa,
  accionesEstacion,
  ceboVisita,
  onSeleccionarEstacion,
  onDeseleccionarEstacion,
  onContinuar,
  onAgregarEstacion,
  onRetirarEstacion,
}) => {
  // §13: etiquetas de los tipos de cebo editadas en Mantenimiento (última configuración descargada).
  const opcionesCebo = useOpcionesCebo();
  const { width, height } = useWindowDimensions();
  const disposicion = disposicionRecorrido(width, height);
  const tablet = disposicion === 'tablet';
  const baja = esPantallaBaja(width, height);

  const planosMapa = mapa?.planos ?? SIN_PLANOS;
  const hayPlanos = planosMapa.length > 0;
  const [vistaElegida, setVistaElegida] = useState<VistaRecorrido | null>(null);
  const vista: VistaRecorrido = hayPlanos ? (vistaElegida ?? 'plano') : 'lista';
  const [modoElegido, setModoElegido] = useState<ModoRecorrido>('inspeccionar');
  // Editar solo existe sobre el plano y con la visita abierta.
  const modo: ModoRecorrido = modoElegido === 'editar' && vista === 'plano' && !bloqueada ? 'editar' : 'inspeccionar';
  // Editar abierto con "+ N" de la Lista: crea una sola estación y vuelve a Inspeccionar.
  const [unaSola, setUnaSola] = useState(false);
  const [tipoNuevo, setTipoNuevo] = useState<TipoDispositivoElegible>('CEBO_RATICIDA');
  const [planoElegido, setPlanoElegido] = useState<string | undefined>(undefined);
  const [leyendaAbierta, setLeyendaAbierta] = useState(false);
  const [nuevoPlanoAbierto, setNuevoPlanoAbierto] = useState(false);
  const [enfocar, setEnfocar] = useState<{ numero: number; nonce: number } | null>(null);
  const [fichaAmpliada, setFichaAmpliada] = useState(false);
  const [fichaEnEdicion, setFichaEnEdicion] = useState(false);
  const [aviso, setAviso] = useState<AvisoMapa | null>(null);
  // Pila de deshacer de la sesión de Editar (la más reciente al final); `pendientesDeshacer` es su tamaño para pintar el botón.
  const pilaRef = useRef<Deshacer[]>([]);
  const [pendientesDeshacer, setPendientesDeshacer] = useState(0);
  // Pila de rehacer, simétrica: Deshacer mueve la entrada aquí, Rehacer la devuelve; una acción nueva la vacía.
  const rehacerRef = useRef<Deshacer[]>([]);
  const [pendientesRehacer, setPendientesRehacer] = useState(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nonceRef = useRef(0);

  const estActiva = useMemo(
    () => (estaciones.find((e) => claveEstacion(e) === estacionSeleccionada) as EstacionMapa | undefined) ?? null,
    [estaciones, estacionSeleccionada],
  );
  const plano = planosMapa.find((p) => p.id === planoElegido) ?? planosMapa.find((p) => p.id === estActiva?.planoId) ?? planosMapa[0];
  const planoId = plano?.id;
  const datosPlano = planoId ? mapa?.datos[planoId] : undefined;
  const servidor = datosPlano?.estaciones ?? SIN_ESTACIONES;
  const aurasCriticas = useMemo(() => {
    const auras: Record<string, 'ROJO' | 'NARANJA'> = {};
    for (const s of servidor) {
      if (s.colorAura === 'ROJO' || s.colorAura === 'NARANJA') auras[String(s.numero)] = s.colorAura;
    }
    return auras;
  }, [servidor]);

  // Lo que cambia en cada render y los manejadores estables necesitan leer.
  const vivo = useRef({ estaciones, bloqueada, planoId, servidor, mapa, estActiva, tipoNuevo, modo, unaSola, accionesEstacion, primeraVisita, tablet, onDeseleccionarEstacion });
  vivo.current = { estaciones, bloqueada, planoId, servidor, mapa, estActiva, tipoNuevo, modo, unaSola, accionesEstacion, primeraVisita, tablet, onDeseleccionarEstacion };

  useEffect(() => {
    if (plano) mapa?.onCargarDatos(plano);
    // Solo al cambiar de plano (o cuando aparece su versión del servidor).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planoId, plano?.servidor?.imagen?.version, plano?.pendiente]);

  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );

  // Las estaciones del plano en el servidor se suman solas a la visita (sin botón), también en una Instalación: el mapa
  // de la visita solo se registra si llegan todas. Idempotente: una vez vinculadas dejan de ser candidatas.
  const aVincular = useMemo(
    () => (!mapa || !planoId || bloqueada || !datosPlano ? SIN_ESTACIONES : estacionesParaVincular(estaciones, servidor, planoId)),
    [mapa, planoId, bloqueada, datosPlano, estaciones, servidor],
  );
  const firmaVincular = aVincular.map((s) => s.numero).join(',');
  useEffect(() => {
    if (planoId && aVincular.length > 0) mapa?.onVincular(planoId, aVincular);
    // La firma resume qué falta vincular; el efecto no se repite mientras no cambie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planoId, firmaVincular]);

  // Marcadores: la referencia solo cambia si cambia algo que se dibuja, así editar observaciones, repuestos, etc.
  // no vuelve a pintar el plano (el lienzo está memoizado y su imagen ya está en caché).
  const construidos = useMemo(
    () =>
      planoId
        ? construirMarcadores(planoId, estaciones as readonly EstacionMapa[], servidor, { ocultarRetiradas: true, marcarPendientes: true })
        : { marcadores: [] as MarcadorMapa[], sinUbicar: [] as number[] },
    [planoId, estaciones, servidor],
  );
  const firmaMarcadores = JSON.stringify(construidos.marcadores);
  const estable = useRef({ firma: firmaMarcadores, marcadores: construidos.marcadores });
  if (estable.current.firma !== firmaMarcadores) estable.current = { firma: firmaMarcadores, marcadores: construidos.marcadores };
  const marcadores = estable.current.marcadores;
  const sinUbicar = construidos.sinUbicar;

  const progreso = useMemo(() => contarRevisadas(estaciones), [estaciones]);
  const avancePlanos = useMemo(() => {
    const porPlano: Record<string, AvancePlano> = {};
    for (const p of planosMapa) porPlano[p.id] = contarRevisadas(estaciones.filter((e) => (e as EstacionMapa).planoId === p.id));
    return porPlano;
  }, [estaciones, planosMapa]);

  // "Faltan N" cuenta las del plano activo; las de otros planos (o sin plano) se avisan aparte para poder saltar a ellas.
  const { pendientes, pendientesOtros } = useMemo(() => {
    const faltan = estaciones.filter((e) => !e.retirada && !estacionRevisada(e) && claveEstacion(e) !== estacionSeleccionada);
    const delPlano = faltan.filter((e) => !hayPlanos || e.planoId === planoId).length;
    return { pendientes: delPlano, pendientesOtros: faltan.length - delPlano };
  }, [estaciones, estacionSeleccionada, hayPlanos, planoId]);
  const actualPendiente = estActiva ? !estActiva.retirada && !estacionRevisada(estActiva) : false;

  const mostrarAviso = useCallback((texto: string, puedeDeshacer: boolean) => {
    if (temporizador.current) clearTimeout(temporizador.current);
    setAviso({ texto, puedeDeshacer });
    temporizador.current = setTimeout(() => setAviso(null), DURACION_AVISO_MS);
  }, []);

  /** Foto de la estación `clave` en este instante (antes de que la acción la cambie). */
  const estadoPrevio = useCallback((planoId: string, numero: number): EstadoPrevio => {
    const v = vivo.current;
    const clave = claveEstacion({ planoId, numero });
    const est = v.estaciones.find((e) => claveEstacion(e) === clave) as EstacionMapa | undefined;
    const servidorDelPlano = v.mapa?.datos[planoId]?.estaciones ?? v.servidor;
    const marcador = construirMarcadores(planoId, v.estaciones as readonly EstacionMapa[], servidorDelPlano).marcadores.find((m) => m.numero === numero);
    return {
      clave,
      planoId,
      numero,
      existia: Boolean(est),
      retirada: Boolean(est?.retirada),
      posicion: marcador?.posicion,
      tipoDispositivo: est ? tipoDispositivoEnPlanilla(est) : undefined,
      conocida: Boolean(est?.estacionId) || servidorDelPlano.some((x) => x.numero === numero),
    };
  }, []);

  const empujarDeshacer = useCallback((d: Deshacer) => {
    pilaRef.current = [...pilaRef.current, d].slice(-MAX_PILA_DESHACER);
    setPendientesDeshacer(pilaRef.current.length);
  }, []);

  const empujarRehacer = useCallback((d: Deshacer) => {
    rehacerRef.current = [...rehacerRef.current, d].slice(-MAX_PILA_DESHACER);
    setPendientesRehacer(rehacerRef.current.length);
  }, []);

  /** Acción nueva del usuario: entra a la pila de deshacer y lo deshecho ya no se puede rehacer. */
  const apilarDeshacer = useCallback(
    (d: Deshacer) => {
      empujarDeshacer(d);
      rehacerRef.current = [];
      setPendientesRehacer(0);
    },
    [empujarDeshacer],
  );

  const vaciarPila = useCallback(() => {
    pilaRef.current = [];
    setPendientesDeshacer(0);
    rehacerRef.current = [];
    setPendientesRehacer(0);
  }, []);

  /** Elige la estación (por su clave), abre su plano y centra el mapa en ella. */
  const seleccionar = useCallback(
    (clave: string) => {
      const est = vivo.current.estaciones.find((e) => claveEstacion(e) === clave) as EstacionMapa | undefined;
      if (est?.planoId) setPlanoElegido(est.planoId);
      onSeleccionarEstacion(clave);
      if (est) {
        nonceRef.current += 1;
        setEnfocar({ numero: est.numero, nonce: nonceRef.current });
      }
    },
    [onSeleccionarEstacion],
  );

  /** Toque en un marcador del plano activo: el número solo identifica la estación dentro de ese plano. */
  const tocarEstacion = useCallback(
    (numero: number) => {
      const v = vivo.current;
      const clave = claveEstacion({ planoId: v.planoId, numero });
      if (v.planoId && v.mapa && !v.bloqueada && !v.estaciones.some((e) => claveEstacion(e) === clave)) {
        const s = v.servidor.find((x) => x.numero === numero);
        if (s) v.mapa.onVincular(v.planoId, [s]);
      }
      seleccionar(clave);
      if (v.modo === 'editar' && !v.tablet) setFichaEnEdicion(true);
    },
    [seleccionar],
  );

  /** Termina el Editar de una sola estación: vuelve a Inspeccionar (la estación creada queda activa con su ficha). */
  const salirDeUnaSola = useCallback(() => {
    setUnaSola(false);
    setModoElegido('inspeccionar');
  }, []);

  const tocarVacio = useCallback(
    (pos: PuntoNormalizado) => {
      const v = vivo.current;
      // Celular, Inspeccionar: tocar un vacío suelta la estación y el plano vuelve a ocupar todo el alto.
      if (v.modo === 'inspeccionar') {
        if (!v.tablet && v.estActiva) v.onDeseleccionarEstacion?.();
        return;
      }
      if (v.modo !== 'editar' || v.bloqueada || !v.planoId || !v.mapa) return;
      const activa = v.estActiva;
      if (
        activa &&
        (!activa.planoId || activa.planoId === v.planoId) &&
        construirMarcadores(v.planoId, v.estaciones as readonly EstacionMapa[], v.servidor).sinUbicar.includes(activa.numero)
      ) {
        // La estación elegida todavía no tiene lugar: este toque se lo da.
        v.mapa.onUbicar(claveEstacion(activa), v.planoId, pos, v.servidor);
        if (v.unaSola) salirDeUnaSola();
        // Una estación sin plano cuyo número ya existe en este plano se renumera al ubicarla.
        const numeroFinal = numeroAlUbicar(activa, v.planoId, v.estaciones as readonly EstacionMapa[], v.servidor);
        const nombrePlano = v.mapa.planos.find((p) => p.id === v.planoId)?.nombre ?? 'el plano';
        mostrarAviso(
          numeroFinal === activa.numero
            ? `Estación ${activa.numero} ubicada.`
            : `Estación ${activa.numero} ubicada como ${numeroFinal} en ${nombrePlano}`,
          false,
        );
        return;
      }
      const numero = siguienteNumeroLibre(v.estaciones as readonly EstacionMapa[], v.servidor, v.planoId);
      if (numero === null) {
        mostrarAviso('El plano ya tiene 100 estaciones.', false);
        return;
      }
      const previoCrear = estadoPrevio(v.planoId, numero);
      // La estación nueva queda activa sin abrir su ficha, para poder seguir colocando estaciones.
      setFichaEnEdicion(false);
      v.mapa.onCrearEstacion({
        numero,
        tipoDispositivo: v.tipoNuevo,
        planoId: v.planoId,
        posicion: pos,
        estadoFisico: 'BUENAS_CONDICIONES',
        seleccionar: true,
      });
      if (v.unaSola) {
        salirDeUnaSola();
        apilarDeshacer({ accion: 'crear', previo: previoCrear });
        // Aquí ya no hay franja de Editar (se vuelve a Inspeccionar): el aviso es la única forma de deshacer.
        mostrarAviso(`Estación ${numero} creada. Para agregar varias, use ✎ Editar`, true);
        return;
      }
      apilarDeshacer({ accion: 'crear', previo: previoCrear });
      mostrarAviso(`Estación ${numero} creada.`, false);
    },
    [apilarDeshacer, estadoPrevio, mostrarAviso, salirDeUnaSola],
  );

  const cambiarTipoSeleccionada = useCallback(
    (clave: string, tipo: TipoDispositivoElegible) => {
      const v = vivo.current;
      const activa = v.estActiva;
      if (v.bloqueada || !activa || claveEstacion(activa) !== clave) return;
      const previo = v.modo === 'editar' && activa.planoId === v.planoId && activa.planoId
        ? estadoPrevio(activa.planoId, activa.numero)
        : null;
      v.accionesEstacion.cambiarTipoDispositivo(clave, tipo);
      if (previo?.tipoDispositivo && previo.tipoDispositivo !== tipo) {
        apilarDeshacer({ accion: 'tipo', previo });
        mostrarAviso(`Estación ${activa.numero} cambiada a ${LEYENDA_TIPO_DISPOSITIVO[tipo].texto}`, false);
      }
    },
    [apilarDeshacer, estadoPrevio, mostrarAviso],
  );

  const moverEstacion = useCallback(
    (numero: number, pos: PuntoNormalizado) => {
      const v = vivo.current;
      if (v.modo !== 'editar' || v.bloqueada || !v.planoId || !v.mapa) return;
      const previo = estadoPrevio(v.planoId, numero);
      if (!previo.posicion) return;
      const clave = claveEstacion({ planoId: v.planoId, numero });
      if (!v.estaciones.some((e) => claveEstacion(e) === clave)) {
        const s = v.servidor.find((x) => x.numero === numero);
        if (s) v.mapa.onVincular(v.planoId, [s]);
      }
      v.mapa.onUbicar(clave, v.planoId, pos, v.servidor);
      apilarDeshacer({ accion: 'mover', previo });
      mostrarAviso(`Estación ${numero} movida.`, false);
    },
    [apilarDeshacer, estadoPrevio, mostrarAviso],
  );

  const pedirRetirar = useCallback(
    (numero: number) => {
      const v = vivo.current;
      if (v.bloqueada || !v.planoId || !v.mapa) return;
      const planoActual = v.planoId;
      mostrarDialogo(`Retirar estación ${numero}`, 'La estación se quita del plano en esta visita. ¿Desea retirarla?', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Retirar',
          style: 'destructive',
          onPress: () => {
            const actual = vivo.current;
            const s = actual.servidor.find((x) => x.numero === numero);
            const clave = claveEstacion({ planoId: planoActual, numero });
            const previo = estadoPrevio(planoActual, numero);
            if (!previo.existia && s) actual.mapa?.onVincular(planoActual, [s]);
            onRetirarEstacion(clave, Boolean(s));
            // Solo en Editar hay pila (Deshacer vive en su franja); en Inspeccionar basta "Deshacer retiro" del panel.
            if (actual.modo === 'editar') apilarDeshacer({ accion: 'retirar', previo });
            mostrarAviso(`Estación ${numero} retirada.`, false);
          },
        },
      ]);
    },
    [apilarDeshacer, estadoPrevio, mostrarAviso, onRetirarEstacion],
  );
  // La ficha fija de tablet puede mostrar una estación de otro plano o una que aún no tiene plano asignado.
  const numeroParaRetirar = estActiva && planoId && estActiva.planoId === planoId && !estActiva.retirada ? estActiva.numero : undefined;
  const retirarSeleccionada = useMemo(
    () => numeroParaRetirar === undefined ? undefined : () => pedirRetirar(numeroParaRetirar),
    [numeroParaRetirar, pedirRetirar],
  );

  /**
   * Revierte la acción más reciente de la pila (cada toque, una) restaurando el estado previo de SU estación (plano +
   * número). Si esa estación ya no está como se esperaba (otra acción la quitó, etc.), la entrada se descarta sin
   * error y sin tocar a ninguna otra. Lo deshecho pasa a la pila de rehacer con la foto de cómo estaba.
   */
  const deshacer = useCallback(() => {
    const d = pilaRef.current[pilaRef.current.length - 1];
    const v = vivo.current;
    if (!d) return;
    pilaRef.current = pilaRef.current.slice(0, -1);
    setPendientesDeshacer(pilaRef.current.length);
    const { previo } = d;
    const actual = v.estaciones.find((e) => claveEstacion(e) === previo.clave) as EstacionMapa | undefined;
    const viva = actual !== undefined && !actual.retirada;
    const posterior = estadoPrevio(previo.planoId, previo.numero);
    const hecho = () => empujarRehacer({ ...d, posterior });
    if (d.accion === 'crear') {
      // Se quita aunque después se haya movido o cambiado de tipo.
      if (!actual) return;
      onRetirarEstacion(previo.clave, false);
      mostrarAviso(`Estación ${previo.numero} quitada.`, false);
      hecho();
    } else if (d.accion === 'mover') {
      if (!viva || !previo.posicion) return;
      const servidorDelPlano = v.mapa?.datos[previo.planoId]?.estaciones ?? v.servidor;
      v.mapa?.onUbicar(previo.clave, previo.planoId, previo.posicion, servidorDelPlano);
      mostrarAviso(`Estación ${previo.numero} vuelve a su lugar.`, false);
      hecho();
    } else if (d.accion === 'tipo') {
      if (!viva || !previo.tipoDispositivo) return;
      v.accionesEstacion.cambiarTipoDispositivo(previo.clave, previo.tipoDispositivo);
      mostrarAviso(`Estación ${previo.numero} vuelve a ${LEYENDA_TIPO_DISPOSITIVO[previo.tipoDispositivo].texto}`, false);
      hecho();
    } else if (actual?.retirada) {
      v.accionesEstacion.cambiarDato(previo.clave, 'retirada', false);
      mostrarAviso(`Estación ${previo.numero} vuelve al plano.`, false);
      hecho();
    } else if (!actual && v.mapa && previo.tipoDispositivo && previo.posicion) {
      // Solo existía en el borrador y se descartó: se vuelve a crear con su tipo y su lugar.
      v.mapa.onCrearEstacion({ numero: previo.numero, tipoDispositivo: previo.tipoDispositivo, planoId: previo.planoId, posicion: previo.posicion, estadoFisico: 'BUENAS_CONDICIONES', seleccionar: false });
      mostrarAviso(`Estación ${previo.numero} vuelve al plano.`, false);
      hecho();
    }
  }, [empujarRehacer, estadoPrevio, mostrarAviso, onRetirarEstacion]);

  /**
   * Vuelve a aplicar la última acción deshecha con la foto de después. Solo si la estación sigue como la dejó Deshacer;
   * si no, la entrada se descarta sin error (y sin tocar a otra estación con el mismo número de otro plano). Rehacer una
   * creación con el número ya ocupado se descarta con aviso: nunca se duplica una clave.
   */
  const rehacer = useCallback(() => {
    const r = rehacerRef.current[rehacerRef.current.length - 1];
    if (!r) return;
    rehacerRef.current = rehacerRef.current.slice(0, -1);
    setPendientesRehacer(rehacerRef.current.length);
    const v = vivo.current;
    const { previo, posterior } = r;
    if (!posterior || !v.mapa) return;
    const actual = v.estaciones.find((e) => claveEstacion(e) === previo.clave) as EstacionMapa | undefined;
    const viva = actual !== undefined && !actual.retirada;
    const servidorDelPlano = v.mapa.datos[previo.planoId]?.estaciones ?? v.servidor;
    const ahora = estadoPrevio(previo.planoId, previo.numero);
    if (r.accion === 'crear') {
      if (actual || servidorDelPlano.some((x) => x.numero === previo.numero)) {
        mostrarAviso(`No se puede rehacer: el número ${previo.numero} ya está en uso`, false);
        return;
      }
      if (!posterior.tipoDispositivo || !posterior.posicion) return;
      v.mapa.onCrearEstacion({ numero: previo.numero, tipoDispositivo: posterior.tipoDispositivo, planoId: previo.planoId, posicion: posterior.posicion, estadoFisico: 'BUENAS_CONDICIONES', seleccionar: false });
      mostrarAviso(`Estación ${previo.numero} vuelve a crearse.`, false);
    } else if (r.accion === 'mover') {
      if (!viva || !mismoPunto(ahora.posicion, previo.posicion) || !posterior.posicion) return;
      v.mapa.onUbicar(previo.clave, previo.planoId, posterior.posicion, servidorDelPlano);
      mostrarAviso(`Estación ${previo.numero} movida.`, false);
    } else if (r.accion === 'tipo') {
      if (!viva || ahora.tipoDispositivo !== previo.tipoDispositivo || !posterior.tipoDispositivo) return;
      v.accionesEstacion.cambiarTipoDispositivo(previo.clave, posterior.tipoDispositivo);
      mostrarAviso(`Estación ${previo.numero} cambiada a ${LEYENDA_TIPO_DISPOSITIVO[posterior.tipoDispositivo].texto}`, false);
    } else {
      if (!viva) return;
      onRetirarEstacion(previo.clave, servidorDelPlano.some((x) => x.numero === previo.numero));
      mostrarAviso(`Estación ${previo.numero} retirada.`, false);
    }
    empujarDeshacer(r);
  }, [empujarDeshacer, estadoPrevio, mostrarAviso, onRetirarEstacion]);

  /**
   * Siguiente estación pendiente: recorre el plano activo; al terminarlo pasa al siguiente plano con pendientes
   * (cambia el plano y lo avisa) y, si no hay más, vuelve al principio del plano.
   */
  const buscarSiguientePendiente = useCallback((desde: string | null): string | null => {
    const v = vivo.current;
    return siguientePendiente(v.estaciones, desde, (v.mapa?.planos ?? []).map((p) => p.id), v.planoId ?? '');
  }, []);

  const irAPendiente = useCallback(
    (clave: string) => {
      const v = vivo.current;
      const destino = v.estaciones.find((e) => claveEstacion(e) === clave);
      seleccionar(clave);
      if (!destino || !v.mapa || v.mapa.planos.length === 0) return;
      // Saltar a otro plano no puede pasar en silencio: el mismo número existe en cada plano.
      if (destino.planoId && destino.planoId !== v.planoId) {
        const nombre = v.mapa.planos.find((p) => p.id === destino.planoId)?.nombre;
        mostrarAviso(`Pasó al plano ${nombre ?? 'siguiente'}: estación ${destino.numero}.`, false);
      } else if (!destino.planoId && v.planoId) {
        mostrarAviso(`Pasó a las estaciones sin plano asignado: estación ${destino.numero}.`, false);
      }
    },
    [mostrarAviso, seleccionar],
  );

  /** Registra el estado con un toque; "Sin actividad" (lo más común) además avanza a la siguiente pendiente. */
  const registrarEstado = useCallback(
    (clave: string, estado: EstadoEstacionPlanilla) => {
      const v = vivo.current;
      const est = v.estaciones.find((e) => claveEstacion(e) === clave);
      v.accionesEstacion.cambiarEstado(clave, estado);
      // El estado físico es Bueno por defecto: registrar la estación lo deja anotado sin otro toque.
      // Sin acceso o extraviada no se vio: no se anota ninguno.
      if (est && est.estadoFisico === undefined && !sinInspeccion({ estado })) v.accionesEstacion.cambiarEstadoFisico(clave, 'BUENAS_CONDICIONES');
      if (estado === 'SIN_ACTIVIDAD') {
        const siguiente = buscarSiguientePendiente(clave);
        if (siguiente !== null) irAPendiente(siguiente);
      }
    },
    [buscarSiguientePendiente, irAPendiente],
  );

  const motivoNoInspeccion = actividad ? MOTIVO_NO_INSPECCION[actividad] : undefined;
  const totalPendientes = pendientes + pendientesOtros + (actualPendiente ? 1 : 0);
  const pedirNoInspeccionar = useCallback(() => {
    if (!motivoNoInspeccion) return;
    mostrarDialogo(
      totalPendientes === 1 ? 'Dejar 1 estación sin inspección' : `Dejar ${totalPendientes} estaciones sin inspección`,
      `Quedarán registradas como «Sin inspección» con el motivo «${motivoNoInspeccion}». Las que ya revisó no cambian.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Dejar sin inspección', onPress: () => onMarcarNoInspeccionadas?.(motivoNoInspeccion) },
      ],
    );
  }, [motivoNoInspeccion, onMarcarNoInspeccionadas, totalPendientes]);

  // Instalación en un plano sin estaciones: lo único que se puede hacer es colocarlas, así que abre en Editar.
  const abrioEditar = useRef(false);
  const planoSinEstaciones = Boolean(plano) && (Boolean(plano?.pendiente) || datosPlano !== undefined) && servidor.length === 0 && estaciones.length === 0;
  useEffect(() => {
    if (abrioEditar.current || actividad !== 'INSTALACION' || bloqueada || !planoSinEstaciones) return;
    abrioEditar.current = true;
    setModoElegido('editar');
  }, [actividad, bloqueada, planoSinEstaciones]);

  const irAlSiguientePendiente = useCallback(() => {
    const siguiente = buscarSiguientePendiente(estacionSeleccionada);
    if (siguiente !== null) irAPendiente(siguiente);
  }, [buscarSiguientePendiente, estacionSeleccionada, irAPendiente]);

  // Cada sesión de Editar empieza con la pila vacía y "Listo" (volver a Inspeccionar) la vacía.
  const cambiarModo = useCallback((m: ModoRecorrido) => {
    vaciarPila();
    setUnaSola(false);
    setFichaEnEdicion(false);
    setModoElegido(m);
  }, [vaciarPila]);

  // Cambiar de planta no cambia la vista: desde la Lista se sigue en la Lista con la otra planta.
  const cambiarPlano = useCallback((id: string) => {
    // Deshacer no cruza de plano: la pila de la sesión se vacía al cambiar de plano.
    vaciarPila();
    setFichaEnEdicion(false);
    setPlanoElegido(id);
  }, [vaciarPila]);

  // Con planos, "+ N" lleva al plano en Editar (la estación nace ubicada al tocar); con módulo de mapas y sin planos
  // se bloquea para evitar estaciones huérfanas. Sin módulo de mapas (tests aislados) conserva el alta en lista.
  const agregarDesdeLista = useCallback(() => {
    const mapaActual = vivo.current.mapa;
    if (mapaActual) {
      if (mapaActual.planos.length === 0) return;
      vaciarPila();
      setFichaEnEdicion(false);
      setVistaElegida('plano');
      setUnaSola(true);
      setModoElegido('editar');
      return;
    }
    onAgregarEstacion();
  }, [onAgregarEstacion, vaciarPila]);

  // Lista por planta: solo las del plano activo; las que no tienen plano (o con uno inexistente) van aparte.
  const { enPlanoActivo, sinPlanoAsignado } = useMemo(() => {
    if (!hayPlanos) return { enPlanoActivo: estaciones, sinPlanoAsignado: [] as readonly ItemEstacionPlanilla[] };
    const ids = new Set(planosMapa.map((p) => p.id));
    return {
      enPlanoActivo: estaciones.filter((e) => (e as EstacionMapa).planoId === planoId),
      sinPlanoAsignado: estaciones.filter((e) => {
        const id = (e as EstacionMapa).planoId;
        return !id || !ids.has(id);
      }),
    };
  }, [hayPlanos, estaciones, planosMapa, planoId]);

  const crearPlano = useCallback(
    async (nombre: string, origen: OrigenImagenPlano) => {
      const nuevo = await vivo.current.mapa?.onCrearPlano(nombre, origen);
      if (!nuevo) return false;
      setPlanoElegido(nuevo.id);
      setVistaElegida('plano');
      setNuevoPlanoAbierto(false);
      return true;
    },
    [],
  );

  const { resumen, onMarcarPropio, onUsarVisita, lotes, lotesActualizadosEn, fechaServicio, falta, onCompletar } = ceboVisita ?? {};
  const propio = Boolean(ceboVisita && estActiva && (
    !ceboVisita.coincide(estActiva) || ceboVisita.propias.includes(claveEstacion(estActiva))
  ));
  const tieneCeboEnPanel = Boolean(ceboVisita && estActiva);
  const ceboEnPanel = useMemo<CeboVisitaEnTarjeta | undefined>(
    () => tieneCeboEnPanel && resumen !== undefined && onMarcarPropio && onUsarVisita
      ? { resumen, onMarcarPropio, onUsarVisita, propio, lotes, lotesActualizadosEn, fechaServicio, falta, onCompletar }
      : undefined,
    [tieneCeboEnPanel, resumen, onMarcarPropio, onUsarVisita, propio, lotes, lotesActualizadosEn, fechaServicio, falta, onCompletar],
  );
  const accionesPanel = useMemo(
    () => ({ ...accionesEstacion, cambiarTipoDispositivo: cambiarTipoSeleccionada }),
    [accionesEstacion, cambiarTipoSeleccionada],
  );
  const { anterior, siguiente } = vecinas;
  const vecinasPanel = useMemo(() => ({ anterior, siguiente }), [anterior, siguiente]);
  const cerrarFichaEnEdicion = useCallback(() => setFichaEnEdicion(false), []);

  // El historial sale de las estaciones del plano de la estación (plano + número), no del plano que se esté mirando.
  const servidorDeActiva = estActiva?.planoId ? mapa?.datos[estActiva.planoId]?.estaciones : undefined;
  const historialServidor = estActiva ? servidorDeActiva?.find((s) => s.numero === estActiva.numero)?.historial : undefined;
  // La más reciente primero: si no cabe todo, se corta lo más antiguo.
  const historial = useMemo(() => historialReciente(historialServidor).reverse(), [historialServidor]);
  const fechaUltimaReposicion = useMemo(() => ultimaReposicion(historialServidor), [historialServidor]);

  const sinUbicarEnPlano = Boolean(
    vista === 'plano' && estActiva && (!estActiva.planoId || estActiva.planoId === planoId) && sinUbicar.includes(estActiva.numero),
  );
  // Número de la estación que nacería al tocar: se cuenta dentro del plano activo (o entre las sin plano).
  const numeroNuevo = siguienteNumeroLibre(estaciones as readonly EstacionMapa[], servidor, planoId);

  let ayuda: string | null = null;
  if (modo === 'editar') {
    ayuda = sinUbicarEnPlano && estActiva
      ? `Toque para ubicar la estación ${estActiva.numero}`
      : unaSola
        ? `Toque el plano donde va la estación ${numeroNuevo ?? ''}`
        : null;
  }

  const cuerpoMapa =
    vista === 'plano' && plano ? (
      <MapaRecorrido
        plano={plano}
        datosPlano={datosPlano}
        cargandoDatos={mapa?.cargandoDatos ?? false}
        errorPlano={mapa?.errorPlano ?? null}
        marcadores={marcadores}
        seleccionada={estActiva && estActiva.planoId === planoId ? estActiva.numero : null}
        modo={modo === 'editar' ? 'editar' : 'inspeccionar'}
        soloLectura={bloqueada}
        controlesReducidos={!tablet && estActiva !== null}
        enfocar={enfocar}
        ayuda={ayuda}
        aviso={aviso}
        vacio={estaciones.length === 0 && modo === 'inspeccionar'}
        puedeEmpezar={!bloqueada}
        onEmpezar={() => {
          cambiarModo('editar');
        }}
        onTocarEstacion={tocarEstacion}
        onTocarVacio={tocarVacio}
        onMoverEstacion={moverEstacion}
        onPulsacionLarga={pedirRetirar}
        onDeshacer={deshacer}
        onReintentarPlano={mapa?.onReintentarPlano}
      />
    ) : (
      <ListaRecorridoMemo
        estaciones={enPlanoActivo}
        aurasCriticas={aurasCriticas}
        sinPlano={sinPlanoAsignado}
        seleccionada={estacionSeleccionada}
        bloqueada={bloqueada}
        siguienteNumero={Boolean(mapa) && !hayPlanos ? null : numeroNuevo}
        agregaEnPlano={hayPlanos}
        onSeleccionar={seleccionar}
        onAgregar={agregarDesdeLista}
      />
    );

  // Celular, sin estación elegida: el plano usa todo el alto. Sin estaciones en la vista Plano el panel desaparece
  // (el mensaje vive sobre el plano); con estaciones queda una franja con "Siguiente pendiente".
  const franja = !tablet && estActiva === null && estaciones.length > 0;
  // En Editar (celular) solo se abre la ficha al tocar explícitamente un marcador.
  const panelOculto = !tablet && vista === 'plano' && (
    (estActiva === null && estaciones.length === 0) || (modo === 'editar' && (!fichaEnEdicion || !estActiva))
  );

  // Celular: Lista con estación elegida da al panel la mayor parte del alto; en Plano el panel arranca en 45 % y el
  // botón de la cabecera lo amplía (~85 %). Cambiar de vista o soltar la estación vuelve al tamaño normal.
  const puedeAmpliar = !tablet && vista === 'plano' && estActiva !== null;
  const ampliada = puedeAmpliar && fichaAmpliada;
  const alternarAmpliada = useCallback(() => setFichaAmpliada((v) => !v), []);
  useEffect(() => {
    setFichaAmpliada(false);
  }, [vista, estActiva === null]);
  const listaConPanel = !tablet && vista === 'lista' && estActiva !== null;
  const estiloMapa = panelOculto || franja ? estilos.zonaMapaLlena : ampliada ? estilos.zonaMapaFranja : listaConPanel ? estilos.zonaListaChica : estilos.zonaMapa;
  const estiloPanel = franja ? estilos.zonaFranja : ampliada ? estilos.zonaPanelAmplia : listaConPanel ? estilos.zonaPanelGrande : estilos.zonaPanel;

  // "n de total": el total es el de las estaciones del plano de la elegida (la numeración es por plano).
  const totalDelPlano = estActiva ? estaciones.filter((e) => (e.planoId ?? '') === (estActiva.planoId ?? '')).length : estaciones.length;

  const panel = (
    <PanelEstacion
      est={estActiva}
      total={totalDelPlano}
      vecinas={vecinasPanel}
      bloqueada={bloqueada}
      esPrimera={estActiva ? seInstalaHoy(estActiva, primeraVisita) : primeraVisita}
      proponeReposicion={actividad !== 'EVALUACION'}
      onNoInspeccionarDemas={motivoNoInspeccion && !bloqueada ? pedirNoInspeccionar : undefined}
      faltantes={estActiva ? (faltantesPorEstacion.get(claveEstacion(estActiva)) ?? 0) : 0}
      mensajes={mensajesEstacionActiva.length > 0 ? mensajesEstacionActiva : SIN_MENSAJES}
      opcionesCebo={opcionesCebo}
      acciones={accionesPanel}
      ceboVisita={ceboEnPanel}
      historial={historial}
      ultimaReposicion={fechaUltimaReposicion}
      sinUbicarEnPlano={sinUbicarEnPlano}
      pendientes={pendientes}
      pendientesOtros={pendientesOtros}
      actualPendiente={actualPendiente}
      franja={franja}
      ampliada={ampliada}
      modoEditar={modo === 'editar'}
      onRetirar={retirarSeleccionada}
      onAlternarAmpliada={puedeAmpliar ? alternarAmpliada : undefined}
      onCerrar={tablet ? undefined : modo === 'editar' ? cerrarFichaEnEdicion : onDeseleccionarEstacion}
      textoVacio={
        vista === 'plano'
          ? 'Aún no hay estaciones. Pase a «Editar plano» y toque el plano para crear la primera.'
          : mapa && mapa.planos.length === 0
            ? 'Aún no hay un plano cargado para esta sede. Agregue el plano del local para ubicar las estaciones.'
            : 'Aún no hay estaciones. Toque + para crear la primera.'
      }
      onSeleccionar={seleccionar}
      onRegistrarEstado={registrarEstado}
      onSiguientePendiente={irAlSiguientePendiente}
      onContinuar={onContinuar}
    />
  );

  return (
    <View testID="recorrido-estaciones" style={estilos.raiz}>
      <BarraRecorrido
        planos={planosMapa}
        planoId={planoId}
        avanceTotal={progreso}
        avancePlanos={avancePlanos}
        modo={modo}
        vista={vista}
        hayPlano={hayPlanos}
        bloqueada={bloqueada}
        compacta={!tablet || baja}
        baja={baja}
        tipoNuevo={tipoNuevo}
        mostrarTipoNuevo={!sinUbicarEnPlano}
        puedeCrearPlano={Boolean(mapa)}
        onPlano={cambiarPlano}
        onModo={cambiarModo}
        onVista={setVistaElegida}
        onTipoNuevo={setTipoNuevo}
        pendientesDeshacer={pendientesDeshacer}
        onDeshacer={deshacer}
        pendientesRehacer={pendientesRehacer}
        onRehacer={rehacer}
        onLeyenda={() => setLeyendaAbierta(true)}
        onNuevoPlano={() => setNuevoPlanoAbierto(true)}
      />
      {tablet ? (
        <View testID="recorrido-columnas" style={estilos.columnas}>
          <View testID="recorrido-zona-mapa" style={estilos.colMapa}>
            {cuerpoMapa}
          </View>
          <View testID="recorrido-zona-panel" style={estilos.colPanel}>
            {panel}
          </View>
        </View>
      ) : (
        <View testID="recorrido-columna" style={estilos.columna}>
          <View testID="recorrido-zona-mapa" style={estiloMapa}>
            {cuerpoMapa}
          </View>
          {panelOculto ? null : (
            <View testID="recorrido-zona-panel" style={estiloPanel}>
              {panel}
            </View>
          )}
        </View>
      )}
      <LeyendaMapaModal visible={leyendaAbierta} onCerrar={() => setLeyendaAbierta(false)} />
      {mapa ? <ModalNuevoPlano visible={nuevoPlanoAbierto} error={mapa.errorPlano} onCrear={crearPlano} onCerrar={() => setNuevoPlanoAbierto(false)} /> : null}
    </View>
  );
};

const estilos = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: TOKENS.bg },
  columnas: { flex: 1, flexDirection: 'row' },
  colMapa: { flex: 6 },
  colPanel: { flex: 4, borderLeftWidth: 2, borderColor: TOKENS.ink },
  columna: { flex: 1 },
  zonaMapa: { flex: 55 },
  zonaMapaLlena: { flex: 1 },
  zonaFranja: { flexGrow: 0, flexShrink: 0, minHeight: TOKENS.toque },
  zonaPanel: { flex: 45 },
  zonaMapaFranja: { flex: 30 },
  zonaPanelAmplia: { flex: 70 },
  zonaListaChica: { flex: 30 },
  zonaPanelGrande: { flex: 70 },
});
