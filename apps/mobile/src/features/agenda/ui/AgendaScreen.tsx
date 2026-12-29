import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  BackHandler,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { ResumenServicioTecnico, ServicioAtencion, TipoServicio } from '@gafer/contracts';
import { codigoEnFrase } from '@gafer/contracts';
import { useAuthStore } from '../../auth/model/use-auth-store';
import {
  useAgendaStore,
  filtrarSedesActivas,
  filtrarYOrdenarCerrados,
  FiltroEstadoCerrado,
  agruparSedesPorCliente,
  extraerTiposServicioSedes,
  construirListaAgendaHoy,
  envioCorrespondeAVisita,
  estadosVisitasAgenda,
  ItemAgenda,
  SedeActiva,
  GrupoSedesCliente,
  ElementoListaAgenda,
} from '../model/agenda';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { useSincronizacionStore } from '../../operaciones/model/use-sincronizacion-store';
import { describirSincronizacion } from '../../operaciones/model/estado-sincronizacion';
import { FormularioDrtScreen, FormularioCampoScreen, DetalleServicioCerradoModal } from '../../operaciones';
import {
  etiquetaEstadoInspeccion,
  etiquetaTipoServicio,
  formatearHorarioServicio,
} from '../../operaciones/model/formato-servicio';
import { MobileApiClient, MENSAJE_SESION_VENCIDA, SesionVencidaError } from '../../../shared/api/api-client';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import { AgendaCacheRepository } from '../model/agenda-cache.repository';
import { SedesCacheRepository, UltimaVisitaCacheRepository } from '../model/sedes-cache.repository';
import { avisar } from '../../../shared/ui/AvisoBreve';
import { mostrarDialogo } from '../../../shared/ui/DialogoConfirmacion';
import { CerradosCacheRepository } from '../model/cerrados-cache.repository';
import { PerfilTecnicoModal } from './PerfilTecnicoModal';
import { BarraSincronizacion } from '../../operaciones/ui/BarraSincronizacion';
import { Button, AlertBanner, Chip, Icono } from '../../../shared/ui';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { log } from '../../../shared/log';
import { ErrorBoundary } from '../../../shared/ui/ErrorBoundary';
import { usePrecargaPlanos } from '../../operaciones/model/precarga-planos';
import { contarPendientesCierreSesion } from '../model/pendientes-cierre-sesion';

/** Tope visual para contadores: evita que un número enorme desborde chips y pestañas. */
function formatearConteo(n: number): string {
  return Number.isFinite(n) && n > 99 ? '99+' : String(Number.isFinite(n) ? n : 0);
}

type VistaAgenda = 'AGENDA' | 'SEDES_ACTIVAS' | 'CERRADOS';

const PESTANAS: { vista: VistaAgenda; titulo: string; testID: string }[] = [
  { vista: 'AGENDA', titulo: 'Agenda', testID: 'tab-mi-agenda' },
  { vista: 'SEDES_ACTIVAS', titulo: 'Sedes', testID: 'tab-sedes' },
  { vista: 'CERRADOS', titulo: 'Cerrados', testID: 'tab-cerrados' },
];

/** Umbral de clientes para mostrar grupos de sedes expandidos por defecto sin búsqueda activa. */
const UMBRAL_CLIENTES_EXPANDIDOS = 5;

