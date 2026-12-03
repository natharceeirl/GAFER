import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { OperacionSyncSchema } from '@gafer/contracts';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { BorradorInspeccion, useBorradorStore } from '../model/use-borrador-store';
import {
  FormularioCampo,
  InsumoAplicado,
  EquipoCatalogoItem,
  BloqueCierre,
  METODOS_APLICACION,
  ESTADOS_GENERALES,
  NIVELES_INFESTACION,
  UNIDADES,
  CATALOGOS_CAMPO_DEFECTO,
  EQUIPOS_CATALOGO_SEMILLA,
  crearFormularioCampo,
  validarCierre,
} from '../model/formulario-campo';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { CapturadorFotosPort } from '../model/captura-fotos';
import { FirmaPadModal } from './FirmaPadModal';
import { GaleriaEvidenciasFotos } from './GaleriaEvidenciasFotos';
import { BarraSincronizacion } from './BarraSincronizacion';
import { Button, AlertBanner, SeccionPlegable, SelectorFecha, SelectorHora } from '../../../shared/ui';
import { TOKENS } from '../../../shared/theme/tokens';

export interface FormularioCampoScreenProps {
  onVolver: () => void;
  onAbrirPlanillaDrt?: () => void;
  formularioInicial?: FormularioCampo;
  archivosRepo?: ArchivosLocalRepository;
  capturadorFotos?: CapturadorFotosPort;
}

type BloquePlegable = BloqueCierre | 'fotos';

interface UsuarioBasico {
  id: string;
  nombres: string;
  apellidos: string;
}

// Bloque de cierre al que pertenece cada campo (para limpiar su error al editarlo).
const BLOQUE_POR_CAMPO: Partial<Record<keyof FormularioCampo, BloqueCierre>> = {
  personal: 'personal',
  equipos: 'equipos',
  insumos: 'insumos',
  metodos: 'metodos',
  temperatura: 'condiciones',
  humedad: 'condiciones',
  viento: 'condiciones',
  estadoGeneral: 'diagnostico',
  nivelInfestacion: 'diagnostico',
  hallazgos: 'diagnostico',
  hallazgosDetalle: 'diagnostico',
  observacionesLibre: 'diagnostico',
  responsableNoDisponible: 'conformidad',
  firmanteNombre: 'conformidad',
  firmanteCargo: 'conformidad',
  firma: 'conformidad',
  certificadoNumero: 'certificado',
  certificadoEmision: 'certificado',
  certificadoVencimiento: 'certificado',
};

function construirFormularioInicial(
  borrador: BorradorInspeccion | null,
  usuario: UsuarioBasico | null,
  formularioInicial?: FormularioCampo,
): FormularioCampo {
  if (borrador?.datosCampo) {
    return borrador.datosCampo;
  }
  if (formularioInicial) {
    return formularioInicial;
  }

  const tecnicoNombre = usuario
    ? `${usuario.nombres} ${usuario.apellidos}`
    : 'Técnico Operador';

  if (!borrador) {
    return crearFormularioCampo({
      cliente: { razonSocial: 'Sin servicio activo' },
      sede: { nombre: 'Sin sede seleccionada' },
      servicio: {
        id: '',
        tipo: 'Inspección de Saneamiento',
        requiereCertificado: false,
      },
      tecnicoNombre,
      tecnicoId: usuario?.id,
    });
  }

  const cfg = borrador.configServicio;
  return crearFormularioCampo({
    cliente: {
      razonSocial: borrador.clienteRazonSocial || 'Cliente no especificado',
    },
    sede: {
      nombre: borrador.sedeNombre || 'Sede no especificada',
    },
    servicio: {
      id: borrador.servicioId,
      tipo: borrador.servicioTipo || 'Inspección de Saneamiento',
      tipoServicio: cfg?.tipoServicio,
      requiereCertificado: cfg?.requiereCertificado ?? false,
      insumosAutorizados: cfg?.insumosAutorizados,
      dosisReferencial: cfg?.dosisReferencial,
      equiposAutorizados: cfg?.equiposAutorizados,
    },
    tecnicoNombre,
    tecnicoId: usuario?.id,
  });
}

