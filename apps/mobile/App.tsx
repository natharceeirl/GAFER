import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator, TouchableOpacity, AppState, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from './src/features/auth/model/use-auth-store';
import { useBorradorStore } from './src/features/operaciones/model/use-borrador-store';
import { useSincronizacionStore } from './src/features/operaciones/model/use-sincronizacion-store';
import { obtenerCapturasInterrumpidas } from './src/features/operaciones/model/capturas-interrumpidas';
import { inicializarBaseDeDatos } from './src/shared/db/sqlite';
import { setDefaultStorage } from './src/shared/storage/storage-adapter';
import { SecureStoreStorageAdapter } from './src/shared/storage/secure-store-adapter';
import { LoginScreen } from './src/features/auth/ui';
import { AgendaScreen } from './src/features/agenda/ui';
import { TOKENS } from './src/shared/theme/tokens';
import { FUENTES_APP } from './src/shared/theme/fuentes-assets';
import { fuente } from './src/shared/theme/tipografia';
import { log } from './src/shared/log';
import { ErrorBoundary } from './src/shared/ui/ErrorBoundary';
import { AvisoBreveHost, avisar } from './src/shared/ui/AvisoBreve';
import { DialogoHost } from './src/shared/ui/DialogoConfirmacion';
import { sincronizarAlReconectar } from './src/features/operaciones/model/sincronizar-al-reconectar';
import { verificarConfiguracionApi } from './src/shared/api/api-client';

// Registrar SecureStore antes de que restaurarSesion() lea la sesión en dispositivos nativos.
if (Platform.OS === 'android' || Platform.OS === 'ios') {
  setDefaultStorage(new SecureStoreStorageAdapter());
}

