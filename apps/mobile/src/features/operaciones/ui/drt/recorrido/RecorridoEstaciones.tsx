import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { EstadoEstacionPlanilla, ItemEstacionPlanilla, TipoDispositivoElegible } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import type { OrigenImagenPlano } from '../../../model/captura-plano';
import {
  construirMarcadores,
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
} from '../../../model/recorrido-estaciones';
import type { AccionesEstacion, CeboVisitaEnTarjeta } from '../EstacionCard';
import { OPCIONES_CEBO } from '../pasos/constantes';
import { BarraRecorrido, type AvancePlano, type ModoRecorrido, type VistaRecorrido } from './BarraRecorrido';
import { LeyendaMapaModal } from './LeyendaMapaModal';
import { ListaRecorrido } from './ListaRecorrido';
import { MapaRecorrido, type AvisoMapa } from './MapaRecorrido';
import { ModalNuevoPlano } from './ModalNuevoPlano';
import { PanelEstacion } from './PanelEstacion';

const SIN_ESTACIONES: EstacionServidor[] = [];
const DURACION_AVISO_MS = 8000;

/** Lo que el recorrido necesita del Mapa Murino del proyecto; sin él solo existe la vista Lista. */
export interface MapaRecorridoDeps {
  planos: readonly PlanoMapa[];
  datos: Record<string, DatosPlanoMapa | undefined>;
  cargandoDatos: boolean;
  errorPlano: string | null;
  onCargarDatos: (plano: PlanoMapa) => void;
  onCrearPlano: (nombre: string, origen: OrigenImagenPlano) => Promise<PlanoMapa | null>;
  onUbicar: (numero: number, planoId: string, posicion: PuntoNormalizado, servidor: readonly EstacionServidor[]) => void;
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
}

export interface RecorridoEstacionesProps {
  /** Actividad Instalación: no se evalúa consumo y las estaciones del plano no se traen solas. */
  primeraVisita: boolean;
  estaciones: readonly ItemEstacionPlanilla[];
  bloqueada: boolean;
  estacionSeleccionada: number | null;
  vecinas: { anterior: number | null; siguiente: number | null };
  faltantesPorEstacion: ReadonlyMap<number, number>;
  mensajesEstacionActiva: readonly string[];
  mapa?: MapaRecorridoDeps;
  accionesEstacion: AccionesEstacion;
  /** Cebo de la visita: las estaciones de cebo lo muestran colapsado. */
  ceboVisita?: {
    resumen: string;
    propias: readonly number[];
    coincide: (est: ItemEstacionPlanilla) => boolean;
    onMarcarPropio: (numero: number) => void;
    onUsarVisita: (numero: number) => void;
  };
  /** Elige la estación (sin desplazar el formulario). */
  onSeleccionarEstacion: (numero: number) => void;
  /** Celular, Inspeccionar: tocar un vacío del plano deja el recorrido sin estación elegida (el plano toma todo el alto). */
  onDeseleccionarEstacion?: () => void;
  /** Sin pendientes, "Continuar a Resultados" avanza al paso siguiente del formulario. */
  onContinuar?: () => void;
  /** Agrega la siguiente estación sin ubicarla (vista Lista). */
  onAgregarEstacion: () => void;
  /** Quita una estación de esta visita (retirada si ya existe en el servidor; descartada si solo era del borrador). */
  onRetirarEstacion: (numero: number, existeEnServidor: boolean) => void;
}

type Deshacer = { tipo: 'mover'; numero: number; planoId: string; anterior: PuntoNormalizado } | { tipo: 'crear'; numero: number };

/**
 * Recorrido de estaciones (paso 3 del DRT): el mapa es la pantalla. Celular vertical: plano arriba (~55 %) y panel de
 * la estación debajo; tablet o apaisado: plano a la izquierda (~60 %) y panel fijo a la derecha. Ocupa todo el alto
 * que le da el formulario, sin ScrollView externo: los gestos del plano no compiten con el scroll.
 */
