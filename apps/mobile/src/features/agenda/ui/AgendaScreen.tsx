import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { ResumenServicioTecnico } from '@gafer/contracts';
import { useAuthStore } from '../../auth/model/use-auth-store';
import {
  useAgendaStore,
  filtrarAgendaPorTecnico,
  filtrarSedesActivas,
  ItemAgenda,
  SedeActiva,
  ModoFiltroAgenda,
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
import type { ServicioAtencion } from '@gafer/contracts';
import { MobileApiClient, MENSAJE_SESION_VENCIDA } from '../../../shared/api/api-client';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import { AgendaCacheRepository } from '../model/agenda-cache.repository';
import { SedesCacheRepository } from '../model/sedes-cache.repository';
import { Button, AlertBanner } from '../../../shared/ui';
import { TOKENS } from '../../../shared/theme/tokens';

type VistaAgenda = 'MIS_VISITAS' | 'DISPONIBLES' | 'SEDES_ACTIVAS' | 'CERRADOS';

export const AgendaScreen: React.FC = () => {
  const { usuario, token, cerrarSesion } = useAuthStore();
  const {
    items,
    sedesActivas,
    sedesDesactualizadas,
    errorSedes,
    cargarSedes,
    serviciosCerrados: serviciosCerradosLocal,
    refrescarServiciosCerrados,
    sedeSeleccionada,
    visitaSeleccionada,
    cargando,
    error,
    agendaDesactualizada,
    cargarAgenda,
    iniciarAtencionVisita,
    iniciarAtencionEnSede,
    reabrirServicioObservado,
    reiniciarEstado: reiniciarAgenda,
  } = useAgendaStore();

  const borrador = useBorradorStore((state) => state.borrador);
  const sincronizando = useSincronizacionStore((state) => state.sincronizando);
  const resultadosSync = useSincronizacionStore((state) => state.resultados);
  const descartarBorrador = useBorradorStore((state) => state.descartarBorrador);
  const descargarBorrador = useBorradorStore((state) => state.descargarDeMemoria);
  const errorPersistencia = useBorradorStore((state) => state.errorPersistencia);
  const limpiarErrorPersistencia = useBorradorStore((state) => state.limpiarErrorPersistencia);

  const [vistaActiva, setVistaActiva] = useState<VistaAgenda>('MIS_VISITAS');
  const [busquedaSede, setBusquedaSede] = useState('');
  const [modoFormularioDrt, setModoFormularioDrt] = useState(false);
  const [modoFormularioCampo, setModoFormularioCampo] = useState(false);
  const iniciandoAtencionRef = useRef(false);

  // GAF-104: Estado de servicios cerrados en solo lectura
  const [serviciosCerrados, setServiciosCerrados] = useState<ResumenServicioTecnico[]>([]);
  const [cargandoCerrados, setCargandoCerrados] = useState(false);
  const [errorCerrados, setErrorCerrados] = useState<string | null>(null);
  // Avisos del cierre hecho desde este teléfono (por ejemplo, insumos que el servidor no conocía), por servicio.
  const [avisosCierre, setAvisosCierre] = useState<Record<string, string>>({});
  const [servicioDetalle, setServicioDetalle] = useState<ResumenServicioTecnico | null>(null);
  const [modalDetalleVisible, setModalDetalleVisible] = useState(false);
  const [abrirModalConCorreccion, setAbrirModalConCorreccion] = useState(false);

  const tecnicoId = usuario?.id || 'tecnico-defecto-id';
  // El token de 8 horas venció: los datos siguen en el teléfono y se envían al volver a iniciar sesión.
  const sesionVencida = Object.values(resultadosSync).some((r) => r.estado === 'SESION_VENCIDA');

  useEffect(() => {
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

  // GAF-115: saber qué servicios ya se cerraron en este celular (en cola o ya enviados).
  useEffect(() => {
    refrescarServiciosCerrados();
  }, [items, sedesActivas, resultadosSync, refrescarServiciosCerrados]);

  // GAF-104: Cargar servicios cerrados reales desde la API
  const cargarServiciosCerrados = useCallback(async () => {
    setCargandoCerrados(true);
    setErrorCerrados(null);
    try {
      const client = new MobileApiClient();
      const res = await client.obtenerMisServicios(token || undefined);
      setServiciosCerrados(res);
      setAvisosCierre(await new EnviosServicioRepository().listarAvisosCierre().catch(() => ({})));
    } catch (err: unknown) {
      setServiciosCerrados([]);
      const mensaje =
        err instanceof Error && err.message
          ? err.message
          : 'No se pudieron cargar los servicios cerrados. Verifique su conexión.';
      setErrorCerrados(mensaje);
    } finally {
      setCargandoCerrados(false);
    }
  }, [token]);

  useEffect(() => {
    if (vistaActiva === 'CERRADOS') {
      cargarServiciosCerrados();
    }
  }, [vistaActiva, cargarServiciosCerrados]);

  // Guarda de cierre de sesión para prevención de pérdida de datos offline
  const handleCerrarSesion = () => {
    const tieneBorrador = Boolean(borrador);
    const mensajeAdvertencia = tieneBorrador
      ? 'Tiene una inspección activa en borrador sin sincronizar. Además, si se encuentra sin conexión no podrá volver a ingresar hasta tener red. ¿Seguro que desea salir?'
      : 'Si se encuentra en campo sin conexión a internet, no podrá volver a iniciar sesión hasta contar con red Wi-Fi o datos móviles. ¿Desea cerrar sesión?';

    Alert.alert('Cerrar Sesión de Campo', mensajeAdvertencia, [
      { text: 'Permanecer en App', style: 'cancel' },
      {
        text: 'Cerrar Sesión',
        style: 'destructive',
        onPress: async () => {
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
      const iniciado = await iniciarAtencionEnSede(sede, servicio);
      if (iniciado) {
        setModoFormularioCampo(true);
      }
    } finally {
      iniciandoAtencionRef.current = false;
    }
  };

  // Descartar borra SOLO el borrador de este teléfono. Lo que ya está en la cola de envío nunca se toca.
  const handleDescartarBorrador = async () => {
    if (!borrador) return;
    const tieneDatos = borrador.datosCampo !== undefined || borrador.datosDrt !== undefined;
    let parteFinalizada = false;
    try {
      parteFinalizada = (await new EnviosServicioRepository().obtener(borrador.servicioId))?.cierre === 'ESPERANDO_SECCIONES';
    } catch {
      // Sin acceso al almacenamiento: se avisa igual que se borrará lo no enviado.
    }

    const mensaje = [
      'Se borrarán de este teléfono los datos de este servicio que aún no se enviaron. Esta acción no se puede deshacer.',
      parteFinalizada ? 'Lo que ya finalizó se enviará igual y el servicio se cerrará con eso.' : '',
      tieneDatos ? 'Si desea conservarlos, elija "Finalizar y enviar".' : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    Alert.alert('Descartar borrador', mensaje, [
      { text: 'Cancelar', style: 'cancel' },
      ...(tieneDatos
        ? [
            {
              text: 'Finalizar y enviar',
              onPress: () => {
                // Se abre la sección con datos para revisarla y finalizarla desde su propio botón.
                if (borrador.datosCampo === undefined && borrador.datosDrt !== undefined) setModoFormularioDrt(true);
                else setModoFormularioCampo(true);
              },
            },
          ]
        : []),
      {
        text: 'Descartar',
        style: 'destructive' as const,
        onPress: async () => {
          await descartarBorrador();
          refrescarServiciosCerrados();
        },
      },
    ]);
  };

  // GAF-48: un servicio devuelto por el Supervisor se reabre como borrador para corregir y reenviar.
  const handleCorregirObservado = async (servicio: ResumenServicioTecnico) => {
    if (iniciandoAtencionRef.current) return;
    iniciandoAtencionRef.current = true;
    try {
      if (await reabrirServicioObservado(servicio)) setModoFormularioCampo(true);
    } finally {
      iniciandoAtencionRef.current = false;
    }
  };

  // Filtrado de visitas según la pestaña activa (Decisión C12)
  const modoFiltro: ModoFiltroAgenda =
    vistaActiva === 'DISPONIBLES' ? 'DISPONIBLES' : 'MIS_VISITAS';
  const visitasMostradas = filtrarAgendaPorTecnico(items, tecnicoId, modoFiltro);

  // Filtrado de sedes activas para contingencia (§8.2)
  const sedesMostradas = filtrarSedesActivas(sedesActivas, busquedaSede);

  const renderItemVisita = ({ item }: { item: ItemAgenda }) => {
    const esTitular = item.tecnicoTitularId === tecnicoId;
    const esAbierta = item.tecnicoTitularId === null;
    const estaCerrado = serviciosCerradosLocal.includes(item.servicioId);
    const estaEnCurso = !estaCerrado && borrador?.servicioId === item.servicioId;

    return (
      <View style={styles.fichaOrden}>
        <View style={styles.fichaCabecera}>
          <View style={styles.fichaOrdenInfo}>
            <Text style={styles.numeroOrdenTexto}>
              {item.numeroOrden || `ORD-${item.id.slice(0, 8)}`}
            </Text>
            <Text style={styles.horaTexto}>{item.hora} hrs</Text>
          </View>

          {esTitular ? (
            <View style={styles.badgeTitular}>
              <Text style={styles.textoBadgeTitular}>ASIGNADA (TITULAR)</Text>
            </View>
          ) : esAbierta ? (
            <View style={styles.badgeAbierta}>
              <Text style={styles.textoBadgeAbierta}>ABIERTA (SIN TITULAR)</Text>
            </View>
          ) : (
            <View style={styles.badgeColega}>
              <Text style={styles.textoBadgeColega}>OTRO TÉCNICO</Text>
            </View>
          )}
        </View>

        <Text style={styles.clienteNombre}>{item.clienteRazonSocial}</Text>
        <Text style={styles.sedeNombre}>{item.sedeNombre}</Text>
        <Text style={styles.direccionTexto}>{item.sedeDireccion}</Text>
        <Text style={styles.servicioTexto}>{item.servicioTipo}</Text>
        {(() => {
          const sync = describirSincronizacion(resultadosSync[item.servicioId]);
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

        <View style={styles.accionesVisita}>
          {estaCerrado ? (
            <View testID={`servicio-cerrado-${item.id}`} style={styles.badgeEnCurso}>
              <Text style={styles.textoEnCurso}>✔ SERVICIO CERRADO</Text>
            </View>
          ) : estaEnCurso ? (
            <View style={styles.badgeEnCurso}>
              <Text style={styles.textoEnCurso}>● EN ATENCIÓN ACTIVA</Text>
            </View>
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

  const renderItemSede = ({ item }: { item: SedeActiva }) => {
    return (
      <View style={styles.fichaOrden}>
        <View style={styles.fichaCabecera}>
          <Text style={styles.sedeTitulo}>{item.nombre}</Text>
          <View style={styles.badgeActivo}>
            <Text style={styles.textoBadgeActivo}>SEDE ACTIVA</Text>
          </View>
        </View>

        <Text style={styles.clienteNombre}>{item.clienteRazonSocial}</Text>
        <Text style={styles.direccionTexto}>
          {item.direccionSede} · {item.distrito}
        </Text>

        <View style={styles.accionesVisita}>
          {item.servicios.map((servicio) => {
            if (serviciosCerradosLocal.includes(servicio.servicioId)) {
              return (
                <View key={servicio.servicioId} testID={`servicio-cerrado-${servicio.servicioId}`} style={styles.badgeEnCurso}>
                  <Text style={styles.textoEnCurso}>✔ CERRADO: {etiquetaTipoServicio(servicio.tipoServicio)}</Text>
                </View>
              );
            }
            const enAtencion = borrador?.servicioId === servicio.servicioId;
            return enAtencion ? (
              <View key={servicio.servicioId} style={styles.badgeEnCurso}>
                <Text style={styles.textoEnCurso}>● EN ATENCIÓN: {etiquetaTipoServicio(servicio.tipoServicio)}</Text>
              </View>
            ) : (
              <Button
                key={servicio.servicioId}
                testID={`boton-sede-${item.id}-${servicio.servicioId}`}
                titulo={`Atender: ${etiquetaTipoServicio(servicio.tipoServicio)}`}
                onPress={() => handleIniciarSede(item, servicio)}
                variante="secundario"
                style={styles.botonAtender}
              />
            );
          })}
        </View>
      </View>
    );
  };

  // GAF-104: Renderizado de tarjetas de servicios cerrados en solo lectura
  const renderItemServicioCerrado = ({ item }: { item: ResumenServicioTecnico }) => {
    const etiquetaEstado = etiquetaEstadoInspeccion(item.estado);
    return (
      <View style={styles.tarjetaCerrado} testID={`tarjeta-cerrado-${item.id}`}>
        <View style={styles.cabeceraCerrado}>
          <Text style={styles.codigoCerrado}>{item.codigoInspeccion}</Text>
          <View style={styles.badgeCerradoSoloLectura}>
            <Text style={styles.textoBadgeCerrado}>🔒 {etiquetaEstado}</Text>
          </View>
        </View>

        <Text style={styles.clienteCerrado}>
          {item.clienteRazonSocial || 'Cliente no especificado'}
        </Text>
        <Text style={styles.sedeCerrado}>
          Sede: {item.sedeNombre || 'No especificada'}
        </Text>
        <Text style={styles.servicioCerrado}>
          Servicio: {etiquetaTipoServicio(item.servicioTipo)}
        </Text>
        <Text style={styles.horarioCerrado}>
          📅 {item.fechaEjecucion} · {formatearHorarioServicio(item.horaInicio, item.horaFin)}
        </Text>

        {avisosCierre[item.servicioId] && item.estado !== 'OBSERVADO' ? (
          <Text testID={`aviso-cierre-${item.id}`} style={styles.avisoCierre}>
            ⚠ {avisosCierre[item.servicioId]}
          </Text>
        ) : null}

        {item.estado === 'OBSERVADO' && item.observacion ? (
          <View testID={`motivo-observacion-${item.id}`} style={styles.cajaObservacion}>
            <Text style={styles.tituloObservacion}>Devuelto para corregir</Text>
            <Text style={styles.textoObservacion}>{item.observacion.motivo}</Text>
            <Text style={styles.detalleObservacion}>
              {item.observacion.autor.usuario} · {item.observacion.fecha.slice(0, 10)} · Informe{' '}
              {item.observacion.documentoCodigo}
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
          >
            <Text style={styles.textoBotonVerReporte}>👁️ Ver Reporte</Text>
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
            >
              <Text style={styles.textoBotonPedirCorreccion}>📝 Pedir Corrección</Text>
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
              <Text style={styles.textoBotonPedirCorreccion}>✏️ Corregir y reenviar</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  if (modoFormularioCampo) {
    return (
      <FormularioCampoScreen
        onVolver={() => {
          setModoFormularioCampo(false);
          refrescarServiciosCerrados();
        }}
        onAbrirPlanillaDrt={() => {
          setModoFormularioCampo(false);
          setModoFormularioDrt(true);
        }}
      />
    );
  }

  if (modoFormularioDrt) {
    return <FormularioDrtScreen
        onVolver={() => {
          setModoFormularioDrt(false);
          refrescarServiciosCerrados();
        }}
        proyectoId={visitaSeleccionada?.proyectoId ?? sedeSeleccionada?.id}
      />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="light" />

      {/* Cabecera superior con estilo de Garita de Control */}
      <View style={styles.header}>
        <View style={styles.headerInfo}>
          <Text style={styles.appTitulo}>GAFER SANEAMIENTO AMBIENTAL</Text>
          <Text style={styles.usuarioNombre}>
            {usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador'}
          </Text>
          <Text style={styles.fechaTexto}>
            {new Date().toLocaleDateString('es-PE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </Text>
        </View>

        <TouchableOpacity
          testID="boton-logout"
          style={styles.botonSalir}
          onPress={handleCerrarSesion}
          accessibilityRole="button"
          accessibilityLabel="Cerrar sesión de campo"
        >
          <Text style={styles.textoSalir}>SALIR</Text>
        </TouchableOpacity>
      </View>

      {/* Placa de Inspección Activa en Garita */}
      {borrador ? (
        <View style={styles.placaInspeccionActiva}>
          <TouchableOpacity
            style={styles.placaInspeccionInfo}
            onPress={() => setModoFormularioCampo(true)}
            activeOpacity={0.8}
          >
            <View style={styles.indicadorEnServicio}>
              <View style={styles.puntoVerdeActivo} />
              <Text style={styles.indicadorTexto}>EN SERVICIO ACTIVO (TOCA PARA EDITAR)</Text>
            </View>
            <Text style={styles.placaClienteTexto} numberOfLines={1}>
              {borrador.clienteRazonSocial || 'Atención en Sede'}
              {borrador.sedeNombre ? ` · ${borrador.sedeNombre}` : ''}
            </Text>
            <Text style={styles.placaDetalleTexto} numberOfLines={1}>
              {borrador.servicioTipo || 'Inspección de Saneamiento'}
              {borrador.numeroOrden ? ` · ${borrador.numeroOrden}` : ''}
            </Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <TouchableOpacity
              testID="boton-abrir-formulario-campo"
              onPress={() => setModoFormularioCampo(true)}
              style={styles.botonAbrirActaDrt}
              accessibilityRole="button"
              accessibilityLabel="Abrir formulario de campo"
            >
              <Text style={styles.textoBotonAbrirActaDrt}>FORMULARIO</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="boton-abrir-acta-drt"
              onPress={() => setModoFormularioDrt(true)}
              style={[styles.botonAbrirActaDrt, { backgroundColor: '#3b82f6' }]}
              accessibilityRole="button"
              accessibilityLabel="Abrir acta de servicio DRT"
            >
              <Text style={styles.textoBotonAbrirActaDrt}>ACTA DRT</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="boton-descartar-borrador"
              onPress={handleDescartarBorrador}
              style={styles.botonConcluir}
              accessibilityRole="button"
              accessibilityLabel="Descartar borrador del servicio activo"
            >
              <Text style={styles.textoBotonConcluir}>Descartar borrador</Text>
            </TouchableOpacity>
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

      {vistaActiva === 'SEDES_ACTIVAS' && sedesDesactualizadas ? (
        <AlertBanner
          tipo="advertencia"
          mensaje="Sin conexión: se muestran las últimas sedes guardadas."
          style={styles.alertaMensaje}
        />
      ) : null}

      {vistaActiva === 'SEDES_ACTIVAS' && errorSedes ? (
        <AlertBanner tipo="error" mensaje={errorSedes} style={styles.alertaMensaje} />
      ) : null}

      {sincronizando ? (
        <AlertBanner tipo="info" mensaje="Enviando al servidor…" style={styles.alertaMensaje} />
      ) : null}

      {sesionVencida ? (
        <View testID="aviso-sesion-vencida">
          <AlertBanner tipo="error" mensaje={MENSAJE_SESION_VENCIDA} style={styles.alertaMensaje} />
        </View>
      ) : null}

      {agendaDesactualizada ? (
        <AlertBanner
          tipo="advertencia"
          mensaje="Sin conexión: se muestra la última agenda guardada."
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

      {vistaActiva === 'CERRADOS' && errorCerrados ? (
        <View style={styles.alertaMensaje}>
          <AlertBanner
            tipo="error"
            mensaje={errorCerrados}
            onCerrar={() => setErrorCerrados(null)}
          />
          <Button
            testID="boton-reintentar-cerrados"
            titulo="Reintentar carga"
            onPress={cargarServiciosCerrados}
            variante="secundario"
            style={{ marginTop: 6 }}
          />
        </View>
      ) : null}

      {/* Pestañas de control de visitas (Decisión C12 + Sedes Activas §8.2 + Cerrados GAF-104) */}
      <View style={styles.tabsContainer}>
        <TouchableOpacity
          style={[styles.tab, vistaActiva === 'MIS_VISITAS' && styles.tabActivo]}
          onPress={() => setVistaActiva('MIS_VISITAS')}
        >
          <Text
            style={[styles.tabTexto, vistaActiva === 'MIS_VISITAS' && styles.tabTextoActivo]}
          >
            MI AGENDA
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, vistaActiva === 'DISPONIBLES' && styles.tabActivo]}
          onPress={() => setVistaActiva('DISPONIBLES')}
        >
          <Text
            style={[styles.tabTexto, vistaActiva === 'DISPONIBLES' && styles.tabTextoActivo]}
          >
            ABIERTAS
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, vistaActiva === 'SEDES_ACTIVAS' && styles.tabActivo]}
          onPress={() => setVistaActiva('SEDES_ACTIVAS')}
        >
          <Text
            style={[styles.tabTexto, vistaActiva === 'SEDES_ACTIVAS' && styles.tabTextoActivo]}
          >
            SEDES
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="tab-cerrados"
          style={[styles.tab, vistaActiva === 'CERRADOS' && styles.tabActivo]}
          onPress={() => setVistaActiva('CERRADOS')}
        >
          <Text
            style={[styles.tabTexto, vistaActiva === 'CERRADOS' && styles.tabTextoActivo]}
          >
            CERRADOS
          </Text>
        </TouchableOpacity>
      </View>

      {/* Buscador de Sedes Activas en modo Contingencia */}
      {vistaActiva === 'SEDES_ACTIVAS' ? (
        <View style={styles.buscadorContenedor}>
          <TextInput
            testID="input-buscar-sede"
            style={styles.inputBuscador}
            placeholder="Buscar por sede, cliente o distrito..."
            placeholderTextColor={TOKENS.inkFaint}
            value={busquedaSede}
            onChangeText={setBusquedaSede}
          />
        </View>
      ) : null}

      {/* Lista de Fichas de Campo */}
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.cuerpo}>
        {cargando || (vistaActiva === 'CERRADOS' && cargandoCerrados) ? (
          <View style={styles.cargandoContenedor}>
            <ActivityIndicator size="large" color={TOKENS.marca} />
            <Text style={styles.cargandoTexto}>
              {vistaActiva === 'CERRADOS'
                ? 'Cargando servicios cerrados en solo lectura...'
                : 'Cargando agenda de operaciones...'}
            </Text>
          </View>
        ) : vistaActiva === 'CERRADOS' ? (
          <FlatList
            data={serviciosCerrados}
            keyExtractor={(item) => item.id}
            renderItem={renderItemServicioCerrado}
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>Sin servicios cerrados</Text>
                <Text style={styles.vacioSubtitulo}>
                  Aún no cuenta con reportes de servicio cerrados en su terminal móvil.
                </Text>
              </View>
            }
          />
        ) : vistaActiva === 'SEDES_ACTIVAS' ? (
          <FlatList
            data={sedesMostradas}
            keyExtractor={(item) => item.id}
            renderItem={renderItemSede}
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>Sin sedes encontradas</Text>
                <Text style={styles.vacioSubtitulo}>
                  Verifique el término de búsqueda o la conexión con la base central.
                </Text>
              </View>
            }
          />
        ) : (
          <FlatList
            data={visitasMostradas}
            keyExtractor={(item) => item.id}
            renderItem={renderItemVisita}
            contentContainerStyle={styles.listaContenido}
            ListEmptyComponent={
              <View style={styles.vacioContenedor}>
                <Text style={styles.vacioTitulo}>Sin visitas programadas</Text>
                <Text style={styles.vacioSubtitulo}>
                  {vistaActiva === 'MIS_VISITAS'
                    ? 'No tiene visitas asignadas como titular para hoy. Puede revisar las visitas abiertas o elegir una sede activa.'
                    : 'No hay visitas abiertas disponibles sin titular para esta fecha.'}
                </Text>
              </View>
            }
          />
        )}
      </SafeAreaView>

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
    borderBottomColor: '#034527',
  },
  headerInfo: {
    flex: 1,
  },
  appTitulo: {
    color: TOKENS.hoja,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  usuarioNombre: {
    color: TOKENS.marcaInk,
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  fechaTexto: {
    color: '#a3e635',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
    textTransform: 'capitalize',
  },
  botonSalir: {
    backgroundColor: '#034527',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: '#056036',
  },
  textoSalir: {
    color: TOKENS.marcaInk,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  placaInspeccionActiva: {
    backgroundColor: TOKENS.panelRaised,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.ruleStrong,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  placaInspeccionInfo: {
    flex: 1,
    marginRight: 10,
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
    fontSize: 9,
    fontWeight: '800',
    color: TOKENS.verde,
    letterSpacing: 0.6,
  },
  placaClienteTexto: {
    fontSize: 13,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  placaDetalleTexto: {
    fontSize: 11,
    color: TOKENS.inkSoft,
    marginTop: 1,
  },
  botonAbrirActaDrt: {
    backgroundColor: TOKENS.marca,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: TOKENS.radiusSm,
  },
  textoBotonAbrirActaDrt: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  botonConcluir: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: TOKENS.radiusSm,
  },
  textoBotonConcluir: {
    color: TOKENS.ink,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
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
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabActivo: {
    borderBottomColor: TOKENS.marca,
    backgroundColor: TOKENS.panelRaised,
  },
  tabTexto: {
    fontSize: 10,
    fontWeight: '700',
    color: TOKENS.inkFaint,
    letterSpacing: 0.3,
  },
  tabTextoActivo: {
    color: TOKENS.marca,
    fontWeight: '900',
  },
  buscadorContenedor: {
    backgroundColor: TOKENS.panel,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.rule,
  },
  inputBuscador: {
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radius,
    height: 40,
    paddingHorizontal: 12,
    fontSize: 13,
    color: TOKENS.ink,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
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
    fontSize: 13,
    color: TOKENS.inkSoft,
    fontWeight: '600',
  },
  listaContenido: {
    padding: 14,
  },
  fichaOrden: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    shadowColor: '#000',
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
  },
  fichaOrdenInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  numeroOrdenTexto: {
    fontSize: 12,
    fontWeight: '800',
    color: TOKENS.ink,
    backgroundColor: TOKENS.panelRaised,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  horaTexto: {
    fontSize: 13,
    fontWeight: '800',
    color: TOKENS.marca,
  },
  badgeTitular: {
    backgroundColor: '#ecfdf5',
    borderColor: '#10b981',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeTitular: {
    color: '#047857',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgeAbierta: {
    backgroundColor: '#fffbeb',
    borderColor: '#f59e0b',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeAbierta: {
    color: '#b45309',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  badgeColega: {
    backgroundColor: TOKENS.panelRaised,
    borderColor: TOKENS.ruleStrong,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeColega: {
    color: TOKENS.inkFaint,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  clienteNombre: {
    fontSize: 15,
    fontWeight: '800',
    color: TOKENS.ink,
    marginBottom: 2,
  },
  sedeNombre: {
    fontSize: 13,
    fontWeight: '700',
    color: TOKENS.inkSoft,
    marginBottom: 2,
  },
  direccionTexto: {
    fontSize: 12,
    color: TOKENS.inkFaint,
    marginBottom: 6,
  },
  estadoSyncTexto: {
    fontSize: 11,
    fontWeight: '700',
    color: TOKENS.naranja,
    marginTop: 4,
  },
  estadoSyncOk: {
    color: TOKENS.verde,
  },
  estadoSyncError: {
    color: TOKENS.rojo,
  },
  servicioTexto: {
    fontSize: 12,
    fontWeight: '800',
    color: TOKENS.marca,
  },
  observacionesTexto: {
    fontSize: 11,
    color: TOKENS.inkSoft,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  accionesVisita: {
    marginTop: 6,
  },
  botonAtender: {
    height: 42,
    marginVertical: 2,
  },
  badgeEnCurso: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingVertical: 8,
    borderRadius: TOKENS.radiusSm,
    alignItems: 'center',
  },
  textoEnCurso: {
    color: TOKENS.verde,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sedeTitulo: {
    fontSize: 14,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  badgeActivo: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radiusSm,
  },
  textoBadgeActivo: {
    color: TOKENS.verde,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  vacioContenedor: {
    padding: 30,
    alignItems: 'center',
  },
  vacioTitulo: {
    fontSize: 14,
    fontWeight: '800',
    color: TOKENS.inkSoft,
    marginBottom: 4,
  },
  vacioSubtitulo: {
    fontSize: 12,
    color: TOKENS.inkFaint,
    textAlign: 'center',
    lineHeight: 16,
  },

  // Estilos GAF-104: Tarjetas de servicios cerrados
  tarjetaCerrado: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    shadowColor: '#000',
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
    fontSize: 13,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  badgeCerradoSoloLectura: {
    backgroundColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  textoBadgeCerrado: {
    color: '#f8fafc',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  clienteCerrado: {
    fontSize: 14,
    fontWeight: '800',
    color: TOKENS.ink,
    marginBottom: 2,
  },
  sedeCerrado: {
    fontSize: 12,
    color: TOKENS.inkSoft,
    marginBottom: 4,
  },
  servicioCerrado: {
    fontSize: 12,
    color: TOKENS.marca,
    fontWeight: '700',
    marginBottom: 4,
  },
  horarioCerrado: {
    fontSize: 11,
    color: TOKENS.inkFaint,
    marginBottom: 10,
  },
  avisoCierre: {
    fontSize: 12,
    fontWeight: '700',
    color: TOKENS.amarilloInk,
    marginBottom: 10,
  },
  cajaObservacion: {
    borderWidth: 1,
    borderColor: TOKENS.amarillo,
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radiusSm,
    padding: 8,
    marginBottom: 10,
  },
  tituloObservacion: {
    fontSize: 11,
    fontWeight: '800',
    color: TOKENS.amarilloInk,
    marginBottom: 2,
  },
  textoObservacion: {
    fontSize: 13,
    color: TOKENS.ink,
  },
  detalleObservacion: {
    fontSize: 11,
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
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  textoBotonVerReporte: {
    fontSize: 12,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  botonPedirCorreccion: {
    flex: 1,
    backgroundColor: '#0284c7',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  textoBotonPedirCorreccion: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
});