function AppContent() {
  const { estado, usuario, restaurarSesion } = useAuthStore();
  const [iniciando, setIniciando] = useState(true);
  const [errorAlmacenamiento, setErrorAlmacenamiento] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [usuarioBorradorListo, setUsuarioBorradorListo] = useState<string | null>(null);
  // Tipografía Atkinson Hyperlegible. Si no carga, la app sigue con la fuente del sistema (nunca bloquea).
  const [fuentesCargadas, errorFuentes] = useFonts(FUENTES_APP);
  const fuentesResueltas = fuentesCargadas || errorFuentes !== null;

  // 1. Base de datos local y sesión. Sin SQLite no se deja trabajar: lo que el técnico
  //    registre no quedaría en disco (regla "durable antes que visible").
  useEffect(() => {
    let montado = true;
    setIniciando(true);
    setErrorAlmacenamiento(null);
    (async () => {
      try {
        await inicializarBaseDeDatos();
        await restaurarSesion();
      } catch (error) {
        log.error('No se pudo inicializar el almacenamiento local SQLite:', error);
        if (montado) {
          setErrorAlmacenamiento(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (montado) {
          setIniciando(false);
        }
      }
    })();

    return () => {
      montado = false;
    };
  }, [restaurarSesion, intento]);

  // 2. Borrador del técnico de la sesión: se restaura antes de montar AgendaScreen para
  //    evitar carreras con cargarAgenda y sobrescrituras tardías; se quita al cerrar sesión.
  const usuarioId = estado === 'AUTENTICADO' ? usuario?.id ?? null : null;
  useEffect(() => {
    if (iniciando || errorAlmacenamiento) return;

    if (!usuarioId) {
      useBorradorStore.getState().descargarDeMemoria();
      setUsuarioBorradorListo(null);
      return;
    }

    let vigente = true;
    useBorradorStore
      .getState()
      .restaurarActivoDeUsuario(usuarioId)
      .catch((error) => {
        log.error('No se pudo restaurar el borrador local:', error);
      })
      .finally(() => {
        if (vigente) {
          setUsuarioBorradorListo(usuarioId);
        }
      });

    return () => {
      vigente = false;
    };
  }, [usuarioId, iniciando, errorAlmacenamiento]);

  // Foto que quedó a medias porque Android cerró la app con la cámara abierta: se pone a salvo al abrir y se le dice al
  // técnico dónde está. La agrega el paso de fotos de ese mismo servicio.
  useEffect(() => {
    if (iniciando || errorAlmacenamiento || !usuarioId || usuarioBorradorListo !== usuarioId) return;
    let vigente = true;
    void obtenerCapturasInterrumpidas()
      .rescatar(usuarioId)
      .then((capturas) => {
        const { borradores } = useBorradorStore.getState();
        const servicio = borradores.find((b) => capturas.some((c) => c.servicioId === b.servicioId));
        if (!vigente || !servicio) return;
        const donde = servicio.sedeNombre ? ` de «${servicio.sedeNombre}»` : '';
        avisar(`Se recuperó la foto que estaba tomando. Continúe el servicio${donde} y abra el paso de fotos para agregarla.`);
      });
    return () => {
      vigente = false;
    };
  }, [iniciando, errorAlmacenamiento, usuarioId, usuarioBorradorListo]);

  // 3. Sincronización: con sesión iniciada se envía lo pendiente al abrir, al volver a primer plano, cada minuto, al recuperar la red
  //    y apenas el técnico encola algo. Sin señal falla en silencio y queda en el teléfono para el siguiente intento.
  const token = useAuthStore((s) => s.token);
  const colaEnvioPendiente = useBorradorStore((s) => s.colaEnvioPendiente);
  useEffect(() => {
    if (iniciando || errorAlmacenamiento || !usuarioId || !token || usuarioBorradorListo !== usuarioId) return;
    const sincronizar = () => {
      useSincronizacionStore
        .getState()
        .sincronizarAhora({ token, usuarioId })
        .catch((error) => log.warn('Sincronización pendiente:', error));
    };
    sincronizar();
    const intervalo = setInterval(sincronizar, 60_000);
    const suscripcion = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp === 'active') sincronizar();
    });
    // Al recuperar la red (sin conexión -> conectado) se envía sin esperar al siguiente minuto.
    const cancelarReconexion = sincronizarAlReconectar(sincronizar);
    return () => {
      clearInterval(intervalo);
      cancelarReconexion();
      suscripcion.remove();
    };
  }, [iniciando, errorAlmacenamiento, usuarioId, token, usuarioBorradorListo, colaEnvioPendiente]);

  if (errorAlmacenamiento) {
    return (
      <View style={styles.splashContenedor}>
        <StatusBar style="light" />
        <Text style={styles.tituloSplash}>No se pudo abrir el almacenamiento del teléfono</Text>
        <Text style={styles.subtituloSplash}>
          Sin él, los datos de campo no se guardan. Reintente; si el problema sigue, reinicie el
          teléfono o avise a soporte.
        </Text>
        <Text style={styles.detalleError}>{errorAlmacenamiento}</Text>
        <TouchableOpacity
          style={styles.botonReintentar}
          onPress={() => setIntento((n) => n + 1)}
          accessibilityRole="button"
          accessibilityLabel="Reintentar abrir el almacenamiento"
        >
          <Text style={styles.textoReintentar}>Reintentar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const restaurandoBorrador = usuarioId !== null && usuarioBorradorListo !== usuarioId;

  if (iniciando || restaurandoBorrador || !fuentesResueltas) {
    return (
      <View style={styles.splashContenedor}>
        <StatusBar style="light" />
        <View style={styles.logoBadge}>
          <Text style={styles.logoTexto}>GAFER</Text>
        </View>
        <Text style={styles.tituloSplash}>Saneamiento Ambiental</Text>
        <Text style={styles.subtituloSplash}>Operaciones de campo</Text>
        <ActivityIndicator size="small" color={TOKENS.marcaInk} style={styles.spinner} />
      </View>
    );
  }

  if (estado !== 'AUTENTICADO') {
    return <LoginScreen />;
  }

  return <AgendaScreen />;
}

// URL de la API con la que se empaquetó el build (EXPO_PUBLIC_API_URL). Se valida una sola vez al cargar.
const CONFIGURACION_API = verificarConfiguracionApi();

/** Build sin URL de API válida: se bloquea el uso para que nada se envíe a un servidor equivocado. */
function ConfiguracionApiInvalida({ motivo }: { motivo: string }) {
  return (
    <View style={styles.splashContenedor}>
      <StatusBar style="light" />
      <Text style={styles.tituloSplash}>La aplicación no tiene servidor configurado</Text>
      <Text style={styles.subtituloSplash}>
        Este build no puede conectarse a la API. Avise a soporte para que instalen la versión correcta.
      </Text>
      <Text style={styles.detalleError}>{motivo}</Text>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary nombre="la aplicación">
        {CONFIGURACION_API.ok ? <AppContent /> : <ConfiguracionApiInvalida motivo={CONFIGURACION_API.motivo} />}
        {/* Aviso breve común (0.6): informa sin bloquear la pantalla. */}
        <AvisoBreveHost />
        {/* Confirmaciones y advertencias con los tokens visuales de GAFER. */}
        <DialogoHost />
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splashContenedor: {
    flex: 1,
    backgroundColor: TOKENS.marca,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  logoBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: TOKENS.radiusSm,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  logoTexto: {
    fontSize: 22,
    ...fuente('900'),
    color: TOKENS.marcaInk,
    letterSpacing: 3,
  },
  tituloSplash: {
    fontSize: 20,
    ...fuente('800'),
    color: TOKENS.marcaInk,
    textAlign: 'center',
  },
  subtituloSplash: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.marcaInkSoft,
    marginTop: 6,
    textAlign: 'center',
  },
  spinner: {
    marginTop: 24,
  },
  detalleError: {
    fontSize: TOKENS.fs.nota,
    ...fuente('400'),
    color: TOKENS.marcaInkSoft,
    marginTop: 12,
    textAlign: 'center',
  },
  botonReintentar: {
    marginTop: 24,
    paddingHorizontal: 28,
    minHeight: TOKENS.toquePrincipal,
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  textoReintentar: {
    fontSize: 16,
    ...fuente('800'),
    color: TOKENS.marcaInk,
  },
});