const minusculaInicial = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);
const capitalizarPrimera = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** "hh:mm" local de una fecha ISO. */
const horaCorta = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const AgendaScreen: React.FC = () => {
  const { usuario, token, cerrarSesion } = useAuthStore();
  const {
    items,
    sedesActivas,
    sedesDesactualizadas,
    motivoSedesDesactualizadas,
    errorSedes,
    cargarSedes,
    serviciosCerrados: serviciosCerradosLocal,
    atenciones,
    refrescarServiciosCerrados,
    sedeSeleccionada,
    visitaSeleccionada,
    cargando,
    error,
    agendaDesactualizada,
    motivoAgendaDesactualizada,
    cargarAgenda,
    iniciarAtencionVisita,
    iniciarAtencionEnSede,
    reabrirServicioObservado,
    reiniciarEstado: reiniciarAgenda,
  } = useAgendaStore();

  const borrador = useBorradorStore((state) => state.borrador);
  const borradores = useBorradorStore((state) => state.borradores);
  const resultadosSync = useSincronizacionStore((state) => state.resultados);
  const rechazosSync = useSincronizacionStore((state) => state.rechazos);
  const sincronizando = useSincronizacionStore((state) => state.sincronizando);
  const ultimaPasada = useSincronizacionStore((state) => state.ultimaPasada);
  const descartarBorrador = useBorradorStore((state) => state.descartarBorrador);
  const seleccionarBorrador = useBorradorStore((state) => state.seleccionarBorrador);
  const descargarBorrador = useBorradorStore((state) => state.descargarDeMemoria);
  const errorPersistencia = useBorradorStore((state) => state.errorPersistencia);
  const limpiarErrorPersistencia = useBorradorStore((state) => state.limpiarErrorPersistencia);

  const [vistaActiva, setVistaActiva] = useState<VistaAgenda>('AGENDA');
  const [busquedaSede, setBusquedaSede] = useState('');
  const [filtroTipoServicioSede, setFiltroTipoServicioSede] = useState<TipoServicio | null>(null);
  const [clientesExpandidos, setClientesExpandidos] = useState<Record<string, boolean>>({});
  const [modalBorradoresVisible, setModalBorradoresVisible] = useState(false);
  const [modalPerfilVisible, setModalPerfilVisible] = useState(false);
  const [modoFormularioDrt, setModoFormularioDrt] = useState(false);
  const [modoFormularioCampo, setModoFormularioCampo] = useState(false);
  // Desde dónde se abrió el acta DRT: al volver se regresa a ese mismo lugar.
  const [origenDrt, setOrigenDrt] = useState<'AGENDA' | 'FORMULARIO'>('AGENDA');
  const iniciandoAtencionRef = useRef(false);

  // GAF-104: Estado de servicios cerrados en solo lectura
  const [serviciosCerrados, setServiciosCerrados] = useState<ResumenServicioTecnico[]>([]);
  const [cargandoCerrados, setCargandoCerrados] = useState(false);
  const [errorCerrados, setErrorCerrados] = useState<string | null>(null);
  // Si hay valor, la lista de cerrados viene de la copia guardada (no se pudo descargar).
  const [cerradosDescargadoEn, setCerradosDescargadoEn] = useState<string | null>(null);
  // La copia guardada se muestra porque la sesión venció (no por falta de señal).
  const [cerradosSesionVencida, setCerradosSesionVencida] = useState(false);
  // Avisos del cierre hecho desde este teléfono (por ejemplo, insumos que el servidor no conocía), por servicio.
  const [avisosCierre, setAvisosCierre] = useState<Record<string, string>>({});
  const [servicioDetalle, setServicioDetalle] = useState<ResumenServicioTecnico | null>(null);
  const [modalDetalleVisible, setModalDetalleVisible] = useState(false);
  const [abrirModalConCorreccion, setAbrirModalConCorreccion] = useState(false);
  const [busquedaCerrados, setBusquedaCerrados] = useState('');
  const [filtroEstadoCerrados, setFiltroEstadoCerrados] = useState<FiltroEstadoCerrado>('TODOS');

  const tecnicoId = usuario?.id || 'tecnico-defecto-id';
  // El token de 8 horas venció: los datos siguen en el teléfono y se envían al volver a iniciar sesión.
  const sesionVencida = Object.values(resultadosSync).some((r) => r.estado === 'SESION_VENCIDA');

  const nombreUsuario =
    [usuario?.nombres, usuario?.apellidos].filter(Boolean).join(' ').trim() || 'Técnico Operador';

  const recargarAgendaYSedes = useCallback(() => {
    const cliente = new MobileApiClient();
    cargarSedes({
      obtener: () => cliente.obtenerSedesActivas(token || undefined),
      cache: new SedesCacheRepository(),
    });
    const cache = new AgendaCacheRepository();
    cargarAgenda(tecnicoId, {
      obtener: (fecha) => cliente.obtenerAgenda(fecha, token || undefined),
      cache,
    });
  }, [cargarAgenda, cargarSedes, tecnicoId, token]);

  useEffect(() => {
    recargarAgendaYSedes();
  }, [recargarAgendaYSedes]);

  // Al volver la señal se refresca la copia guardada; al cerrarse un servicio, también: el saldo de los lotes ya es otro.
  const cerradosVistosRef = useRef(new Set<string>());
  const ultimaPasadaRef = useRef<string | null>(ultimaPasada);
  useEffect(() => {
    if (!ultimaPasada || ultimaPasada === ultimaPasadaRef.current) return;
    ultimaPasadaRef.current = ultimaPasada;
    const cerrados = Object.values(resultadosSync).filter((r) => r.estado === 'CERRADO').map((r) => r.servicioId);
    const recienCerrado = cerrados.some((id) => !cerradosVistosRef.current.has(id));
    cerradosVistosRef.current = new Set(cerrados);
    if (agendaDesactualizada || sedesDesactualizadas || recienCerrado) {
      recargarAgendaYSedes();
    }
  }, [ultimaPasada, resultadosSync, agendaDesactualizada, sedesDesactualizadas, recargarAgendaYSedes]);

  // Mapa Murino sin señal: los planos (lista, imagen y último mapa) de los proyectos de la agenda quedan en el teléfono.
  usePrecargaPlanos(items.map((i) => i.proyectoId), token);

  // GAF-115: saber qué servicios ya se cerraron en este celular (en cola o ya enviados).
  useEffect(() => {
    refrescarServiciosCerrados();
  }, [items, sedesActivas, resultadosSync, refrescarServiciosCerrados]);

  // GAF-104: Cargar servicios cerrados reales desde la API; sin señal se muestra la última lista descargada.
  const cargarServiciosCerrados = useCallback(async () => {
    setCargandoCerrados(true);
    setErrorCerrados(null);
    try {
      const client = new MobileApiClient();
      const res = await client.obtenerMisServicios(token || undefined);
      setServiciosCerrados(res);
      setCerradosDescargadoEn(null);
      setCerradosSesionVencida(false);
      try {
        await new CerradosCacheRepository().guardar(tecnicoId, res);
      } catch (errCache) {
        log.warn('No se pudo guardar la lista de cerrados:', errCache);
      }
      setAvisosCierre(await new EnviosServicioRepository(undefined, tecnicoId).listarAvisosCierre().catch(() => ({})));
    } catch (err: unknown) {
      let guardado = null;
      try {
        guardado = await new CerradosCacheRepository().obtener(tecnicoId);
      } catch {
        guardado = null;
      }
      if (guardado) {
        // Los avisos del cierre son locales: también se muestran sin señal.
        setAvisosCierre(await new EnviosServicioRepository(undefined, tecnicoId).listarAvisosCierre().catch(() => ({})));
        setServiciosCerrados(guardado.servicios);
        setCerradosDescargadoEn(guardado.actualizadoEn);
        setCerradosSesionVencida(err instanceof SesionVencidaError);
      } else {
        setServiciosCerrados([]);
        setCerradosDescargadoEn(null);
        const mensaje =
          err instanceof Error && err.message
            ? err.message
            : 'No se pudieron cargar los servicios cerrados. Revise la señal e intente de nuevo.';
        setErrorCerrados(mensaje);
      }
    } finally {
      setCargandoCerrados(false);
    }
  }, [token, tecnicoId]);

  useEffect(() => {
    if (vistaActiva === 'CERRADOS') {
      cargarServiciosCerrados();
    }
  }, [vistaActiva, cargarServiciosCerrados]);

  // A closing confirmed while this tab is open changes the list: a resent service must stop showing as "Observado".
  const resultadosVistosRef = useRef(resultadosSync);
  useEffect(() => {
    const vistos = resultadosVistosRef.current;
    resultadosVistosRef.current = resultadosSync;
    const hayCierreNuevo = Object.values(resultadosSync).some((r) => r.estado === 'CERRADO' && vistos[r.servicioId] !== r);
    if (vistaActiva === 'CERRADOS' && hayCierreNuevo) void cargarServiciosCerrados();
  }, [resultadosSync, vistaActiva, cargarServiciosCerrados]);

  // Botón atrás de Android: desde otra pestaña vuelve a "Agenda"; en "Agenda" deja el comportamiento normal.
  // Con un formulario abierto o el detalle de un cerrado, esas pantallas manejan su propio "atrás".
  useEffect(() => {
    if (modoFormularioCampo || modoFormularioDrt || modalDetalleVisible) return;
    const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => {
      if (vistaActiva !== 'AGENDA') {
        setVistaActiva('AGENDA');
        return true;
      }
      return false;
    });
    return () => suscripcion.remove();
  }, [modoFormularioCampo, modoFormularioDrt, modalDetalleVisible, vistaActiva]);

  // Lista consolidada de borradores activos del técnico (evita duplicados si solo vino `borrador`).
  const borradoresActivos = useMemo(() => {
    const mapa = new Map<string, NonNullable<typeof borrador>>();
    for (const b of borradores) {
      if (!b.bloqueada) mapa.set(b.servicioId, b);
    }
    if (borrador && !mapa.has(borrador.servicioId)) {
      mapa.set(borrador.servicioId, borrador);
    }
    return Array.from(mapa.values());
  }, [borrador, borradores]);

  const idsBorradoresActivos = useMemo(
    () => new Set(borradoresActivos.map((b) => b.servicioId)),
    [borradoresActivos],
  );

  // Estado de cada visita del día: con dos visitas del mismo servicio, solo la que se atiende figura en curso o cerrada.
  const estadosVisitas = useMemo(
    () =>
      estadosVisitasAgenda(items, {
        serviciosEnCurso: idsBorradoresActivos,
        serviciosCerrados: serviciosCerradosLocal,
        atenciones,
      }),
    [items, idsBorradoresActivos, serviciosCerradosLocal, atenciones],
  );

  // Guarda de cierre de sesión para prevención de pérdida de datos offline
  const handleCerrarSesion = async () => {
    const usuarioId = usuario?.id;
    if (!usuarioId) return;
    const sigueEnSesion = () => {
      const actual = useAuthStore.getState();
      return actual.usuario?.id === usuarioId && actual.token === token;
    };
    let aviso = '';
    try {
      const pendientes = await contarPendientesCierreSesion(usuarioId);
      if (pendientes && Object.values(pendientes).some(cantidad => cantidad > 0)) {
        const { borradores, cierres, operaciones, archivos, planos } = pendientes;
        aviso = `Pendientes en este teléfono\nBorradores: ${borradores} · Cierres: ${cierres} · Operaciones: ${operaciones}\nArchivos: ${archivos} · Planos: ${planos}\n\n`;
      }
    } catch (error) {
      log.warn('No se pudieron contar los pendientes antes de cerrar sesión:', error);
      aviso = 'No se pudo consultar cuántos datos siguen pendientes.\n\n';
    }
    if (!sigueEnSesion()) return;

    const mensaje = `${aviso}Los datos guardados se conservarán. Para volver a ingresar necesita Internet. ¿Cerrar sesión?`;
    mostrarDialogo('Cerrar sesión', mensaje, [
      { text: 'Seguir en la app', style: 'cancel' },
      {
        text: 'Cerrar sesión',
        style: 'destructive',
        onPress: async () => {
          if (!sigueEnSesion()) return;
          // El borrador queda en disco (no se pierde trabajo sin sincronizar), pero sale
          // de la pantalla: el siguiente técnico que use el celular no lo ve.
          descargarBorrador();
          reiniciarAgenda();
          await cerrarSesion();
        },
      },
    ]);
  };

  const handleIniciarVisita = async (visita: ItemAgenda) => {
    if (iniciandoAtencionRef.current) return;
    iniciandoAtencionRef.current = true;
    try {
      const iniciado = await iniciarAtencionVisita(visita.id);
      if (iniciado) {
        setModoFormularioCampo(true);
      }
    } finally {
      iniciandoAtencionRef.current = false;
    }
  };

  const handleIniciarSede = async (sede: SedeActiva, servicio: ServicioAtencion) => {
    if (iniciandoAtencionRef.current) return;
    iniciandoAtencionRef.current = true;
    try {
      const cliente = new MobileApiClient();
      const iniciado = await iniciarAtencionEnSede(sede, servicio, {
        obtener: (servicioId) => cliente.obtenerUltimaVisitaServicio(servicioId, token || undefined),
        cache: new UltimaVisitaCacheRepository(),
      });
      if (iniciado) {
        setModoFormularioCampo(true);
      }
    } finally {
      iniciandoAtencionRef.current = false;
    }
  };

  const handleContinuarBorrador = async (servicioId: string) => {
    setModalBorradoresVisible(false);
    // Si al salir del formulario quedó un guardado en curso, se espera: se abre con lo último guardado, no con una copia anterior.
    await useBorradorStore.getState().esperarGuardados();
    seleccionarBorrador(servicioId);
    const { borradores: activos, borrador: enFoco } = useBorradorStore.getState();
    const elegido = activos.find((b) => b.servicioId === servicioId) ?? enFoco;
    if (elegido?.datosDrt && !elegido.datosCampo) {
      setOrigenDrt('AGENDA');
      setModoFormularioDrt(true);
    } else {
      setModoFormularioCampo(true);
    }
  };

  // Descartar borra SOLO el borrador de este teléfono. Lo que ya está en la cola de envío nunca se toca.
  const handleDescartarBorrador = async (servicioIdEspecifico?: string) => {
    const objetivo = servicioIdEspecifico
      ? borradoresActivos.find((b) => b.servicioId === servicioIdEspecifico)
      : borrador;
    if (!objetivo) return;
    const tieneDatos = objetivo.datosCampo !== undefined || objetivo.datosDrt !== undefined;
    let parteFinalizada = false;
    try {
      parteFinalizada = (await new EnviosServicioRepository(undefined, tecnicoId).obtener(objetivo.servicioId))?.cierre === 'ESPERANDO_SECCIONES';
    } catch {
      // Sin acceso al almacenamiento: se avisa igual que se borrará lo no enviado.
    }

    const detalle = objetivo.clienteRazonSocial
      ? ` (${objetivo.clienteRazonSocial}${objetivo.sedeNombre ? ` · ${objetivo.sedeNombre}` : ''})`
      : '';
    const mensaje = [
      `Se borrarán de este teléfono los datos de este servicio${detalle} que aún no se enviaron. Esta acción no se puede deshacer.`,
      parteFinalizada ? 'Lo que ya finalizó se enviará igual y el servicio se cerrará con eso.' : '',
      tieneDatos ? 'Si desea conservarlos, elija "Finalizar y enviar".' : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    mostrarDialogo('Descartar borrador', mensaje, [
      { text: 'Cancelar', style: 'cancel' },
      ...(tieneDatos
        ? [
            {
              text: 'Finalizar y enviar',
              onPress: () => {
                // Se abre la sección con datos para revisarla y finalizarla desde su propio botón.
                void handleContinuarBorrador(objetivo.servicioId);
              },
            },
          ]
        : []),
      {
        text: 'Descartar',
        style: 'destructive' as const,
        onPress: async () => {
          if (await descartarBorrador(objetivo.servicioId)) {
            await useSincronizacionStore.getState().actualizarTrasDescartarBorrador(objetivo.servicioId);
            refrescarServiciosCerrados();
          }
        },
      },
    ]);
  };

  const handleReintentarRechazo = async (servicioId: string) => {
    if (!usuario || !token) return;
    try {
      await useSincronizacionStore.getState().reintentarFallidas({ token, usuarioId: usuario.id }, servicioId);
    } catch {
      avisar('No se pudo reintentar el envío. Inténtelo de nuevo.', { tipo: 'error' });
    }
  };

  const handleDescartarRechazo = (servicioId: string, cierreRechazado: boolean) => {
    if (!usuario) return;
    const usuarioId = usuario.id;
    const mensaje = cierreRechazado
      ? 'Se descartarán los datos rechazados y se cancelará la solicitud de cierre. Lo que ya recibió el servidor se conserva.'
      : 'Se descartarán solo los datos rechazados. Si el cierre sigue pendiente, se enviará con los datos restantes.';
    mostrarDialogo('Descartar envío rechazado', `${mensaje} Esta acción no se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Descartar', style: 'destructive',
        onPress: async () => {
          try {
            await useSincronizacionStore.getState().descartarRechazo(servicioId, usuarioId);
          } catch {
            avisar('No se pudo descartar el envío. Inténtelo de nuevo.', { tipo: 'error' });
          }
        },
      },
    ]);
  };

  // GAF-48: un servicio devuelto por el Supervisor se reabre como borrador para corregir y reenviar.
  const handleCorregirObservado = async (servicio: ResumenServicioTecnico) => {
    if (iniciandoAtencionRef.current) return;
    iniciandoAtencionRef.current = true;
    try {
      // Los datos del envío (lo que el técnico llenó y la configuración del servicio) se piden al servidor.
      const cliente = new MobileApiClient();
      const fuenteCorreccion = { obtener: (inspeccionId: string) => cliente.obtenerDatosCorreccion(inspeccionId, token || undefined) };
      if (await reabrirServicioObservado(servicio, fuenteCorreccion)) setModoFormularioCampo(true);
    } finally {
      iniciandoAtencionRef.current = false;
    }
  };

  // Lista unificada de visitas de hoy: primero asignadas al técnico, debajo las disponibles sin asignar (Decisión C12).
  const elementosAgendaHoy = useMemo(
    () => construirListaAgendaHoy(items, tecnicoId),
    [items, tecnicoId],
  );

  // Mapa rápido servicioId -> visita programada hoy, para vincular desde Sedes sin perder visitaId (GAF-114).
  const visitasHoyPorServicio = useMemo(() => {
    const mapa = new Map<string, ItemAgenda>();
    for (const visita of items) {
      // Con varias visitas del servicio hoy, se vincula la que aún falta atender (no la que ya está en revisión).
      const actual = mapa.get(visita.servicioId);
      if (!actual || (actual.estadoCampo === 'EN_REVISION' && visita.estadoCampo !== 'EN_REVISION')) {
        mapa.set(visita.servicioId, visita);
      }
    }
    return mapa;
  }, [items]);

  // Tipos de servicio disponibles en sedes activas para filtros rápidos.
  const tiposServicioSedes = useMemo(
    () => extraerTiposServicioSedes(sedesActivas),
    [sedesActivas],
  );

  // Filtrado y agrupación por cliente de sedes activas (§8.2).
  const sedesMostradas = useMemo(
    () => filtrarSedesActivas(sedesActivas, busquedaSede, filtroTipoServicioSede),
    [sedesActivas, busquedaSede, filtroTipoServicioSede],
  );
  const gruposSedes = useMemo(
    () => agruparSedesPorCliente(sedesMostradas),
    [sedesMostradas],
  );
  const hayFiltroSedeActivo = busquedaSede.trim().length > 0 || filtroTipoServicioSede !== null;
  const expandirPorDefecto = hayFiltroSedeActivo || gruposSedes.length <= UMBRAL_CLIENTES_EXPANDIDOS;

  const observadosCount = useMemo(
    () => serviciosCerrados.filter((s) => s.estado === 'OBSERVADO').length,
    [serviciosCerrados],
  );
  const enRevisionCount = useMemo(
    () => serviciosCerrados.filter((s) => s.estado === 'ENVIADO_A_REVISION' || s.estado === 'CERRADO').length,
    [serviciosCerrados],
  );
  const aprobadosCount = useMemo(
    () => serviciosCerrados.filter((s) => s.estado === 'APROBADO').length,
    [serviciosCerrados],
  );
  const cerradosVisibles = useMemo(
    () => filtrarYOrdenarCerrados(serviciosCerrados, filtroEstadoCerrados, busquedaCerrados),
    [serviciosCerrados, filtroEstadoCerrados, busquedaCerrados],
  );
  const hayFiltroCerradosActivo = busquedaCerrados.trim().length > 0 || filtroEstadoCerrados !== 'TODOS';

  const toggleClienteExpandido = (clienteId: string) => {
    setClientesExpandidos((prev) => {
      const actual = prev[clienteId] ?? expandirPorDefecto;
      return { ...prev, [clienteId]: !actual };
    });
  };

  const renderItemVisita = ({ item }: { item: ItemAgenda }) => {
    const esTitular = item.tecnicoTitularId === tecnicoId;
    const esAbierta = item.tecnicoTitularId === null;
    const estadoVisita = estadosVisitas[item.id] ?? 'PENDIENTE';
    const estaCerrado = estadoVisita === 'CERRADA';
    // El servidor ya tiene la inspección de esta visita cerrada o en revisión.
    const yaAtendida = estadoVisita === 'ATENDIDA';
    const estaEnCurso = estadoVisita === 'EN_CURSO';
    const enEspera = estadoVisita === 'EN_ESPERA';

    return (
      <View style={styles.fichaOrden}>
        <View style={styles.fichaCabecera}>
          <View style={styles.fichaOrdenInfo}>
            <Text style={styles.numeroOrdenTexto} numberOfLines={1}>
              {item.numeroOrden || `ORD-${item.id.slice(0, 8)}`}
            </Text>
            {item.hora ? <Text style={styles.horaTexto}>{item.hora} hrs</Text> : null}
          </View>

          {esTitular ? (
            <View style={styles.badgeTitular}>
              <Text style={styles.textoBadgeTitular} numberOfLines={2}>Asignada a usted</Text>
            </View>
          ) : esAbierta ? (
            <View style={styles.badgeAbierta}>
              <Text style={styles.textoBadgeAbierta} numberOfLines={2}>Abierta, sin técnico asignado</Text>
            </View>
          ) : (
            <View style={styles.badgeColega}>
              <Text style={styles.textoBadgeColega} numberOfLines={2}>Otro técnico</Text>
            </View>
          )}
        </View>

        <Text style={styles.clienteNombre} numberOfLines={2}>{item.clienteRazonSocial}</Text>
        <Text style={styles.sedeNombre} numberOfLines={2}>{item.sedeNombre}</Text>
        <Text style={styles.direccionTexto} numberOfLines={2}>{item.sedeDireccion}</Text>
        <Text style={styles.servicioTexto} numberOfLines={2}>{item.servicioTipo}</Text>
        {(() => {
          const atencion = atenciones[item.servicioId];
          // Send results live in memory; after reopening the app the confirmed closing is read from the phone's storage.
          const confirmado = estaCerrado && atencion?.cierre === 'CERRADO'
            ? { servicioId: item.servicioId, estado: 'CERRADO' as const, aviso: atencion.aviso }
            : undefined;
          const sync = envioCorrespondeAVisita(item, items, estadosVisitas, atenciones)
            ? describirSincronizacion(resultadosSync[item.servicioId]) ?? describirSincronizacion(confirmado)
            : null;
          if (!sync && estaCerrado) {
            return (
              <Text testID={`estado-sync-${item.id}`} style={styles.estadoSyncTexto}>
                Cerrado en este celular. Se enviará solo cuando haya conexión.
              </Text>
            );
          }
          return sync ? (
            <Text
              testID={`estado-sync-${item.id}`}
              style={[styles.estadoSyncTexto, sync.tono === 'ok' && styles.estadoSyncOk, sync.tono === 'error' && styles.estadoSyncError]}
            >
              {sync.texto}
            </Text>
          ) : null;
        })()}

        {item.observaciones ? (
          <Text style={styles.observacionesTexto} numberOfLines={2}>
            Nota: {item.observaciones}
          </Text>
        ) : null}
        {item.servicioObservaciones ? (
          <Text style={styles.observacionesTexto} numberOfLines={3}>
            Indicaciones del servicio: {item.servicioObservaciones}
          </Text>
        ) : null}

        <View style={styles.accionesVisita}>
          {estaCerrado ? (
            <View testID={`servicio-cerrado-${item.id}`} style={styles.badgeEnCurso}>
              <Icono nombre="completo" color={TOKENS.verde} />
              <Text style={styles.textoEnCurso}>Servicio cerrado</Text>
            </View>
          ) : yaAtendida ? (
            <View testID={`visita-atendida-${item.id}`} style={styles.badgeEnCurso}>
              <Icono nombre="completo" color={TOKENS.verde} />
              <Text style={styles.textoEnCurso}>Visita atendida · en revisión</Text>
            </View>
          ) : enEspera ? (
            <View
              testID={`visita-en-espera-${item.id}`}
              style={styles.badgeEnEspera}
              accessibilityLabel="Visita programada. Se atiende al terminar la otra visita de este servicio."
            >
              <Icono nombre="circulo" color={TOKENS.inkSoft} />
              <Text style={styles.textoEnEspera}>Programada · se atiende al terminar la otra visita de este servicio</Text>
            </View>
          ) : estaEnCurso ? (
            <TouchableOpacity
              testID={`boton-continuar-${item.id}`}
              style={styles.badgeEnCurso}
              onPress={() => handleContinuarBorrador(item.servicioId)}
              accessibilityRole="button"
              accessibilityLabel={`Continuar servicio en curso de ${item.sedeNombre}`}
            >
              <Icono nombre="enCurso" color={TOKENS.verde} />
              <Text style={styles.textoEnCurso}>En atención · Continuar</Text>
              <Icono nombre="siguiente" color={TOKENS.verde} />
            </TouchableOpacity>
          ) : (
            <Button
              testID={`boton-atender-${item.id}`}
              titulo={esTitular ? 'Atender visita' : 'Tomar visita'}
              onPress={() => handleIniciarVisita(item)}
              variante={esTitular ? 'primario' : 'secundario'}
              style={styles.botonAtender}
            />
          )}
        </View>
      </View>
    );
  };

  const renderElementoAgenda = ({ item }: { item: ElementoListaAgenda }) => {
    if (item.tipo === 'SECCION') {
      return (
        <View style={styles.cabeceraSeccionAgenda} testID={item.id}>
          <Text style={styles.tituloSeccionAgenda} numberOfLines={1}>{item.titulo}</Text>
          <Text style={styles.conteoSeccionAgenda}>{formatearConteo(item.cantidad)}</Text>
        </View>
      );
    }
    return renderItemVisita({ item: item.visita });
  };

  const renderGrupoSedeCliente = ({ item: grupo }: { item: GrupoSedesCliente }) => {
    const expandido = hayFiltroSedeActivo
      ? true
      : (clientesExpandidos[grupo.clienteId] ?? expandirPorDefecto);
    const etiquetaConteo = grupo.sedes.length === 1 ? '1 sede' : `${grupo.sedes.length} sedes`;

    return (
      <View style={styles.grupoClienteContenedor} testID={`grupo-cliente-${grupo.clienteId}`}>
        <TouchableOpacity
          testID={`cabecera-cliente-${grupo.clienteId}`}
          style={styles.grupoClienteCabecera}
          onPress={() => toggleClienteExpandido(grupo.clienteId)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandido }}
        >
          <View style={styles.grupoClienteInfo}>
            <Text style={styles.grupoClienteNombre} numberOfLines={2}>{grupo.clienteRazonSocial}</Text>
            <Text style={styles.grupoClienteConteo} numberOfLines={1}>{etiquetaConteo}</Text>
          </View>
          <Icono nombre={expandido ? 'desplegar' : 'siguiente'} tamano="lg" color={TOKENS.inkSoft} />
        </TouchableOpacity>

        {expandido ? (
          <View style={styles.grupoClienteLista}>
            {grupo.sedes.map((sede) => (
              <View key={sede.id} style={styles.fichaSede}>
                <Text style={styles.sedeNombre} numberOfLines={2}>{sede.nombre}</Text>
                <Text style={styles.direccionTexto} numberOfLines={2}>
                  {[sede.direccionSede, sede.distrito].filter(Boolean).join(' · ')}
                </Text>

                <View style={styles.accionesVisita}>
                  {sede.servicios.map((servicio) => {
                    const visitaHoy = visitasHoyPorServicio.get(servicio.servicioId);
                    if (serviciosCerradosLocal.includes(servicio.servicioId)) {
                      return (
                        <View
                          key={servicio.servicioId}
                          testID={`servicio-cerrado-${servicio.servicioId}`}
                          style={styles.badgeEnCurso}
                        >
                          <Icono nombre="completo" color={TOKENS.verde} />
                          <Text style={[styles.textoEnCurso, styles.textoEnCursoFlexible]} numberOfLines={2}>
                            Cerrado: {etiquetaTipoServicio(servicio.tipoServicio)}
                          </Text>
                        </View>
                      );
                    }
                    if (visitaHoy?.estadoCampo === 'EN_REVISION') {
                      return (
                        <View
                          key={servicio.servicioId}
                          testID={`visita-atendida-${servicio.servicioId}`}
                          style={styles.badgeEnCurso}
                        >
                          <Icono nombre="completo" color={TOKENS.verde} />
                          <Text style={[styles.textoEnCurso, styles.textoEnCursoFlexible]} numberOfLines={2}>
                            Visita atendida hoy: {etiquetaTipoServicio(servicio.tipoServicio)} · en revisión
                          </Text>
                        </View>
                      );
                    }
                    const enAtencion = idsBorradoresActivos.has(servicio.servicioId);
                    if (enAtencion) {
                      return (
                        <TouchableOpacity
                          key={servicio.servicioId}
                          style={styles.badgeEnCurso}
                          onPress={() => handleContinuarBorrador(servicio.servicioId)}
                          accessibilityRole="button"
                        >
                          <Icono nombre="enCurso" color={TOKENS.verde} />
                          <Text style={[styles.textoEnCurso, styles.textoEnCursoFlexible]} numberOfLines={2}>
                            En atención: {etiquetaTipoServicio(servicio.tipoServicio)} · Continuar
                          </Text>
                          <Icono nombre="siguiente" color={TOKENS.verde} />
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <View key={servicio.servicioId} style={styles.itemServicioSede}>
                        {visitaHoy ? (
                          <Text style={styles.avisoVisitaHoy} numberOfLines={1}>
                            {visitaHoy.hora ? `Programada hoy ${visitaHoy.hora} hrs` : 'Programada hoy'}
                          </Text>
                        ) : null}
                        <Button
                          testID={`boton-sede-${sede.id}-${servicio.servicioId}`}
                          titulo={`Atender ${minusculaInicial(etiquetaTipoServicio(servicio.tipoServicio))}`}
                          onPress={() =>
                            visitaHoy
                              ? handleIniciarVisita(visitaHoy)
                              : handleIniciarSede(sede, servicio)
                          }
                          variante={visitaHoy ? 'primario' : 'secundario'}
                          style={styles.botonAtender}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  // GAF-104: Renderizado de tarjetas de servicios cerrados en solo lectura
  const renderItemServicioCerrado = ({ item }: { item: ResumenServicioTecnico }) => {
    const etiquetaEstado = etiquetaEstadoInspeccion(item.estado);
    return (
      <View style={styles.tarjetaCerrado} testID={`tarjeta-cerrado-${item.id}`}>
        <View style={styles.cabeceraCerrado}>
          <Text style={styles.codigoCerrado} numberOfLines={1}>{item.codigoInspeccion}</Text>
          <View style={styles.badgeCerradoSoloLectura}>
            <Text style={styles.textoBadgeCerrado} numberOfLines={1}>{etiquetaEstado}</Text>
          </View>
        </View>

        <Text style={styles.clienteCerrado} numberOfLines={2}>
          {item.clienteRazonSocial || 'Cliente no especificado'}
        </Text>
        <Text style={styles.sedeCerrado} numberOfLines={2}>
          Sede: {item.sedeNombre || 'No especificada'}
        </Text>
        <Text style={styles.servicioCerrado} numberOfLines={2}>
          Servicio: {etiquetaTipoServicio(item.servicioTipo)}
        </Text>
        <Text style={styles.horarioCerrado} numberOfLines={2}>
          {item.fechaEjecucion ? `${item.fechaEjecucion} · ` : ''}{formatearHorarioServicio(item.horaInicio, item.horaFin)}
        </Text>

        {avisosCierre[item.servicioId] && item.estado !== 'OBSERVADO' ? (
          <Text testID={`aviso-cierre-${item.id}`} style={styles.avisoCierre}>
            {avisosCierre[item.servicioId]}
          </Text>
        ) : null}

        {item.estado === 'OBSERVADO' && item.observacion ? (
          <View testID={`motivo-observacion-${item.id}`} style={styles.cajaObservacion}>
            <Text style={styles.tituloObservacion}>Devuelto para corregir</Text>
            <Text style={styles.textoObservacion}>{item.observacion.motivo}</Text>
            <Text style={styles.detalleObservacion}>
              {item.observacion.autor.usuario} · {item.observacion.fecha.slice(0, 10)} · Informe{' '}
              {codigoEnFrase(item.observacion.documentoCodigo)}
            </Text>
          </View>
        ) : null}

        <View style={styles.accionesCerrado}>
          <TouchableOpacity
            testID={`boton-ver-reporte-${item.id}`}
            style={styles.botonVerReporte}
            onPress={() => {
              setAbrirModalConCorreccion(false);
              setServicioDetalle(item);
              setModalDetalleVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Ver reporte de ${item.codigoInspeccion}`}
          >
            <Text style={styles.textoBotonVerReporte} numberOfLines={1}>Ver reporte</Text>
          </TouchableOpacity>

          {item.puedeSolicitarCorreccion ? (
            <TouchableOpacity
              testID={`boton-pedir-correccion-${item.id}`}
              style={styles.botonPedirCorreccion}
              onPress={() => {
                setAbrirModalConCorreccion(true);
                setServicioDetalle(item);
                setModalDetalleVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Pedir corrección de ${item.codigoInspeccion}`}
            >
              <Text style={styles.textoBotonPedirCorreccion} numberOfLines={1}>Pedir corrección</Text>
            </TouchableOpacity>
          ) : null}

          {item.estado === 'OBSERVADO' ? (
            <TouchableOpacity
              testID={`boton-corregir-${item.id}`}
              style={styles.botonPedirCorreccion}
              onPress={() => handleCorregirObservado(item)}
              accessibilityRole="button"
              accessibilityLabel="Corregir y reenviar el servicio observado"
            >
              <Text style={styles.textoBotonPedirCorreccion}>Corregir y reenviar</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const volverDeFormularioCampo = () => {
    setModoFormularioCampo(false);
    refrescarServiciosCerrados();
  };
  const volverDeFormularioDrt = () => {
    setModoFormularioDrt(false);
    // Si el acta se abrió desde el formulario de campo, se vuelve a él y no a la agenda.
    if (origenDrt === 'FORMULARIO') setModoFormularioCampo(true);
    refrescarServiciosCerrados();
  };

  if (modoFormularioCampo) {
    return (
      <ErrorBoundary nombre="el formulario de campo" onIrAlInicio={volverDeFormularioCampo}>
        <FormularioCampoScreen onVolver={volverDeFormularioCampo} proyectoId={visitaSeleccionada?.proyectoId ?? sedeSeleccionada?.id} />
      </ErrorBoundary>
    );
  }

  if (modoFormularioDrt) {
    return (
      <ErrorBoundary nombre="el acta DRT" onIrAlInicio={volverDeFormularioDrt}>
        <FormularioDrtScreen onVolver={volverDeFormularioDrt} proyectoId={visitaSeleccionada?.proyectoId ?? sedeSeleccionada?.id} />
      </ErrorBoundary>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="light" />

      {/* Cabecera superior con estilo de Garita de Control */}
      <View style={styles.header}>
        <View style={styles.headerInfo}>
          <Text style={styles.appTitulo} numberOfLines={1}>GAFER Saneamiento Ambiental</Text>
          <Text style={styles.usuarioNombre} numberOfLines={1}>
            {nombreUsuario}
          </Text>
          <Text style={styles.fechaTexto} numberOfLines={1}>
            {capitalizarPrimera(
              new Date().toLocaleDateString('es-PE', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            )}
          </Text>
        </View>

        <View style={styles.accionesCabecera}>
          <TouchableOpacity
            testID="btn-perfil-tecnico"
            style={styles.botonCabecera}
            onPress={() => setModalPerfilVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Mi perfil y firma"
          >
            <Icono nombre="usuario" color={TOKENS.marcaInk} />
            <Text style={styles.textoBotonCabecera}>Perfil</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="boton-logout"
            style={styles.botonCabecera}
            onPress={handleCerrarSesion}
            accessibilityRole="button"
            accessibilityLabel="Cerrar sesión"
          >
            <Icono nombre="salir" color={TOKENS.marcaInk} />
            <Text style={styles.textoBotonCabecera}>Salir</Text>
          </TouchableOpacity>
        </View>
      </View>

      <BarraSincronizacion />

      {rechazosSync.length > 0 ? (
        <ScrollView testID="avisos-envio-rechazado" style={styles.avisosRechazo}>
          {rechazosSync.map(({ servicioId, motivos, cierreRechazado }) => {
            const visita = visitasHoyPorServicio.get(servicioId);
            const sede = sedesActivas.find((s) => s.servicios.some((servicio) => servicio.servicioId === servicioId));
            const nombre = visita?.sedeNombre ?? sede?.nombre ?? `Servicio ${servicioId}`;
            return (
              <View key={servicioId} testID={`rechazo-sync-${servicioId}`} style={styles.avisoRechazo}>
                <Text accessibilityRole="header" style={styles.estadoSyncTexto}>Envío rechazado · {nombre}</Text>
                <Text accessibilityLiveRegion="polite" style={styles.motivoRechazo}>{motivos.join('\n')}</Text>
                <View style={styles.accionesRechazo}>
                  <TouchableOpacity
                    testID={`reintentar-sync-${servicioId}`} accessibilityRole="button"
                    accessibilityLabel={`Reintentar envío de ${nombre}`} disabled={sincronizando || !token}
                    onPress={() => void handleReintentarRechazo(servicioId)} style={styles.botonRechazo}
                  >
                    <Text style={styles.textoBotonVerReporte}>Reintentar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`descartar-sync-${servicioId}`} accessibilityRole="button"
                    accessibilityLabel={`Descartar envío rechazado de ${nombre}`} disabled={sincronizando}
                    onPress={() => handleDescartarRechazo(servicioId, cierreRechazado)} style={styles.botonRechazo}
                  >
                    <Text style={styles.textoBotonPedirCorreccion}>Descartar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Placa compacta de servicio(s) en curso */}
      {borrador ? (
        <View style={styles.placaInspeccionActiva}>
          <View style={styles.placaFilaSuperior}>
            <TouchableOpacity
              style={styles.placaInspeccionInfo}
              onPress={() => setModoFormularioCampo(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Continuar el servicio en curso"
            >
              <View style={styles.indicadorEnServicio}>
                <View style={styles.puntoVerdeActivo} />
                <Text style={styles.indicadorTexto} numberOfLines={1}>
                  {borradoresActivos.length > 1
                    ? `${formatearConteo(borradoresActivos.length)} servicios en curso`
                    : 'En curso'}
                </Text>
              </View>
              <Text style={styles.placaClienteTexto} numberOfLines={1}>
                {borrador.clienteRazonSocial || 'Atención en sede'}
                {borrador.sedeNombre ? ` · ${borrador.sedeNombre}` : ''}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={styles.placaBotones}>
            <TouchableOpacity
              testID="boton-abrir-formulario-campo"
              onPress={() => setModoFormularioCampo(true)}
              style={styles.botonAbrirActaDrt}
              accessibilityRole="button"
              accessibilityLabel="Continuar servicio en curso"
            >
              <Text style={styles.textoBotonAbrirActaDrt} numberOfLines={1}>Continuar servicio</Text>
            </TouchableOpacity>
            {borradoresActivos.length > 1 ? (
              <TouchableOpacity
                testID="boton-ver-borradores"
                onPress={() => setModalBorradoresVisible(true)}
                style={styles.botonVerBorradores}
                accessibilityRole="button"
                accessibilityLabel={`Ver los ${borradoresActivos.length} servicios en curso`}
              >
                <Text style={styles.textoBotonVerBorradores} numberOfLines={1}>
                  Ver todos ({formatearConteo(borradoresActivos.length)})
                </Text>
              </TouchableOpacity>
            ) : null}
            {borrador.datosDrt && (!borrador.datosCampo || borrador.bloqueada) ? (
              <TouchableOpacity
                testID="boton-abrir-acta-drt"
                onPress={() => {
                  setOrigenDrt('AGENDA');
                  setModoFormularioDrt(true);
                }}
                style={[styles.botonAbrirActaDrt, { backgroundColor: TOKENS.info }]}
                accessibilityRole="button"
                accessibilityLabel={
                  borrador.bloqueada
                    ? 'Ver acta de servicio DRT en solo lectura'
                    : 'Abrir acta de servicio DRT guardada'
                }
              >
                <Text style={styles.textoBotonAbrirActaDrt} numberOfLines={1}>
                  {borrador.bloqueada ? 'Ver acta DRT' : 'Acta DRT'}
                </Text>
              </TouchableOpacity>
            ) : null}
            {borradoresActivos.length <= 1 ? (
              <TouchableOpacity
                testID="boton-descartar-borrador"
                onPress={() => handleDescartarBorrador()}
                style={styles.botonConcluir}
                accessibilityRole="button"
                accessibilityLabel="Descartar borrador del servicio activo"
              >
                <Text style={styles.textoBotonConcluir} numberOfLines={1}>Descartar borrador</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {error ? (
        <AlertBanner
          tipo="error"
          mensaje={error}
          style={styles.alertaMensaje}
        />
      ) : null}

      {vistaActiva === 'SEDES_ACTIVAS' && !sesionVencida && !errorSedes && sedesDesactualizadas ? (
        <AlertBanner
          tipo="advertencia"
          mensaje={
            motivoSedesDesactualizadas === 'SERVIDOR'
              ? 'No se pudo actualizar con el servidor: se muestran las últimas sedes guardadas.'
              : 'Sin conexión: se muestran las últimas sedes guardadas.'
          }
          style={styles.alertaMensaje}
        />
      ) : null}

      {vistaActiva === 'SEDES_ACTIVAS' && errorSedes ? (
        <AlertBanner tipo="error" mensaje={errorSedes} style={styles.alertaMensaje} />
      ) : null}

      {sesionVencida ? (
        <View testID="aviso-sesion-vencida">
          <AlertBanner tipo="error" mensaje={MENSAJE_SESION_VENCIDA} style={styles.alertaMensaje} />
        </View>
      ) : null}

      {vistaActiva === 'AGENDA' && !sesionVencida && !error && agendaDesactualizada ? (
        <AlertBanner
          tipo="advertencia"
          mensaje={
            motivoAgendaDesactualizada === 'SERVIDOR'
              ? 'No se pudo actualizar con el servidor: se muestra la última agenda guardada.'
              : 'Sin conexión: se muestra la última agenda guardada.'
          }
          style={styles.alertaMensaje}
        />
      ) : null}

      {errorPersistencia ? (
        <AlertBanner
          tipo="error"
          mensaje={errorPersistencia}
          onCerrar={limpiarErrorPersistencia}
          style={styles.alertaMensaje}
        />
      ) : null}

      {vistaActiva === 'CERRADOS' && cerradosDescargadoEn ? (
        <View style={styles.alertaMensaje}>
          <AlertBanner
            tipo="advertencia"
            mensaje={`Mostrando lo último descargado (${horaCorta(cerradosDescargadoEn)}). ${
              cerradosSesionVencida ? MENSAJE_SESION_VENCIDA : 'Sin señal para actualizar.'
            }`}
          />
          <Button
            testID="boton-reintentar-cerrados"
            titulo="Reintentar"
            onPress={cargarServiciosCerrados}
            variante="secundario"
          />
        </View>
      ) : null}

      {vistaActiva === 'CERRADOS' && errorCerrados ? (
        <View style={styles.alertaMensaje}>
          <AlertBanner
            tipo="error"
            mensaje={errorCerrados}
            onCerrar={() => setErrorCerrados(null)}
          />
          <Button
            testID="boton-reintentar-cerrados"
            titulo="Reintentar"
            onPress={cargarServiciosCerrados}
            variante="secundario"
          />
        </View>
      ) : null}

      {/* Pestañas de la agenda */}
      <View style={styles.tabsContainer} accessibilityRole="tablist">
        {PESTANAS.map((pestana) => {
          const seleccionada = vistaActiva === pestana.vista;
          // El número dice qué cuenta: los observados (por corregir), no el total de tarjetas de la lista.
          const observados =
            pestana.vista === 'CERRADOS' && observadosCount > 0
              ? `${formatearConteo(observadosCount)} ${observadosCount === 1 ? 'observado' : 'observados'}`
              : null;
          return (
            <TouchableOpacity
              key={pestana.vista}
              testID={pestana.testID}
              style={[styles.tab, seleccionada && styles.tabActivo]}
              onPress={() => setVistaActiva(pestana.vista)}
              accessibilityRole="tab"
              accessibilityState={{ selected: seleccionada }}
              accessibilityLabel={observados ? `${pestana.titulo}, ${observados} por corregir` : undefined}
            >
              <Text style={[styles.tabTexto, seleccionada && styles.tabTextoActivo]} numberOfLines={1}>
                {pestana.titulo}
              </Text>
              {observados ? (
                <Text style={[styles.tabSubtexto, seleccionada && styles.tabTextoActivo]} numberOfLines={1}>
                  {observados}
                </Text>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Buscador y filtros de Sedes Activas */}
      {vistaActiva === 'SEDES_ACTIVAS' ? (
        <View style={styles.buscadorContenedor}>
          <View style={styles.buscadorFila}>
            <TextInput
              testID="input-buscar-sede"
              style={styles.inputBuscador}
              placeholder="Buscar cliente, sede, distrito o servicio"
              accessibilityLabel="Buscar sede"
              placeholderTextColor={TOKENS.placeholder}
              value={busquedaSede}
              onChangeText={setBusquedaSede}
            />
            {busquedaSede.length > 0 ? (
              <TouchableOpacity
                testID="boton-limpiar-busqueda-sede"
                style={styles.botonLimpiarBusqueda}
                onPress={() => setBusquedaSede('')}
                accessibilityRole="button"
                accessibilityLabel="Limpiar búsqueda"
              >
                <Icono nombre="cerrar" color={TOKENS.inkSoft} />
              </TouchableOpacity>
            ) : null}
          </View>

          {tiposServicioSedes.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.chipsServiciosFila}
            >
              <Chip
                testID="chip-filtro-servicio-TODOS"
                etiqueta="Todos"
                seleccionado={filtroTipoServicioSede === null}
                onPress={() => setFiltroTipoServicioSede(null)}
              />
              {tiposServicioSedes.map((tipo) => {
                const activo = filtroTipoServicioSede === tipo;
                return (
                  <Chip
                    key={tipo}
                    testID={`chip-filtro-servicio-${tipo}`}
                    etiqueta={tipo}
                    seleccionado={activo}
                    onPress={() => setFiltroTipoServicioSede(activo ? null : tipo)}
                  />
                );
              })}
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {/* Buscador y filtros de Cerrados */}
      {vistaActiva === 'CERRADOS' && serviciosCerrados.length > 0 ? (
        <View style={styles.buscadorContenedor}>
          <View style={styles.buscadorFila}>
            <TextInput
              testID="input-buscar-cerrados"
              style={styles.inputBuscador}
              placeholder="Buscar cliente, sede, código o fecha"
              accessibilityLabel="Buscar servicio cerrado"
              placeholderTextColor={TOKENS.placeholder}
              value={busquedaCerrados}
              onChangeText={setBusquedaCerrados}
            />
            {busquedaCerrados.length > 0 ? (
              <TouchableOpacity
                testID="boton-limpiar-busqueda-cerrados"
                style={styles.botonLimpiarBusqueda}
                onPress={() => setBusquedaCerrados('')}
                accessibilityRole="button"
                accessibilityLabel="Limpiar búsqueda de cerrados"
              >
                <Icono nombre="cerrar" color={TOKENS.inkSoft} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipsServiciosFila}
          >
            {([
              { valor: 'TODOS', etiqueta: `Todos (${serviciosCerrados.length})` },
              { valor: 'OBSERVADO', etiqueta: `Observados (${observadosCount})` },
              { valor: 'ENVIADO_A_REVISION', etiqueta: `En revisión (${enRevisionCount})` },
              { valor: 'APROBADO', etiqueta: `Aprobados (${aprobadosCount})` },
            ] as const).map((opcion) => (
              <Chip
                key={opcion.valor}
                testID={`chip-filtro-cerrados-${opcion.valor}`}
                etiqueta={opcion.etiqueta}
                seleccionado={filtroEstadoCerrados === opcion.valor}
                onPress={() => setFiltroEstadoCerrados(opcion.valor)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Lista de Fichas de Campo */}
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.cuerpo}>
        {cargando || (vistaActiva === 'CERRADOS' && cargandoCerrados) ? (
          <View style={styles.cargandoContenedor}>
            <ActivityIndicator size="large" color={TOKENS.marca} />
            <Text style={styles.cargandoTexto}>
              {vistaActiva === 'CERRADOS'
                ? 'Cargando servicios cerrados…'
                : 'Cargando agenda…'}
            </Text>
          </View>
        ) : vistaActiva === 'CERRADOS' ? (
          <FlatList
            data={cerradosVisibles}
            keyExtractor={(item) => item.id}
            renderItem={renderItemServicioCerrado}
            keyboardShouldPersistTaps="handled"
            refreshing={cargandoCerrados}
            onRefresh={cargarServiciosCerrados}
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>
                  {hayFiltroCerradosActivo ? 'Sin resultados' : 'Sin servicios cerrados'}
                </Text>
                <Text style={styles.vacioSubtitulo}>
                  {hayFiltroCerradosActivo
                    ? 'Ningún servicio cerrado coincide con el filtro o la búsqueda actual.'
                    : 'Todavía no tiene servicios cerrados.'}
                </Text>
              </View>
            }
          />
        ) : vistaActiva === 'SEDES_ACTIVAS' ? (
          <FlatList
            data={gruposSedes}
            keyExtractor={(item) => item.clienteId}
            renderItem={renderGrupoSedeCliente}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>Sin sedes encontradas</Text>
                <Text style={styles.vacioSubtitulo}>
                  Revise lo que escribió en la búsqueda, los filtros o la señal, e intente de nuevo.
                </Text>
              </View>
            }
          />
        ) : (
          <FlatList
            data={elementosAgendaHoy}
            keyExtractor={(item) => item.id}
            renderItem={renderElementoAgenda}
            refreshing={cargando}
            onRefresh={recargarAgendaYSedes}
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>Sin visitas para hoy</Text>
                <Text style={styles.vacioSubtitulo}>
                  No tiene visitas programadas ni disponibles para hoy.
                </Text>
                <Button
                  testID="boton-vacio-ver-sedes"
                  titulo="Ver sedes"
                  onPress={() => setVistaActiva('SEDES_ACTIVAS')}
                  variante="secundario"
                  style={styles.botonVacio}
                />
              </View>
            }
          />
        )}
      </SafeAreaView>

      {/* Modal de múltiples borradores en curso */}
      <Modal
        visible={modalBorradoresVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalBorradoresVisible(false)}
      >
        <View style={styles.modalBorradoresFondo}>
          <View style={styles.modalBorradoresHoja} testID="modal-borradores">
            <View style={styles.modalBorradoresCabecera}>
              <Text style={styles.modalBorradoresTitulo} numberOfLines={1}>
                Servicios en curso ({formatearConteo(borradoresActivos.length)})
              </Text>
              <TouchableOpacity
                testID="boton-cerrar-modal-borradores"
                style={styles.modalBorradoresCerrar}
                onPress={() => setModalBorradoresVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar lista de servicios en curso"
              >
                <Text style={styles.modalBorradoresCerrarTexto}>Cerrar</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBorradoresLista}>
              {borradoresActivos.map((item) => (
                <View key={item.servicioId} style={styles.modalBorradorItem}>
                  <Text style={styles.placaClienteTexto} numberOfLines={1}>
                    {item.clienteRazonSocial || 'Atención en sede'}
                    {item.sedeNombre ? ` · ${item.sedeNombre}` : ''}
                  </Text>
                  <Text style={styles.placaDetalleTexto} numberOfLines={1}>
                    {item.servicioTipo || 'Inspección de saneamiento'}
                    {item.actualizadoEn ? ` · ${horaCorta(item.actualizadoEn)}` : ''}
                  </Text>
                  <View style={styles.modalBorradorAcciones}>
                    <TouchableOpacity
                      testID={`modal-continuar-${item.servicioId}`}
                      style={styles.botonAbrirActaDrt}
                      onPress={() => handleContinuarBorrador(item.servicioId)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.textoBotonAbrirActaDrt} numberOfLines={1}>Continuar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      testID={`modal-descartar-${item.servicioId}`}
                      style={styles.botonConcluir}
                      onPress={() => handleDescartarBorrador(item.servicioId)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.textoBotonConcluir} numberOfLines={1}>Descartar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal de Detalle de Servicio Cerrado y Solicitud de Corrección (GAF-104) */}
      <DetalleServicioCerradoModal
        visible={modalDetalleVisible}
        servicio={servicioDetalle}
        token={token || undefined}
        abrirConCorreccion={abrirModalConCorreccion}
        onCerrar={() => {
          setModalDetalleVisible(false);
          setAbrirModalConCorreccion(false);
        }}
        onCorreccionEnviada={() => {
          cargarServiciosCerrados();
        }}
      />
      <PerfilTecnicoModal
        visible={modalPerfilVisible}
        tecnicoId={tecnicoId}
        nombreCompleto={nombreUsuario}
        usuarioNombre={usuario?.usuario}
        dni={usuario?.dni}
        cargo={usuario?.cargo}
        onCerrar={() => setModalPerfilVisible(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.marca,
  },
  header: {
    backgroundColor: TOKENS.marca,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.marcaBorde,
  },
  headerInfo: {
    flex: 1,
    marginRight: 8,
  },
  appTitulo: {
    color: TOKENS.marcaInkSoft,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  usuarioNombre: {
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.destacado,
    ...fuente('900'),
    marginTop: 2,
  },
  fechaTexto: {
    color: TOKENS.marcaInkSoft,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    marginTop: 1,
  },
  accionesCabecera: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  botonCabecera: {
    backgroundColor: TOKENS.marcaBorde,
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.marcaInkSoft,
  },
  textoBotonCabecera: {
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
  },
  placaInspeccionActiva: {
    backgroundColor: TOKENS.panelRaised,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.ruleStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  placaFilaSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  placaInspeccionInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  placaBotones: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  botonVerBorradores: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1.5,
    borderColor: TOKENS.marca,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
  },
  textoBotonVerBorradores: {
    color: TOKENS.marca,
    fontSize: 13,
    ...fuente('800'),
  },
  modalBorradoresFondo: {
    flex: 1,
    backgroundColor: 'rgba(15, 17, 16, 0.5)',
    justifyContent: 'flex-end',
  },
  modalBorradoresHoja: {
    backgroundColor: TOKENS.panel,
    borderTopLeftRadius: TOKENS.radius,
    borderTopRightRadius: TOKENS.radius,
    maxHeight: '75%',
    paddingBottom: 16,
  },
  modalBorradoresCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.rule,
  },
  modalBorradoresTitulo: {
    flexShrink: 1,
    fontSize: TOKENS.fs.destacado,
    ...fuente('900'),
    color: TOKENS.ink,
  },
  modalBorradoresCerrar: {
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  modalBorradoresCerrarTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  modalBorradoresLista: {
    paddingHorizontal: 16,
  },
  modalBorradorItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.rule,
    gap: 6,
  },
  modalBorradorAcciones: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  indicadorEnServicio: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  puntoVerdeActivo: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TOKENS.verde,
    marginRight: 6,
  },
  indicadorTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.verde,
  },
  placaClienteTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  placaDetalleTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginTop: 1,
  },
  botonAbrirActaDrt: {
    backgroundColor: TOKENS.marca,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
  },
  textoBotonAbrirActaDrt: {
    color: TOKENS.sobreColor,
    fontSize: 13,
    ...fuente('800'),
  },
  botonConcluir: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
  },
  textoBotonConcluir: {
    color: TOKENS.ink,
    fontSize: 13,
    ...fuente('800'),
  },
  alertaMensaje: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 0,
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: TOKENS.panel,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.ruleStrong,
  },
  tab: {
    flex: 1,
    minHeight: TOKENS.toque,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabActivo: {
    borderBottomColor: TOKENS.marca,
    backgroundColor: TOKENS.panelRaised,
  },
  tabTexto: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 14,
    ...fuente('700'),
    color: TOKENS.inkFaint,
  },
  tabSubtexto: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: TOKENS.fs.nota,
    ...fuente('600'),
    color: TOKENS.inkFaint,
  },
  tabTextoActivo: {
    color: TOKENS.marca,
    ...fuente('900'),
  },
  buscadorContenedor: {
    backgroundColor: TOKENS.panel,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.rule,
    gap: 8,
  },
  buscadorFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBuscador: {
    flex: 1,
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    fontSize: 16,
    ...fuente('400'),
    color: TOKENS.ink,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
  },
  botonLimpiarBusqueda: {
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsServiciosFila: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  cabeceraSeccionAgenda: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
    marginTop: 4,
    marginBottom: 6,
  },
  tituloSeccionAgenda: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('900'),
    color: TOKENS.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  conteoSeccionAgenda: {
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
    color: TOKENS.marca,
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  grupoClienteContenedor: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    overflow: 'hidden',
  },
  grupoClienteCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: TOKENS.toque,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: TOKENS.panelRaised,
  },
  grupoClienteInfo: {
    flex: 1,
    paddingRight: 8,
  },
  grupoClienteNombre: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  grupoClienteConteo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkFaint,
    marginTop: 1,
  },
  grupoClienteLista: {
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  fichaSede: {
    paddingTop: 10,
    paddingBottom: 6,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
  },
  itemServicioSede: {
    marginVertical: 2,
  },
  avisoVisitaHoy: {
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
    color: TOKENS.marca,
    marginBottom: 4,
  },
  cuerpo: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  cargandoContenedor: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cargandoTexto: {
    marginTop: 10,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    ...fuente('600'),
  },
  // En tableta las tarjetas no se estiran a todo el ancho.
  listaContenido: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    padding: 14,
  },
  fichaOrden: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    shadowColor: TOKENS.ink,
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 2,
  },
  fichaCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    flexWrap: 'wrap',
    gap: 8,
  },
  fichaOrdenInfo: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  numeroOrdenTexto: {
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
    color: TOKENS.ink,
    backgroundColor: TOKENS.panelRaised,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  horaTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  badgeTitular: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeTitular: {
    color: TOKENS.verde,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  badgeAbierta: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: TOKENS.amarilloInk,
    borderColor: TOKENS.amarillo,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeAbierta: {
    color: TOKENS.amarillo,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  badgeColega: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: TOKENS.panelRaised,
    borderColor: TOKENS.ruleStrong,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeColega: {
    color: TOKENS.inkFaint,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  clienteNombre: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
    marginBottom: 2,
  },
  sedeNombre: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginBottom: 2,
  },
  direccionTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    marginBottom: 6,
  },
  estadoSyncTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.naranja,
    marginTop: 4,
  },
  estadoSyncOk: {
    color: TOKENS.verde,
  },
  estadoSyncError: {
    color: TOKENS.rojo,
  },
  avisosRechazo: {
    flexGrow: 0,
    maxHeight: 208,
  },
  avisoRechazo: {
    backgroundColor: TOKENS.panel,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.rule,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
  },
  motivoRechazo: {
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
    marginTop: TOKENS.esp.sm,
  },
  accionesRechazo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: TOKENS.esp.lg,
  },
  botonRechazo: {
    justifyContent: 'center',
    minHeight: TOKENS.toque,
  },
  servicioTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  observacionesTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  accionesVisita: {
    marginTop: 6,
  },
  botonAtender: {
    marginVertical: 2,
  },
  badgeEnCurso: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
  },
  textoEnCursoFlexible: {
    flexShrink: 1,
  },
  badgeEnEspera: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.rule,
    borderWidth: 1,
    minHeight: TOKENS.toque,
    borderRadius: TOKENS.radiusSm,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  textoEnEspera: {
    flexShrink: 1,
    color: TOKENS.inkSoft,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('600'),
  },
  textoEnCurso: {
    color: TOKENS.verde,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
  },
  vacioContenedor: {
    padding: 30,
    alignItems: 'center',
  },
  vacioTitulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.inkSoft,
    marginBottom: 4,
  },
  vacioSubtitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 12,
  },
  botonVacio: {
    alignSelf: 'stretch',
  },

  // Estilos GAF-104: Tarjetas de servicios cerrados
  tarjetaCerrado: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    shadowColor: TOKENS.ink,
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 2,
  },
  cabeceraCerrado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  codigoCerrado: {
    flex: 1,
    flexShrink: 1,
    marginRight: 8,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  badgeCerradoSoloLectura: {
    flexShrink: 0,
    backgroundColor: TOKENS.inkSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: TOKENS.radius,
  },
  textoBadgeCerrado: {
    color: TOKENS.panelRaised,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  clienteCerrado: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
    marginBottom: 2,
  },
  sedeCerrado: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginBottom: 4,
  },
  servicioCerrado: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.marca,
    ...fuente('700'),
    marginBottom: 4,
  },
  horarioCerrado: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    marginBottom: 10,
  },
  avisoCierre: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.amarillo,
    marginBottom: 10,
  },
  cajaObservacion: {
    borderWidth: 1,
    borderColor: TOKENS.amarillo,
    backgroundColor: TOKENS.amarilloInk,
    borderRadius: TOKENS.radiusSm,
    padding: TOKENS.esp.sm,
    marginBottom: 10,
  },
  tituloObservacion: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '800',
    color: TOKENS.amarillo,
    marginBottom: 2,
  },
  textoObservacion: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  detalleObservacion: {
    fontSize: TOKENS.fs.nota,
    color: TOKENS.inkFaint,
    marginTop: 4,
  },
  accionesCerrado: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  botonVerReporte: {
    flex: 1,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    borderRadius: TOKENS.radiusMd,
    alignItems: 'center',
  },
  textoBotonVerReporte: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  botonPedirCorreccion: {
    flex: 1,
    backgroundColor: TOKENS.info,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    borderRadius: TOKENS.radiusMd,
    alignItems: 'center',
  },
  textoBotonPedirCorreccion: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.sobreColor,
  },
});