export const FormularioCampoScreen: React.FC<FormularioCampoScreenProps> = ({
  onVolver,
  onAbrirPlanillaDrt,
  formularioInicial,
  archivosRepo,
  capturadorFotos,
}) => {
  const { usuario } = useAuthStore();
  const borrador = useBorradorStore((state) => state.borrador);
  const actualizarCampo = useBorradorStore((state) => state.actualizarCampo);
  const finalizarServicioCampo = useBorradorStore((state) => state.finalizarServicioCampo);

  const [guardando, setGuardando] = useState(false);
  const [finalizado, setFinalizado] = useState(false);
  const [mensajeGuardado, setMensajeGuardado] = useState<string | null>(null);
  const [errorValidacion, setErrorValidacion] = useState<string | null>(null);
  const [erroresBloque, setErroresBloque] = useState<Partial<Record<BloqueCierre, string>>>({});
  const [nuevoColega, setNuevoColega] = useState('');
  const [modalFirmaVisible, setModalFirmaVisible] = useState(false);

  // Inicializar estado del formulario con borrador activo o inicial (sin datos ficticios)
  const [formulario, setFormulario] = useState<FormularioCampo>(() =>
    construirFormularioInicial(borrador, usuario, formularioInicial),
  );

  const scrollRef = useRef<ScrollView>(null);
  // Bloques plegables (GAF-119): solo el primero empieza abierto; al intentar cerrar se abren los que faltan.
  const [bloquesAbiertos, setBloquesAbiertos] = useState<Partial<Record<BloquePlegable, boolean>>>({ personal: true });
  const [intentoCierre, setIntentoCierre] = useState(false);
  const posicionesBloque = useRef<Partial<Record<BloquePlegable, number>>>({});
  const bloqueProps = (clave: BloqueCierre) => ({
    testID: `bloque-${clave}`,
    abierta: !!bloquesAbiertos[clave],
    onAlternar: () => setBloquesAbiertos((prev) => ({ ...prev, [clave]: !prev[clave] })),
    pendientes: intentoCierre ? (erroresBloque[clave] ? 1 : 0) : undefined,
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      posicionesBloque.current[clave] = e.nativeEvent.layout.y;
    },
  });
  const ultimoFormularioRef = useRef(formulario);
  ultimoFormularioRef.current = formulario;
  const servicioIdCargadoRef = useRef<string>(formulario.servicioId);
  const montadoRef = useRef(true);
  const finalizandoRef = useRef(false);
  const finalizadoRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mensajeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardadoEnCursoRef = useRef<Promise<boolean> | null>(null);

  const usuarioId = usuario?.id ?? borrador?.usuarioId;

  const cancelarAutoGuardado = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      cancelarAutoGuardado();
      if (mensajeTimerRef.current !== null) {
        clearTimeout(mensajeTimerRef.current);
        mensajeTimerRef.current = null;
      }
    };
  }, [cancelarAutoGuardado]);

  // Sincronizar si el borrador activo llega después del montaje o cambia de servicio
  useEffect(() => {
    if (formularioInicial || finalizandoRef.current || finalizadoRef.current) {
      return;
    }
    if (!borrador) {
      return;
    }
    if (borrador.servicioId !== servicioIdCargadoRef.current) {
      servicioIdCargadoRef.current = borrador.servicioId;
      setFormulario(construirFormularioInicial(borrador, usuario));
    }
  }, [borrador, formularioInicial, usuario]);

  // Guarda el formulario en SQLite. Nunca escribe si no hay servicioId válido o si está cerrando/cerrado.
  const guardarFormulario = useCallback(
    async (formularioAGuardar: FormularioCampo): Promise<boolean> => {
      if (
        finalizandoRef.current ||
        finalizadoRef.current ||
        !formularioAGuardar.servicioId.trim()
      ) {
        return false;
      }
      const promesa = actualizarCampo(formularioAGuardar, {
        usuarioId,
        clienteRazonSocial: formularioAGuardar.clienteRazon,
        sedeNombre: formularioAGuardar.proyectoNombre,
        servicioTipo: formularioAGuardar.servicioEtiqueta,
      });
      guardadoEnCursoRef.current = promesa;
      try {
        return await promesa;
      } finally {
        if (guardadoEnCursoRef.current === promesa) {
          guardadoEnCursoRef.current = null;
        }
      }
    },
    [actualizarCampo, usuarioId],
  );

  // Guardado periódico automático en SQLite durable ("Durable before visible").
  // Se detiene al iniciar cierre/finalización para no resucitar un borrador cerrado.
  useEffect(() => {
    if (
      finalizado ||
      finalizandoRef.current ||
      finalizadoRef.current ||
      !formulario.servicioId.trim()
    ) {
      cancelarAutoGuardado();
      return;
    }

    cancelarAutoGuardado();
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (finalizandoRef.current || finalizadoRef.current) {
        return;
      }
      guardarFormulario(ultimoFormularioRef.current).then((ok) => {
        if (!montadoRef.current || finalizandoRef.current || finalizadoRef.current) {
          return;
        }
        if (!ok) {
          setErrorValidacion(
            'No se pudo guardar en el teléfono. No cierre la app y avise a soporte.',
          );
        }
      });
    }, 1500);

    return cancelarAutoGuardado;
  }, [formulario, finalizado, guardarFormulario, cancelarAutoGuardado]);

  // Equipos a renderizar en Bloque 2: combina catálogo autorizado del servicio + catálogo semilla + IDs seleccionados
  const equiposDisponibles = useMemo<EquipoCatalogoItem[]>(() => {
    const mapa = new Map<string, EquipoCatalogoItem>();
    for (const eq of formulario.equiposCatalogo ?? []) {
      mapa.set(eq.id, eq);
    }
    for (const eq of EQUIPOS_CATALOGO_SEMILLA) {
      if (!mapa.has(eq.id)) {
        mapa.set(eq.id, eq);
      }
    }
    for (const eqId of formulario.equipos) {
      if (!mapa.has(eqId)) {
        mapa.set(eqId, {
          id: eqId,
          codigoInterno: eqId.slice(0, 8).toUpperCase(),
          nombre: `Equipo autorizado (${eqId.slice(0, 8)})`,
          tipo: 'AUTORIZADO',
        });
      }
    }
    return Array.from(mapa.values());
  }, [formulario.equiposCatalogo, formulario.equipos]);

  // Al editar un campo, el error de su bloque deja de mostrarse (el técnico ya está corrigiendo).
  const limpiarErrorBloque = (bloque: BloqueCierre) => {
    setErroresBloque((prev) => {
      if (!prev[bloque]) return prev;
      const resto = { ...prev };
      delete resto[bloque];
      return resto;
    });
  };

  // Manejo de cambios en el formulario
  const cambiar = <K extends keyof FormularioCampo>(campo: K, valor: FormularioCampo[K]) => {
    setFormulario((prev) => ({ ...prev, [campo]: valor }));
    setErrorValidacion(null);
    const bloque = BLOQUE_POR_CAMPO[campo];
    if (bloque) limpiarErrorBloque(bloque);
  };

  const cambiarInsumo = (insumoId: string, cambio: Partial<InsumoAplicado>) => {
    setFormulario((prev) => ({
      ...prev,
      insumos: prev.insumos.map((ins) =>
        ins.insumoId === insumoId ? { ...ins, ...cambio } : ins,
      ),
    }));
    setErrorValidacion(null);
    limpiarErrorBloque('insumos');
  };

  const toggleEquipo = (equipoId: string) => {
    setFormulario((prev) => {
      const existe = prev.equipos.includes(equipoId);
      const nuevosEquipos = existe
        ? prev.equipos.filter((id) => id !== equipoId)
        : [...prev.equipos, equipoId];
      return { ...prev, equipos: nuevosEquipos };
    });
    setErrorValidacion(null);
    limpiarErrorBloque('equipos');
  };

  const toggleMetodo = (metodo: string) => {
    setFormulario((prev) => {
      const existe = prev.metodos.includes(metodo);
      const nuevos = existe
        ? prev.metodos.filter((m) => m !== metodo)
        : [...prev.metodos, metodo];
      return { ...prev, metodos: nuevos };
    });
    setErrorValidacion(null);
    limpiarErrorBloque('metodos');
  };

  const toggleItemCatalogo = (
    campo: 'hallazgos' | 'acciones' | 'observaciones' | 'recomendaciones',
    item: string,
  ) => {
    setFormulario((prev) => {
      const actual = prev[campo];
      const existe = actual.includes(item);
      const nuevos = existe
        ? actual.filter((it) => it !== item)
        : [...actual, item];
      return { ...prev, [campo]: nuevos };
    });
    limpiarErrorBloque('diagnostico');
  };

  const agregarColega = () => {
    const nombre = nuevoColega.trim();
    if (!nombre) return;
    if (!formulario.personal.includes(nombre)) {
      setFormulario((prev) => ({
        ...prev,
        personal: [...prev.personal, nombre],
      }));
    }
    setNuevoColega('');
    limpiarErrorBloque('personal');
  };

  const removerColega = (nombre: string) => {
    setFormulario((prev) => ({
      ...prev,
      personal: prev.personal.filter((p) => p !== nombre),
    }));
    limpiarErrorBloque('personal');
  };

  const confirmarBorrarFirma = () => {
    Alert.alert('¿Borrar la firma del cliente?', 'Tendrá que pedirle que firme de nuevo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar firma', style: 'destructive', onPress: () => cambiar('firma', null) },
    ]);
  };

  const handleGuardarBorrador = async () => {
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }
    cancelarAutoGuardado();
    setGuardando(true);
    try {
      const ok = await guardarFormulario(ultimoFormularioRef.current);
      if (!ok) {
        throw new Error('No se pudo guardar el formulario en el teléfono');
      }
      const ahora = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMensajeGuardado(`Borrador guardado en este celular a las ${ahora}.`);
      if (mensajeTimerRef.current !== null) {
        clearTimeout(mensajeTimerRef.current);
      }
      mensajeTimerRef.current = setTimeout(() => {
        mensajeTimerRef.current = null;
        if (montadoRef.current) {
          setMensajeGuardado(null);
        }
      }, 4000);
    } catch {
      setErrorValidacion('No se pudo guardar el borrador en el teléfono. Inténtelo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  const handleCerrarInspeccion = () => {
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }

    const formActual = ultimoFormularioRef.current;
    const errores = validarCierre(formActual);
    setErroresBloque(errores);

    if (Object.keys(errores).length > 0) {
      const cantidad = Object.keys(errores).length;
      const primerError = Object.values(errores)[0];
      setErrorValidacion(
        `${cantidad === 1 ? 'Falta completar 1 bloque' : `Faltan por completar ${cantidad} bloques`} para finalizar el servicio. ${primerError}`,
      );
      setIntentoCierre(true);
      const clavesConError = Object.keys(errores) as BloqueCierre[];
      setBloquesAbiertos((prev) => {
        const nuevo = { ...prev };
        clavesConError.forEach((c) => {
          nuevo[c] = true;
        });
        return nuevo;
      });
      const yPrimero = posicionesBloque.current[clavesConError[0]];
      setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, (yPrimero ?? 0) - 8), animated: true }), 60);
      return;
    }

    // Validar UUID del servicio y sesión del técnico antes de encolar en sync_outbox (F6)
    const agregadoIdCheck = OperacionSyncSchema.shape.agregadoId.safeParse(formActual.servicioId);
    if (!agregadoIdCheck.success) {
      Alert.alert(
        'Servicio no válido',
        'No se reconoce este servicio. Vuelva a iniciar la visita desde la agenda.',
      );
      return;
    }

    const actorIdCheck = OperacionSyncSchema.shape.actorId.safeParse(usuario?.id);
    if (!actorIdCheck.success) {
      Alert.alert(
        'Inicie sesión de nuevo',
        'No se pudo identificar al técnico. Vuelva a iniciar sesión e inténtelo otra vez.',
      );
      return;
    }
    const actorId = actorIdCheck.data;

    Alert.alert(
      'Finalizar servicio',
      'Se generará el documento, ya no podrá editarlo y se enviará cuando haya conexión.',
      [
        { text: 'Revisar datos', style: 'cancel' },
        {
          text: 'Finalizar servicio',
          style: 'default',
          onPress: async () => {
            if (finalizandoRef.current || finalizadoRef.current) {
              return;
            }
            finalizandoRef.current = true;
            cancelarAutoGuardado();
            setGuardando(true);
            try {
              if (guardadoEnCursoRef.current) {
                await guardadoEnCursoRef.current;
              }
              const { operationId } = await finalizarServicioCampo(
                ultimoFormularioRef.current,
                actorId,
              );
              finalizadoRef.current = true;
              setFinalizado(true);

              Alert.alert(
                'Servicio finalizado',
                'Quedó guardado en este celular. Se enviará cuando haya conexión; verá su estado en la agenda.',
                [{ text: 'Aceptar', onPress: onVolver }],
              );
            } catch (err: unknown) {
              finalizandoRef.current = false;
              const mensaje =
                err instanceof Error ? err.message : 'No se pudo cerrar la inspección.';
              setErrorValidacion(mensaje);
            } finally {
              if (montadoRef.current) {
                setGuardando(false);
              }
            }
          },
        },
      ],
    );
  };

  // Guarda cambios pendientes en SQLite antes de desmontar la pantalla (F3)
  const handleVolver = useCallback(async () => {
    cancelarAutoGuardado();
    if (finalizadoRef.current) {
      onVolver();
      return;
    }
    if (finalizandoRef.current) {
      return;
    }
    if (!ultimoFormularioRef.current.servicioId.trim()) {
      onVolver();
      return;
    }

    const ok = await guardarFormulario(ultimoFormularioRef.current);
    if (!ok) {
      Alert.alert(
        'No se pudo guardar',
        'Los últimos cambios no se guardaron en el teléfono. Si sale ahora, se pierden.',
        [
          { text: 'Quedarme', style: 'cancel' },
          { text: 'Salir de todos modos', style: 'destructive', onPress: onVolver },
        ],
      );
      return;
    }
    onVolver();
  }, [cancelarAutoGuardado, guardarFormulario, onVolver]);

  // Interceptar botón atrás de hardware en Android (y gestos de retorno)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleVolver();
      return true;
    });
    return () => sub.remove();
  }, [handleVolver]);

  // Guarda cambios del formulario de campo antes de navegar a la Planilla DRT (F1, F3)
  const handleAbrirPlanillaDrt = useCallback(async () => {
    if (!onAbrirPlanillaDrt || finalizandoRef.current || finalizadoRef.current) {
      return;
    }
    cancelarAutoGuardado();
    if (ultimoFormularioRef.current.servicioId.trim()) {
      const ok = await guardarFormulario(ultimoFormularioRef.current);
      if (!ok) {
        Alert.alert(
          'No se pudo guardar',
          'No se guardaron los últimos cambios. Inténtelo de nuevo antes de abrir la planilla DRT.',
        );
        return;
      }
    }
    onAbrirPlanillaDrt();
  }, [cancelarAutoGuardado, guardarFormulario, onAbrirPlanillaDrt]);

  const firmarConformidad = () => {
    if (!formulario.firmanteNombre.trim() || !formulario.firmanteCargo.trim()) {
      Alert.alert(
        'Faltan datos del contacto',
        'Escriba el nombre y el cargo del contacto del cliente antes de pedirle la firma.',
      );
      return;
    }

    setModalFirmaVisible(true);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex1}
        behavior="padding"
      >
        {/* Cabecera Principal */}
        <View style={styles.cabecera}>
          <TouchableOpacity
            testID="boton-volver-formulario"
            onPress={handleVolver}
            style={styles.botonRetroceso}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Text style={styles.textoBotonRetroceso}>← Volver</Text>
          </TouchableOpacity>

          <View style={styles.infoCabecera}>
            <Text style={styles.tituloCabecera} numberOfLines={1}>
              {formulario.clienteRazon}
            </Text>
            <Text style={styles.subtituloCabecera} numberOfLines={1}>
              {formulario.proyectoNombre} · {formulario.servicioEtiqueta}
            </Text>
          </View>

          <View style={styles.badgeEstado}>
            <Text style={styles.textoBadgeEstado}>Borrador</Text>
          </View>
        </View>

        <BarraSincronizacion />

        {/* Notificaciones y Alertas */}
        {mensajeGuardado ? (
          <AlertBanner mensaje={mensajeGuardado} tipo="info" style={styles.alerta} />
        ) : null}

        {errorValidacion ? (
          <AlertBanner
            mensaje={errorValidacion}
            tipo="error"
            onCerrar={() => setErrorValidacion(null)}
            style={styles.alerta}
          />
        ) : null}

        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Bloque 1: Identificación y Personal */}
          <SeccionPlegable titulo="1. Datos del servicio y personal técnico" {...bloqueProps('personal')}>

            <View style={styles.cardInfo}>
              <Text style={styles.labelFijo}>Cliente</Text>
              <Text style={styles.valorFijo}>{formulario.clienteRazon}</Text>
              <Text style={styles.labelFijo}>Sede o proyecto</Text>
              <Text style={styles.valorFijo}>{formulario.proyectoNombre}</Text>
              <Text style={styles.labelFijo}>Tipo de servicio</Text>
              <Text style={styles.valorFijo}>{formulario.servicioEtiqueta}</Text>
            </View>

            <SelectorFecha
              testID="selector-fecha-servicio"
              label="Fecha del servicio"
              valor={formulario.fecha}
              onCambio={(f) => cambiar('fecha', f)}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <SelectorHora
              testID="selector-hora-inicio"
              label="Hora de inicio"
              valor={formulario.horaInicio}
              onCambio={(h) => cambiar('horaInicio', h)}
            />
              </View>
              <View style={{ flex: 1 }}>
                <SelectorHora
              testID="selector-hora-fin"
              label="Hora de término"
              valor={formulario.horaFin}
              onCambio={(h) => cambiar('horaFin', h)}
            />
              </View>
            </View>

            <Text style={styles.subtituloSeccion}>Personal que intervino (*)</Text>
            <View style={styles.contenedorChips}>
              {formulario.personal.map((tecnico) => (
                <View key={tecnico} style={styles.chipTecnico}>
                  <Text style={styles.textoChipTecnico}>{tecnico}</Text>
                  {formulario.personal.length > 1 ? (
                    <TouchableOpacity
                      onPress={() => removerColega(tecnico)}
                      style={styles.botonRemoverChip}
                      hitSlop={TOKENS.hitSlop}
                      accessibilityRole="button"
                      accessibilityLabel={`Quitar ${tecnico}`}
                    >
                      <Text style={styles.textoRemoverChip}>✕</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
            </View>

            <View style={styles.filaAgregarColega}>
              <TextInput
                style={[styles.inputTexto, styles.inputFlex]}
                value={nuevoColega}
                onChangeText={setNuevoColega}
                placeholder="Nombre del técnico de apoyo"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel="Nombre del técnico de apoyo"
              />
              <TouchableOpacity
                onPress={agregarColega}
                style={styles.botonAgregarColega}
                accessibilityRole="button"
                accessibilityLabel="Agregar técnico"
              >
                <Text style={styles.textoBotonAgregarColega}>Agregar</Text>
              </TouchableOpacity>
            </View>
            {erroresBloque.personal ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.personal}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 2: Herramientas y Equipos Asignados */}
          <SeccionPlegable titulo="2. Herramientas y equipos" {...bloqueProps('equipos')}>
            <Text style={styles.indicacionBloque}>
              Marque los equipos que usó en la atención.
            </Text>

            <View style={styles.listaEquipos}>
              {equiposDisponibles.map((eq) => {
                const seleccionado = formulario.equipos.includes(eq.id);
                return (
                  <TouchableOpacity
                    key={eq.id}
                    testID={`equipo-toggle-${eq.id}`}
                    onPress={() => toggleEquipo(eq.id)}
                    style={[
                      styles.itemEquipo,
                      seleccionado && styles.itemEquipoSeleccionado,
                    ]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: seleccionado }}
                    accessibilityLabel={eq.nombre}
                  >
                    <View style={styles.checkboxEquipo}>
                      <Text style={styles.textoCheckboxEquipo}>
                        {seleccionado ? '✓' : '○'}
                      </Text>
                    </View>
                    <View style={styles.infoEquipo}>
                      <Text
                        style={[
                          styles.nombreEquipo,
                          seleccionado && styles.nombreEquipoSeleccionado,
                        ]}
                      >
                        {eq.nombre}
                      </Text>
                      <Text style={styles.codigoEquipo}>
                        Código: {eq.codigoInterno}
                        {eq.tipo ? ` · Tipo: ${eq.tipo}` : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            {erroresBloque.equipos ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.equipos}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 3: Insumos Químicos Autorizados y Dosis (§8.2) */}
          <SeccionPlegable titulo="3. Insumos químicos y dosis" {...bloqueProps('insumos')}>
            <Text style={styles.indicacionBloque}>
              Insumos del servicio. Registre lote, vencimiento y consumo real.
            </Text>

            {formulario.insumos.map((ins, index) => {
              const advertenciaDosis =
                ins.dosisReal &&
                ins.dosisReferencial &&
                ins.dosisReal.trim() !== ins.dosisReferencial.trim();

              return (
                <View key={ins.insumoId || index} style={styles.tarjetaInsumo}>
                  <View style={styles.cabeceraTarjetaInsumo}>
                    <View style={styles.tituloInsumoContenedor}>
                      <Text style={styles.nombreInsumo}>
                        {ins.nombreComercial || 'Insumo químico'}
                      </Text>
                      {ins.principioActivo ? (
                        <Text style={styles.principioInsumo}>
                          Principio activo: {ins.principioActivo}
                        </Text>
                      ) : null}
                    </View>

                    <TouchableOpacity
                      testID={`insumo-toggle-aplicado-${ins.insumoId}`}
                      onPress={() =>
                        cambiarInsumo(ins.insumoId, { aplicado: !ins.aplicado })
                      }
                      style={[
                        styles.toggleInsumo,
                        ins.aplicado ? styles.toggleInsumoActivo : styles.toggleInsumoInactivo,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: !!ins.aplicado }}
                      accessibilityLabel={`${ins.nombreComercial || 'Insumo químico'}: aplicado`}
                    >
                      <Text
                        style={[
                          styles.textoToggleInsumo,
                          ins.aplicado && styles.textoToggleInsumoActivo,
                        ]}
                      >
                        {ins.aplicado ? '✓ Aplicado' : 'No aplicado'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Dosis referencial de contrato */}
                  <View style={styles.dosisRefBox}>
                    <Text style={styles.dosisRefEtiqueta}>Dosis de referencia</Text>
                    <Text style={styles.dosisRefTexto}>
                      {ins.dosisReferencial || 'Estándar según ficha técnica'}
                    </Text>
                  </View>

                  {ins.aplicado ? (
                    <View style={styles.camposInsumo}>
                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>N° de lote (*)</Text>
                        <TextInput
                          testID={`input-lote-${ins.insumoId}`}
                          style={styles.inputTexto}
                          value={ins.lote}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { lote: t })
                          }
                          placeholder="Ej. L-2451-SA"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                      </View>

                      <SelectorFecha
                        testID={`input-vencimiento-${ins.insumoId}`}
                        label="Vencimiento (*)"
                        valor={ins.vencimiento}
                        onCambio={(f) => cambiarInsumo(ins.insumoId, { vencimiento: f })}
                      />

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Cantidad utilizada (*)</Text>
                        <TextInput
                          testID={`input-cantidad-${ins.insumoId}`}
                          style={styles.inputTexto}
                          value={ins.cantidad}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { cantidad: t })
                          }
                          placeholder="Ej. 2,5"
                          keyboardType="numeric"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                      </View>

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Unidad de medida</Text>
                        <View
                          testID={`selector-unidad-${ins.insumoId}`}
                          style={styles.selectorUnidad}
                        >
                          {UNIDADES.map((unid) => {
                            const unidLower = unid.toLowerCase();
                            const activa = ins.unidad?.toLowerCase() === unidLower;
                            return (
                              <TouchableOpacity
                                key={unid}
                                testID={`unidad-chip-${ins.insumoId}-${unidLower}`}
                                onPress={() =>
                                  cambiarInsumo(ins.insumoId, { unidad: unidLower })
                                }
                                style={[
                                  styles.chipUnidad,
                                  activa && styles.chipUnidadActivo,
                                ]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: !!activa }}
                                accessibilityLabel={`Unidad ${unidLower}`}
                              >
                                <Text
                                  style={[
                                    styles.textoChipUnidad,
                                    activa && styles.textoChipUnidadActivo,
                                  ]}
                                >
                                  {unidLower}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Dosis real aplicada</Text>
                        <TextInput
                          testID={`input-dosis-real-${ins.insumoId}`}
                          style={styles.inputTexto}
                          value={ins.dosisReal || ''}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { dosisReal: t })
                          }
                          placeholder="Dosis real en campo"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                        {advertenciaDosis ? (
                          <Text style={styles.avisoDosisModificada}>
                            La dosis ingresada es distinta de la de referencia.
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Zonas o áreas tratadas (*)</Text>
                        <TextInput
                          testID={`input-zonas-${ins.insumoId}`}
                          style={styles.inputTexto}
                          value={ins.zonas}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { zonas: t })
                          }
                          placeholder="Ej. Almacén 1, perímetro y garita principal"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
            {erroresBloque.insumos ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.insumos}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 4: Métodos de Aplicación */}
          <SeccionPlegable titulo="4. Métodos de aplicación (*)" {...bloqueProps('metodos')}>
            <View style={styles.contenedorChips}>
              {METODOS_APLICACION.map((metodo) => {
                const activo = formulario.metodos.includes(metodo);
                return (
                  <TouchableOpacity
                    key={metodo}
                    testID={`metodo-chip-${metodo}`}
                    onPress={() => toggleMetodo(metodo)}
                    style={[styles.chipMetodo, activo && styles.chipMetodoActivo]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activo }}
                    accessibilityLabel={metodo}
                  >
                    <Text
                      style={[
                        styles.textoChipMetodo,
                        activo && styles.textoChipMetodoActivo,
                      ]}
                    >
                      {activo ? '✓ ' : '+ '}
                      {metodo}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {erroresBloque.metodos ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.metodos}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 5: Condiciones Ambientales */}
          <SeccionPlegable titulo="5. Condiciones ambientales (*)" {...bloqueProps('condiciones')}>
            <View style={styles.filaTripleInput}>
              <View style={styles.campoTercio}>
                <Text style={styles.labelInput}>Temp. (°C)</Text>
                <TextInput
                  testID="input-temperatura"
                  style={styles.inputTexto}
                  value={formulario.temperatura}
                  onChangeText={(t) => cambiar('temperatura', t)}
                  placeholder="Ej. 22"
                  keyboardType="numeric"
                  placeholderTextColor={TOKENS.placeholder}
                />
              </View>

              <View style={styles.campoTercio}>
                <Text style={styles.labelInput}>Humedad (%)</Text>
                <TextInput
                  testID="input-humedad"
                  style={styles.inputTexto}
                  value={formulario.humedad}
                  onChangeText={(t) => cambiar('humedad', t)}
                  placeholder="Ej. 65"
                  keyboardType="numeric"
                  placeholderTextColor={TOKENS.placeholder}
                />
              </View>

              <View style={styles.campoTercio}>
                <Text style={styles.labelInput}>Viento (km/h)</Text>
                <TextInput
                  testID="input-viento"
                  style={styles.inputTexto}
                  value={formulario.viento}
                  onChangeText={(t) => cambiar('viento', t)}
                  placeholder="Ej. 10"
                  keyboardType="numeric"
                  placeholderTextColor={TOKENS.placeholder}
                />
              </View>
            </View>
            {erroresBloque.condiciones ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.condiciones}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 6: Diagnóstico y Hallazgos */}
          <SeccionPlegable titulo="6. Diagnóstico y hallazgos (*)" {...bloqueProps('diagnostico')}>

            <Text style={styles.labelInput}>Estado general del establecimiento (*)</Text>
            <View style={styles.filaBotonesSeleccion}>
              {ESTADOS_GENERALES.map((est) => (
                <TouchableOpacity
                  key={est}
                  testID={`estado-general-${est}`}
                  onPress={() => cambiar('estadoGeneral', est)}
                  style={[
                    styles.botonOpcion,
                    formulario.estadoGeneral === est && styles.botonOpcionActivo,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: formulario.estadoGeneral === est }}
                  accessibilityLabel={`Estado general: ${est}`}
                >
                  <Text
                    style={[
                      styles.textoBotonOpcion,
                      formulario.estadoGeneral === est && styles.textoBotonOpcionActivo,
                    ]}
                  >
                    {est}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.labelInput}>Nivel de infestación (*)</Text>
            <View style={styles.filaBotonesSeleccion}>
              {NIVELES_INFESTACION.map((niv) => (
                <TouchableOpacity
                  key={niv}
                  testID={`nivel-infestacion-${niv}`}
                  onPress={() => cambiar('nivelInfestacion', niv)}
                  style={[
                    styles.botonOpcion,
                    formulario.nivelInfestacion === niv && styles.botonOpcionActivo,
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: formulario.nivelInfestacion === niv }}
                  accessibilityLabel={`Nivel de infestación: ${niv}`}
                >
                  <Text
                    style={[
                      styles.textoBotonOpcion,
                      formulario.nivelInfestacion === niv && styles.textoBotonOpcionActivo,
                    ]}
                  >
                    {niv}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.labelInput}>Hallazgos observados</Text>
            <View style={styles.contenedorChips}>
              {CATALOGOS_CAMPO_DEFECTO.hallazgos.map((h) => {
                const activo = formulario.hallazgos.includes(h);
                return (
                  <TouchableOpacity
                    key={h}
                    onPress={() => toggleItemCatalogo('hallazgos', h)}
                    style={[styles.chipTexto, activo && styles.chipTextoActivo]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activo }}
                    accessibilityLabel={h}
                  >
                    <Text
                      style={[
                        styles.textoChipTexto,
                        activo && styles.textoChipTextoActivo,
                      ]}
                    >
                      {activo ? '✓ ' : '+ '}
                      {h}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.labelInput}>Detalle de hallazgos y acciones</Text>
            <TextInput
              testID="input-hallazgos-detalle"
              style={[styles.inputTexto, styles.inputArea]}
              value={formulario.hallazgosDetalle}
              onChangeText={(t) => cambiar('hallazgosDetalle', t)}
              placeholder="Detalle los hallazgos encontrados"
              placeholderTextColor={TOKENS.placeholder}
              multiline
              numberOfLines={3}
            />

            <Text style={styles.labelInput}>Observaciones de campo</Text>
            <TextInput
              testID="input-observaciones-libre"
              style={[styles.inputTexto, styles.inputArea]}
              value={formulario.observacionesLibre}
              onChangeText={(t) => cambiar('observacionesLibre', t)}
              placeholder="Notas de campo"
              placeholderTextColor={TOKENS.placeholder}
              multiline
              numberOfLines={2}
            />
            {erroresBloque.diagnostico ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.diagnostico}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 7: Fotos de evidencia */}
          <SeccionPlegable
            testID="bloque-fotos"
            titulo="7. Fotos de evidencia"
            abierta={!!bloquesAbiertos.fotos}
            onAlternar={() => setBloquesAbiertos((prev) => ({ ...prev, fotos: !prev.fotos }))}
            resumen={
              (formulario.fotos?.length ?? 0) > 0
                ? `${formulario.fotos.length} ${formulario.fotos.length === 1 ? 'foto' : 'fotos'}`
                : undefined
            }
            onLayout={(e) => {
              posicionesBloque.current.fotos = e.nativeEvent.layout.y;
            }}
          >
            <GaleriaEvidenciasFotos
              inspectionId={formulario.servicioId}
              fotos={formulario.fotos ?? []}
              actorId={usuario?.id}
              archivosRepo={archivosRepo}
              capturador={capturadorFotos}
              soloLectura={finalizado || !formulario.servicioId.trim()}
              onFotosChange={(fotosActualizadas) => cambiar('fotos', fotosActualizadas)}
            />
          </SeccionPlegable>

          {/* Bloque 8: Conformidad del Cliente y Firma */}
          <SeccionPlegable titulo="8. Conformidad del cliente y firma (*)" {...bloqueProps('conformidad')}>

            <TouchableOpacity
              testID="toggle-responsable-no-disponible"
              onPress={() =>
                cambiar('responsableNoDisponible', !formulario.responsableNoDisponible)
              }
              style={[
                styles.itemDisponibilidad,
                formulario.responsableNoDisponible && styles.itemDisponibilidadActivo,
              ]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: formulario.responsableNoDisponible }}
              accessibilityLabel="El responsable del cliente no estuvo disponible"
            >
              <Text style={styles.textoCheckboxDisponibilidad}>
                {formulario.responsableNoDisponible ? '☑' : '☐'}
              </Text>
              <Text style={styles.textoDisponibilidad}>
                El responsable del cliente no estuvo disponible durante el servicio
              </Text>
            </TouchableOpacity>

            {!formulario.responsableNoDisponible ? (
              <View style={styles.seccionFirma}>
                <View style={styles.filaDobleInput}>
                  <View style={styles.campoMitad}>
                    <Text style={styles.labelInput}>Nombre del contacto (*)</Text>
                    <TextInput
                      testID="input-firmante-nombre"
                      style={styles.inputTexto}
                      value={formulario.firmanteNombre}
                      onChangeText={(t) => cambiar('firmanteNombre', t)}
                      placeholder="Nombre"
                      placeholderTextColor={TOKENS.placeholder}
                    />
                  </View>

                  <View style={styles.campoMitad}>
                    <Text style={styles.labelInput}>Cargo del contacto (*)</Text>
                    <TextInput
                      testID="input-firmante-cargo"
                      style={styles.inputTexto}
                      value={formulario.firmanteCargo}
                      onChangeText={(t) => cambiar('firmanteCargo', t)}
                      placeholder="Ej. Jefe de Planta"
                      placeholderTextColor={TOKENS.placeholder}
                    />
                  </View>
                </View>

                <View style={styles.cajaFirma}>
                  {formulario.firma ? (
                    <View style={styles.estadoFirmaRegistrada}>
                      <Text style={styles.textoFirmaRegistrada}>
                        ✓ Firma registrada de {formulario.firmanteNombre}
                      </Text>
                      <TouchableOpacity
                        testID="boton-borrar-firma"
                        onPress={confirmarBorrarFirma}
                        style={styles.botonLimpiarFirma}
                        accessibilityRole="button"
                        accessibilityLabel="Borrar firma del cliente"
                      >
                        <Text style={styles.textoLimpiarFirma}>Borrar firma</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Button
                      testID="boton-firmar-cliente"
                      titulo="Capturar firma de conformidad"
                      onPress={firmarConformidad}
                      variante="secundario"
                    />
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.cajaNoDisponibleAviso}>
                <Text style={styles.textoNoDisponibleAviso}>
                  Se dejará constancia en el documento de que no había un responsable disponible para firmar.
                </Text>
              </View>
            )}
            {erroresBloque.conformidad ? (
              <Text style={styles.textoErrorCampo}>{erroresBloque.conformidad}</Text>
            ) : null}
          </SeccionPlegable>

          {/* Bloque 9: Certificado de Saneamiento (si aplica) */}
          {formulario.requiereCertificado ? (
            <SeccionPlegable titulo="9. Certificado de saneamiento (*)" {...bloqueProps('certificado')}>

              <View style={styles.campoLleno}>
                <Text style={styles.labelInput}>Número de certificado (*)</Text>
                <TextInput
                  testID="input-certificado-numero"
                  style={styles.inputTexto}
                  value={formulario.certificadoNumero || ''}
                  onChangeText={(t) => cambiar('certificadoNumero', t)}
                  placeholder="Ej. CERT-2026-001"
                  placeholderTextColor={TOKENS.placeholder}
                />
              </View>

              <SelectorFecha
                testID="input-certificado-emision"
                label="Fecha de emisión (*)"
                valor={formulario.certificadoEmision}
                onCambio={(f) => cambiar('certificadoEmision', f)}
              />
              <SelectorFecha
                testID="input-certificado-vencimiento"
                label="Fecha de vencimiento (*)"
                valor={formulario.certificadoVencimiento}
                onCambio={(f) => cambiar('certificadoVencimiento', f)}
              />
              {erroresBloque.certificado ? (
                <Text style={styles.textoErrorCampo}>{erroresBloque.certificado}</Text>
              ) : null}
            </SeccionPlegable>
          ) : null}

          {/* Botón de acceso a Planilla DRT si corresponde */}
          {formulario.tipoServicio === 'DRT' && onAbrirPlanillaDrt ? (
            <View style={styles.bloquePlanillaDrt}>
              <Button
                testID="boton-abrir-planilla-drt"
                titulo="Abrir planilla de estaciones DRT"
                onPress={handleAbrirPlanillaDrt}
                variante="secundario"
              />
            </View>
          ) : null}

          {/* Botones de Acción */}
          <View style={styles.accionesFinales}>
            <Button
              testID="boton-guardar-borrador"
              titulo={guardando ? 'Guardando...' : 'Guardar borrador'}
              onPress={handleGuardarBorrador}
              cargando={guardando}
              variante="secundario"
              style={styles.botonAccion}
            />

            <Button
              testID="boton-cerrar-inspeccion"
              titulo="Finalizar servicio"
              onPress={handleCerrarInspeccion}
              deshabilitado={guardando}
              variante="primario"
              style={styles.botonAccion}
            />
          </View>
        </ScrollView>

        <FirmaPadModal
          visible={modalFirmaVisible}
          firmanteNombre={formulario.firmanteNombre}
          firmanteCargo={formulario.firmanteCargo}
          onCancelar={() => setModalFirmaVisible(false)}
          onConfirmar={(firmaDataUri) => {
            cambiar('firma', firmaDataUri);
            setModalFirmaVisible(false);
          }}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};


const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  flex1: {
    flex: 1,
  },
  cabecera: {
    backgroundColor: TOKENS.panelRaised,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.rule,
  },
  botonRetroceso: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingRight: 12,
  },
  textoBotonRetroceso: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.marca,
    fontWeight: '700',
  },
  infoCabecera: {
    flex: 1,
  },
  tituloCabecera: {
    fontSize: TOKENS.fs.destacado,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  subtituloCabecera: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkFaint,
  },
  badgeEstado: {
    backgroundColor: TOKENS.amarilloInk,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.amarillo,
  },
  textoBadgeEstado: {
    fontSize: TOKENS.fs.nota,
    fontWeight: '800',
    color: TOKENS.amarillo,
  },
  alerta: {
    marginHorizontal: 16,
    marginTop: 8,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  bloque: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radiusMd,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  bloqueConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 2,
  },
  bloqueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  bloqueNumero: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: TOKENS.marca,
    color: TOKENS.sobreColor,
    textAlign: 'center',
    lineHeight: 24,
    fontWeight: '800',
    fontSize: TOKENS.fs.etiqueta,
    marginRight: 8,
  },
  bloqueTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.ink,
    flex: 1,
  },
  cardInfo: {
    backgroundColor: TOKENS.panelRaised,
    padding: 10,
    borderRadius: TOKENS.radius,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  labelFijo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkFaint,
    fontWeight: '700',
  },
  valorFijo: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
    fontWeight: '600',
    marginBottom: 4,
  },
  filaHoras: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  campoMitad: {
    flex: 1,
  },
  campoTercio: {
    flex: 1,
  },
  filaTripleInput: {
    flexDirection: 'row',
    gap: 8,
  },
  filaDobleInput: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  campoLleno: {
    marginBottom: 8,
  },
  labelInput: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.inkSoft,
    marginBottom: 4,
  },
  inputTexto: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  inputArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  subtituloSeccion: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '800',
    color: TOKENS.inkSoft,
    marginTop: 8,
    marginBottom: 6,
  },
  contenedorChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  chipTecnico: {
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: 24,
    minHeight: TOKENS.toque,
    paddingLeft: 14,
    paddingRight: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  textoChipTecnico: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.verde,
    paddingRight: 10,
  },
  botonRemoverChip: {
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  textoRemoverChip: {
    fontSize: TOKENS.fs.destacado,
    fontWeight: '800',
    color: TOKENS.verde,
  },
  filaAgregarColega: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  inputFlex: {
    flex: 1,
  },
  botonAgregarColega: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  textoBotonAgregarColega: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  indicacionBloque: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    marginBottom: 10,
  },
  listaEquipos: {
    gap: 8,
  },
  itemEquipo: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemEquipoSeleccionado: {
    borderColor: TOKENS.marca,
    backgroundColor: TOKENS.verdeInk,
  },
  checkboxEquipo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  textoCheckboxEquipo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.marca,
  },
  infoEquipo: {
    flex: 1,
  },
  nombreEquipo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  nombreEquipoSeleccionado: {
    color: TOKENS.marca,
  },
  codigoEquipo: {
    fontSize: TOKENS.fs.nota,
    color: TOKENS.inkFaint,
  },
  tarjetaInsumo: {
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    padding: 12,
    marginBottom: 12,
  },
  cabeceraTarjetaInsumo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  tituloInsumoContenedor: {
    flex: 1,
    paddingRight: 8,
  },
  nombreInsumo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  principioInsumo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkFaint,
  },
  toggleInsumo: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
  },
  toggleInsumoActivo: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
  },
  toggleInsumoInactivo: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ruleStrong,
  },
  textoToggleInsumo: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.inkSoft,
  },
  textoToggleInsumoActivo: {
    color: TOKENS.verde,
  },
  dosisRefBox: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: 8,
    marginBottom: 10,
  },
  dosisRefEtiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.inkSoft,
  },
  dosisRefTexto: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  camposInsumo: {
    marginTop: 4,
  },
  selectorUnidad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
  },
  chipUnidad: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipUnidadActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  textoChipUnidad: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  textoChipUnidadActivo: {
    color: TOKENS.sobreColor,
  },
  avisoDosisModificada: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.naranja,
    fontWeight: '600',
    marginTop: 4,
  },
  chipMetodo: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  chipMetodoActivo: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.marca,
  },
  textoChipMetodo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  textoChipMetodoActivo: {
    color: TOKENS.marca,
  },
  filaBotonesSeleccion: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  botonOpcion: {
    flex: 1,
    minWidth: 80,
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    alignItems: 'center',
  },
  botonOpcionActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  textoBotonOpcion: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  textoBotonOpcionActivo: {
    color: TOKENS.sobreColor,
  },
  chipTexto: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  chipTextoActivo: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.marca,
  },
  textoChipTexto: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  textoChipTextoActivo: {
    color: TOKENS.marca,
    fontWeight: '700',
  },
  itemDisponibilidad: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    padding: 10,
    marginBottom: 10,
  },
  itemDisponibilidadActivo: {
    borderColor: TOKENS.amarillo,
    backgroundColor: TOKENS.amarilloInk,
  },
  textoCheckboxDisponibilidad: {
    fontSize: TOKENS.fs.titulo,
    marginRight: 8,
    color: TOKENS.ink,
  },
  textoDisponibilidad: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
    flex: 1,
  },
  seccionFirma: {
    marginTop: 4,
  },
  cajaFirma: {
    marginTop: 10,
  },
  estadoFirmaRegistrada: {
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: TOKENS.radius,
    padding: 12,
    alignItems: 'center',
  },
  textoFirmaRegistrada: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.verde,
    marginBottom: 6,
  },
  botonLimpiarFirma: {
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoLimpiarFirma: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.rojo,
    fontWeight: '700',
  },
  cajaNoDisponibleAviso: {
    backgroundColor: TOKENS.infoInk,
    borderWidth: 1,
    borderColor: TOKENS.info,
    borderRadius: TOKENS.radius,
    padding: 10,
    marginTop: 4,
  },
  textoNoDisponibleAviso: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.info,
  },
  bloquePlanillaDrt: {
    marginBottom: 16,
  },
  accionesFinales: {
    gap: 12,
    marginTop: 8,
  },
  botonAccion: {
    width: '100%',
    height: TOKENS.toquePrincipal,
  },
  textoErrorCampo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.rojo,
    fontWeight: '700',
    marginTop: 4,
  },
});