export const RecorridoEstaciones: React.FC<RecorridoEstacionesProps> = ({
  primeraVisita,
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
  const { width, height } = useWindowDimensions();
  const disposicion = disposicionRecorrido(width, height);
  const tablet = disposicion === 'tablet';

  const planosMapa = mapa?.planos ?? [];
  const hayPlanos = planosMapa.length > 0;
  const [vistaElegida, setVistaElegida] = useState<VistaRecorrido | null>(null);
  const vista: VistaRecorrido = hayPlanos ? (vistaElegida ?? 'plano') : 'lista';
  const [modoElegido, setModoElegido] = useState<ModoRecorrido>('inspeccionar');
  // Editar solo existe sobre el plano y con la visita abierta.
  const modo: ModoRecorrido = modoElegido === 'editar' && vista === 'plano' && !bloqueada ? 'editar' : 'inspeccionar';
  const [tipoNuevo, setTipoNuevo] = useState<TipoDispositivoElegible>('CEBO_RATICIDA');
  const [planoElegido, setPlanoElegido] = useState<string | undefined>(undefined);
  const [leyendaAbierta, setLeyendaAbierta] = useState(false);
  const [nuevoPlanoAbierto, setNuevoPlanoAbierto] = useState(false);
  const [enfocar, setEnfocar] = useState<{ numero: number; nonce: number } | null>(null);
  const [fichaAmpliada, setFichaAmpliada] = useState(false);
  const [aviso, setAviso] = useState<AvisoMapa | null>(null);
  const deshacerRef = useRef<Deshacer | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nonceRef = useRef(0);

  const estActiva = useMemo(
    () => (estaciones.find((e) => e.numero === estacionSeleccionada) as EstacionMapa | undefined) ?? null,
    [estaciones, estacionSeleccionada],
  );
  const plano = planosMapa.find((p) => p.id === planoElegido) ?? planosMapa.find((p) => p.id === estActiva?.planoId) ?? planosMapa[0];
  const planoId = plano?.id;
  const datosPlano = planoId ? mapa?.datos[planoId] : undefined;
  const servidor = datosPlano?.estaciones ?? SIN_ESTACIONES;

  // Lo que cambia en cada render y los manejadores estables necesitan leer.
  const vivo = useRef({ estaciones, bloqueada, planoId, servidor, mapa, estActiva, tipoNuevo, modo, accionesEstacion, primeraVisita, tablet, onDeseleccionarEstacion });
  vivo.current = { estaciones, bloqueada, planoId, servidor, mapa, estActiva, tipoNuevo, modo, accionesEstacion, primeraVisita, tablet, onDeseleccionarEstacion };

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

  // Monitoreo: las estaciones del plano en el servidor se suman solas a la visita (sin botón). Idempotente: una vez
  // vinculadas figuran en el borrador y dejan de ser candidatas. En una Instalación no se traen: se instalan nuevas.
  const aVincular = useMemo(
    () => (!mapa || !planoId || bloqueada || primeraVisita || !datosPlano ? SIN_ESTACIONES : estacionesParaVincular(estaciones, servidor)),
    [mapa, planoId, bloqueada, primeraVisita, datosPlano, estaciones, servidor],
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

  const pendientes = useMemo(
    () => estaciones.filter((e) => !e.retirada && !estacionRevisada(e) && e.numero !== estacionSeleccionada).length,
    [estaciones, estacionSeleccionada],
  );
  const actualPendiente = estActiva ? !estActiva.retirada && !estacionRevisada(estActiva) : false;

  const mostrarAviso = useCallback((texto: string, deshacer: Deshacer | null) => {
    if (temporizador.current) clearTimeout(temporizador.current);
    deshacerRef.current = deshacer;
    setAviso({ texto, puedeDeshacer: deshacer !== null });
    temporizador.current = setTimeout(() => {
      deshacerRef.current = null;
      setAviso(null);
    }, DURACION_AVISO_MS);
  }, []);

  /** Elige la estación, abre su plano y centra el mapa en ella. */
  const seleccionar = useCallback(
    (numero: number) => {
      const est = vivo.current.estaciones.find((e) => e.numero === numero) as EstacionMapa | undefined;
      if (est?.planoId) setPlanoElegido(est.planoId);
      onSeleccionarEstacion(numero);
      nonceRef.current += 1;
      setEnfocar({ numero, nonce: nonceRef.current });
    },
    [onSeleccionarEstacion],
  );

  const tocarEstacion = useCallback(
    (numero: number) => {
      const v = vivo.current;
      if (v.planoId && v.mapa && !v.bloqueada && !v.estaciones.some((e) => e.numero === numero)) {
        const s = v.servidor.find((x) => x.numero === numero);
        if (s) v.mapa.onVincular(v.planoId, [s]);
      }
      seleccionar(numero);
    },
    [seleccionar],
  );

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
      if (activa && construirMarcadores(v.planoId, v.estaciones as readonly EstacionMapa[], v.servidor).sinUbicar.includes(activa.numero)) {
        // La estación elegida todavía no tiene lugar: este toque se lo da.
        v.mapa.onUbicar(activa.numero, v.planoId, pos, v.servidor);
        mostrarAviso(`Estación ${activa.numero} ubicada.`, null);
        return;
      }
      const numero = siguienteNumeroLibre(v.estaciones as readonly EstacionMapa[], v.servidor);
      if (numero === null) {
        mostrarAviso('El plano ya tiene 100 estaciones.', null);
        return;
      }
      // Celular: la estación nueva no se elige, para que el plano siga libre y se pueda crear la siguiente.
      v.mapa.onCrearEstacion({
        numero,
        tipoDispositivo: v.tipoNuevo,
        planoId: v.planoId,
        posicion: pos,
        estadoFisico: 'BUENAS_CONDICIONES',
        seleccionar: v.tablet,
      });
      mostrarAviso(`Estación ${numero} creada.`, { tipo: 'crear', numero });
    },
    [mostrarAviso],
  );

  const moverEstacion = useCallback(
    (numero: number, pos: PuntoNormalizado) => {
      const v = vivo.current;
      if (v.modo !== 'editar' || v.bloqueada || !v.planoId || !v.mapa) return;
      const previo = construirMarcadores(v.planoId, v.estaciones as readonly EstacionMapa[], v.servidor).marcadores.find((m) => m.numero === numero);
      if (!previo) return;
      if (!v.estaciones.some((e) => e.numero === numero)) {
        const s = v.servidor.find((x) => x.numero === numero);
        if (s) v.mapa.onVincular(v.planoId, [s]);
      }
      v.mapa.onUbicar(numero, v.planoId, pos, v.servidor);
      mostrarAviso(`Estación ${numero} movida.`, { tipo: 'mover', numero, planoId: v.planoId, anterior: previo.posicion });
    },
    [mostrarAviso],
  );

  const pedirRetirar = useCallback(
    (numero: number) => {
      const v = vivo.current;
      if (v.bloqueada || !v.planoId || !v.mapa) return;
      const planoActual = v.planoId;
      Alert.alert(`Retirar estación ${numero}`, 'La estación se quita del plano en esta visita. ¿Desea retirarla?', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Retirar',
          style: 'destructive',
          onPress: () => {
            const actual = vivo.current;
            const s = actual.servidor.find((x) => x.numero === numero);
            if (!actual.estaciones.some((e) => e.numero === numero) && s) actual.mapa?.onVincular(planoActual, [s]);
            onRetirarEstacion(numero, Boolean(s));
            mostrarAviso(`Estación ${numero} retirada.`, null);
          },
        },
      ]);
    },
    [mostrarAviso, onRetirarEstacion],
  );

  const deshacer = useCallback(() => {
    const d = deshacerRef.current;
    const v = vivo.current;
    if (!d) return;
    if (d.tipo === 'mover') {
      v.mapa?.onUbicar(d.numero, d.planoId, d.anterior, v.servidor);
      mostrarAviso(`Estación ${d.numero} vuelve a su lugar.`, null);
    } else {
      onRetirarEstacion(d.numero, false);
      mostrarAviso(`Estación ${d.numero} quitada.`, null);
    }
  }, [mostrarAviso, onRetirarEstacion]);

  /** Registra el estado con un toque; "Sin actividad" (lo más común) además avanza a la siguiente pendiente. */
  const registrarEstado = useCallback(
    (numero: number, estado: EstadoEstacionPlanilla) => {
      const v = vivo.current;
      const est = v.estaciones.find((e) => e.numero === numero);
      v.accionesEstacion.cambiarEstado(numero, estado);
      // El estado físico es Bueno por defecto: registrar la estación lo deja anotado sin otro toque.
      if (est && est.estadoFisico === undefined) v.accionesEstacion.cambiarEstadoFisico(numero, 'BUENAS_CONDICIONES');
      if (estado === 'SIN_ACTIVIDAD') {
        const siguiente = siguientePendiente(v.estaciones, numero);
        if (siguiente !== null) seleccionar(siguiente);
      }
    },
    [seleccionar],
  );

  const irAlSiguientePendiente = useCallback(() => {
    const siguiente = siguientePendiente(vivo.current.estaciones, estacionSeleccionada);
    if (siguiente !== null) seleccionar(siguiente);
  }, [estacionSeleccionada, seleccionar]);

  // Cambiar de planta no cambia la vista: desde la Lista se sigue en la Lista con la otra planta.
  const cambiarPlano = useCallback((id: string) => {
    setPlanoElegido(id);
  }, []);

  // Con planos, "+ N" lleva al plano en Editar (la estación nace ubicada al tocar); sin planos crea la estación sin plano.
  const agregarDesdeLista = useCallback(() => {
    if (vivo.current.mapa && vivo.current.mapa.planos.length > 0) {
      setVistaElegida('plano');
      setModoElegido('editar');
      return;
    }
    onAgregarEstacion();
  }, [onAgregarEstacion]);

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

  const ceboEnPanel = useMemo<CeboVisitaEnTarjeta | undefined>(
    () =>
      ceboVisita && estActiva
        ? {
            resumen: ceboVisita.resumen,
            onMarcarPropio: ceboVisita.onMarcarPropio,
            onUsarVisita: ceboVisita.onUsarVisita,
            propio: !ceboVisita.coincide(estActiva) || ceboVisita.propias.includes(estActiva.numero),
          }
        : undefined,
    // `coincide` cambia de identidad en cada render del formulario; lo que decide es la estación y el cebo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ceboVisita?.resumen, ceboVisita?.propias, ceboVisita?.onMarcarPropio, ceboVisita?.onUsarVisita, estActiva],
  );

  const historial = useMemo(
    () => historialReciente(estActiva ? servidor.find((s) => s.numero === estActiva.numero)?.historial : undefined),
    [estActiva, servidor],
  );

  const sinUbicarEnPlano = Boolean(vista === 'plano' && estActiva && sinUbicar.includes(estActiva.numero));

  let ayuda: string | null = null;
  if (modo === 'editar') {
    ayuda = sinUbicarEnPlano && estActiva
      ? `Toque para ubicar la estación ${estActiva.numero}`
      : `Toque para crear la estación ${siguienteNumeroLibre(estaciones as readonly EstacionMapa[], servidor) ?? ''} · arrastre para mover · mantenga pulsado para retirar`;
  }

  const cuerpoMapa =
    vista === 'plano' && plano ? (
      <MapaRecorrido
        plano={plano}
        datosPlano={datosPlano}
        cargandoDatos={mapa?.cargandoDatos ?? false}
        errorPlano={mapa?.errorPlano ?? null}
        marcadores={marcadores}
        seleccionada={estacionSeleccionada}
        modo={modo === 'editar' ? 'editar' : 'inspeccionar'}
        soloLectura={bloqueada}
        enfocar={enfocar}
        ayuda={ayuda}
        aviso={aviso}
        vacio={estaciones.length === 0 && modo === 'inspeccionar'}
        puedeEmpezar={!bloqueada}
        onEmpezar={() => setModoElegido('editar')}
        onTocarEstacion={tocarEstacion}
        onTocarVacio={tocarVacio}
        onMoverEstacion={moverEstacion}
        onPulsacionLarga={pedirRetirar}
        onDeshacer={deshacer}
      />
    ) : (
      <ListaRecorrido
        estaciones={enPlanoActivo}
        sinPlano={sinPlanoAsignado}
        seleccionada={estacionSeleccionada}
        bloqueada={bloqueada}
        siguienteNumero={siguienteNumeroLibre(estaciones as readonly EstacionMapa[], servidor)}
        agregaEnPlano={hayPlanos}
        onSeleccionar={seleccionar}
        onAgregar={agregarDesdeLista}
      />
    );

  // Celular, sin estación elegida: el plano usa todo el alto. Sin estaciones en la vista Plano el panel desaparece
  // (el mensaje vive sobre el plano); con estaciones queda una franja con "Siguiente pendiente".
  const franja = !tablet && estActiva === null && estaciones.length > 0;
  // En Editar (celular) el plano llena todo el alto aunque haya una estación elegida: se crea una tras otra sin panel.
  const panelOculto = !tablet && vista === 'plano' && ((estActiva === null && estaciones.length === 0) || modo === 'editar');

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

  const panel = (
    <PanelEstacion
      est={estActiva}
      total={estaciones.length}
      vecinas={vecinas}
      bloqueada={bloqueada}
      esPrimera={primeraVisita || Boolean(estActiva?.esInstalacion)}
      faltantes={estActiva ? (faltantesPorEstacion.get(estActiva.numero) ?? 0) : 0}
      mensajes={mensajesEstacionActiva}
      opcionesCebo={OPCIONES_CEBO}
      acciones={accionesEstacion}
      ceboVisita={ceboEnPanel}
      historial={historial}
      sinUbicarEnPlano={sinUbicarEnPlano}
      pendientes={pendientes}
      actualPendiente={actualPendiente}
      franja={franja}
      ampliada={ampliada}
      onAlternarAmpliada={puedeAmpliar ? alternarAmpliada : undefined}
      textoVacio={
        vista === 'plano'
          ? 'Aún no hay estaciones. Pase a «Editar plano» y toque el plano para crear la primera.'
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
        compacta={!tablet}
        tipoNuevo={tipoNuevo}
        puedeCrearPlano={Boolean(mapa)}
        onPlano={cambiarPlano}
        onModo={setModoElegido}
        onVista={setVistaElegida}
        onTipoNuevo={setTipoNuevo}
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
      {mapa ? <ModalNuevoPlano visible={nuevoPlanoAbierto} onCrear={crearPlano} onCerrar={() => setNuevoPlanoAbierto(false)} /> : null}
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
  zonaFranja: { flexGrow: 0, flexShrink: 0, maxHeight: 48 },
  zonaPanel: { flex: 45 },
  zonaMapaFranja: { flex: 30 },
  zonaPanelAmplia: { flex: 70 },
  zonaListaChica: { flex: 30 },
  zonaPanelGrande: { flex: 70 },
});
