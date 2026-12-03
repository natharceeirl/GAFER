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
import {
  ActaServicioDrt,
  ActaServicioDrtBorrador,
  ActaServicioDrtSchema,
  ActividadDrt,
  ActividadDrtSchema,
  TipoCeboDrt,
  TipoCeboDrtSchema,
  TipoTrampaDrt,
  TipoTrampaDrtSchema,
  EspecieRoedorDrt,
  EspecieRoedorDrtSchema,
  EstadoEstacionPlanilla,
  ItemEstacionPlanilla,
  PorcentajeConsumo,
  EstadoFisicoEstacion,
  FotoEvidenciaDrt,
  OperacionSyncSchema,
} from '@gafer/contracts';
import {
  crearEstacionDrt,
  aplicarPrimeraVisita,
  actualizarConsumoEstacion,
  actualizarEstadoEstacion,
  actualizarCantidadGramosEstacion,
  actualizarEstadoFisicoEstacion,
  copiarCeboALote,
  validarEstacionesPlanilla,
} from '../model/estaciones-drt';
import { MAX_TAMANO_FOTO_BYTES } from '../model/fotos-compresion';
import { formatearDetalleBorrador } from '../model/trabajo-colaborativo';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { CapturadorFotosPort } from '../model/captura-fotos';
import { FirmaPadModal, ResultadoFirma } from './FirmaPadModal';
import { GaleriaEvidenciasFotos } from './GaleriaEvidenciasFotos';
import { BarraSincronizacion } from './BarraSincronizacion';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useBorradorStore } from '../model/use-borrador-store';
import { Button, AlertBanner, ChipGroup, OpcionChip, SeccionPlegable, SelectorFecha, SelectorHora } from '../../../shared/ui';
import { CampoDecimal, numeroOVacio } from './drt/CampoDecimal';
import { AccionesEstacion, EstacionCard } from './drt/EstacionCard';
import { TableroEstaciones } from './drt/TableroEstaciones';
import type { ResumenEstaciones } from './drt/estaciones-ui';
import { fechaLegible } from '../../../shared/ui/tiempo';
import { NOMBRE_SECCION, calcularFaltantes, contarPorSeccion } from '../model/acta-faltantes';
import { TOKENS } from '../../../shared/theme/tokens';
import { MobileApiClient } from '../../../shared/api/api-client';
import { PlanosCacheRepository } from '../model/planos-cache.repository';
import { FuentePlanos, usePlanosProyecto } from '../model/use-planos-proyecto';

interface FormularioDrtScreenProps {
  onVolver: () => void;
  /** Proyecto (sede) de la visita: de ahí salen los planos donde se ubican las estaciones. */
  proyectoId?: string;
  /** Fuente de planos; por defecto el servidor con copia local. */
  fuentePlanos?: FuentePlanos;
  archivosRepo?: ArchivosLocalRepository;
  capturadorFotos?: CapturadorFotosPort;
}

const LABELS_ACTIVIDAD: Record<ActividadDrt, string> = {
  EVALUACION: 'Evaluación',
  INSTALACION: 'Instalación',
  MONITOREO: 'Monitoreo',
  EMERGENCIA: 'Emergencia',
};

const LABELS_CEBO: Record<TipoCeboDrt, string> = {
  BLOQUE_5G: 'Bloque 5g',
  BLOQUE_10G: 'Bloque 10g',
  PELLETS: 'Pellets',
  PASTA: 'Pasta',
  LIQUIDO: 'Líquido',
  NINGUNO: 'Ninguno',
};

const LABELS_TRAMPA: Record<TipoTrampaDrt, string> = {
  MECANICA: 'Mecánica',
  PEGATINA: 'Pegatina',
  JAULA: 'Jaula',
  NINGUNA: 'Ninguna',
};

const LABELS_ROEDOR: Record<EspecieRoedorDrt, string> = {
  R_RATTUS: 'R. rattus (Tejado)',
  R_NORVEGICUS: 'R. norvegicus (Alcantarilla)',
  MUS_MUSCULUS: 'Mus musculus (Casero)',
};

const OPCIONES_CEBO: OpcionChip<TipoCeboDrt>[] = TipoCeboDrtSchema.options.map((tc) => ({
  valor: tc,
  etiqueta: LABELS_CEBO[tc],
}));

type CantidadTexto = '1' | '5' | '10';
const OPCIONES_CANTIDAD: OpcionChip<CantidadTexto>[] = [
  { valor: '1', etiqueta: '1' },
  { valor: '5', etiqueta: '5' },
  { valor: '10', etiqueta: '10' },
];

function fechaActualIso(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Texto de un campo numérico: vacío mientras el técnico no lo haya llenado. */
function textoNumero(valor: number | undefined): string {
  return valor === undefined ? '' : String(valor);
}

/** Entero de un campo de conteo: solo dígitos, sin decimales ni signos; undefined si está vacío. */
function enteroOVacio(texto: string): number | undefined {
  const digitos = texto.replace(/\D/g, '');
  return digitos === '' ? undefined : Number(digitos);
}

function horaActualIso(): string {
  const d = new Date();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const FormularioDrtScreen: React.FC<FormularioDrtScreenProps> = ({
  onVolver,
  proyectoId,
  fuentePlanos,
  archivosRepo,
  capturadorFotos,
}) => {
  const { usuario, token } = useAuthStore();
  const fuentePlanosEfectiva = useMemo<FuentePlanos | undefined>(() => {
    if (fuentePlanos) return fuentePlanos;
    if (!proyectoId) return undefined;
    const cliente = new MobileApiClient();
    return {
      obtener: (id) => cliente.listarPlanos(id, token || undefined),
      cache: new PlanosCacheRepository(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fuentePlanos, proyectoId, token]);
  const { planos, desactualizados: planosDesactualizados } = usePlanosProyecto(proyectoId, fuentePlanosEfectiva);
  const borrador = useBorradorStore((state) => state.borrador);
  const revisionRemota = useBorradorStore((state) => state.revisionRemota);
  const actualizarDrt = useBorradorStore((state) => state.actualizarDrt);
  const finalizarServicioDrt = useBorradorStore((state) => state.finalizarServicioDrt);
  const repoArchivos = useMemo(() => archivosRepo ?? new ArchivosLocalRepository(), [archivosRepo]);

  const [guardando, setGuardando] = useState(false);
  const [finalizado, setFinalizado] = useState(false);
  const [mensajeGuardado, setMensajeGuardado] = useState<string | null>(null);
  const [errorValidacion, setErrorValidacion] = useState<string | null>(null);

  // Inicializar estado del acta con datos guardados previamente o plantilla inicial
  const servicioIdInicial = borrador?.servicioId ?? '';

  const [acta, setActa] = useState<ActaServicioDrtBorrador>(() => {
    if (borrador?.datosDrt) {
      return borrador.datosDrt;
    }

    // Nada se completa por defecto: lo que el técnico no llena queda vacío y bloquea el cierre del acta.
    return {
      servicioId: servicioIdInicial,
      clienteRazonSocial: borrador?.clienteRazonSocial ?? '',
      sedeDireccion: borrador?.sedeNombre ?? '',
      fecha: fechaActualIso(),
      horaInicio: '',
      horaTermino: '',
      roedoresDetectados: [],
      resultadosRecomendaciones: '',
      observacionesCliente: '',
      firmas: {
        personalResponsableNombre: usuario ? `${usuario.nombres} ${usuario.apellidos}` : '',
        personalResponsableCargo: usuario?.cargo ?? '',
        clienteConformidadNombre: '',
        clienteConformidadCargo: '',
        fecha: fechaActualIso(),
        responsableNoDisponible: false,
      },
      planillaEstaciones: [],
      fotos: [],
    };
  });

  const [modalFirmaVisible, setModalFirmaVisible] = useState(false);

  // Detección de inspección cerrada / bloqueada para colaboración multi-técnico (§8.2, GAF-37)
  const estaBloqueada = !!borrador?.bloqueada || !!acta.cerradaEnRevision;
  const estaBloqueadaRef = useRef(estaBloqueada);
  estaBloqueadaRef.current = estaBloqueada;

  // Referencia mutable siempre actualizada para auto-guardado seguro
  const ultimaActaRef = useRef(acta);
  ultimaActaRef.current = acta;
  const montadoRef = useRef(true);
  const finalizandoRef = useRef(false);
  const finalizadoRef = useRef(false);
  const saltarAutoSaveRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardadoEnCursoRef = useRef<Promise<boolean> | null>(null);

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
    };
  }, [cancelarAutoGuardado]);

  // Reflejar fusiones remotas LWW o bloqueos externos en pantalla sin rearmar auto-guardado (§8.2, GAF-37)
  useEffect(() => {
    if (revisionRemota === 0) {
      return;
    }
    if (borrador?.servicioId === ultimaActaRef.current.servicioId && borrador.datosDrt) {
      cancelarAutoGuardado();
      saltarAutoSaveRef.current = true;
      setActa(borrador.datosDrt);
    }
  }, [revisionRemota, borrador, cancelarAutoGuardado]);

  useEffect(() => {
    if (estaBloqueada) {
      cancelarAutoGuardado();
      setModalFirmaVisible(false);
    }
  }, [estaBloqueada, cancelarAutoGuardado]);

  const usuarioId = usuario?.id;
  const tecnicoNombre = usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador';
  const tecnicoCargo = usuario?.cargo;

  const metaActualizacionEstacion = () => ({
    actualizadoEn: new Date().toISOString(),
    actualizadoPor: tecnicoNombre,
  });

  // Guarda el acta en SQLite. Devuelve false si no quedó en disco (el store expone el error).
  const guardarActa = useCallback(
    async (actaAGuardar: ActaServicioDrtBorrador): Promise<boolean> => {
      if (estaBloqueadaRef.current || finalizandoRef.current || finalizadoRef.current) {
        return false;
      }
      // Sin visita iniciada no hay a qué servicio asociar el acta: no se guarda bajo un id inventado.
      if (!actaAGuardar.servicioId) {
        return false;
      }
      const promesa = actualizarDrt(actaAGuardar, {
        usuarioId,
        clienteRazonSocial: actaAGuardar.clienteRazonSocial,
        sedeNombre: actaAGuardar.sedeDireccion,
        servicioTipo: 'DESRATIZACION_DRT',
        // Autoría del guardado para el trabajo colaborativo (§8.2, GAF-37).
        tecnicoId: usuarioId,
        tecnicoNombre,
        tecnicoCargo,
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
    [actualizarDrt, usuarioId, tecnicoNombre, tecnicoCargo],
  );

  // Auto-guardado en segundo plano en SQLite (debounced 2.5s) bajo la regla §2.4: Durable before visible
  useEffect(() => {
    if (saltarAutoSaveRef.current) {
      saltarAutoSaveRef.current = false;
      cancelarAutoGuardado();
      return;
    }
    if (estaBloqueada || finalizado || finalizandoRef.current || finalizadoRef.current) {
      cancelarAutoGuardado();
      return;
    }

    cancelarAutoGuardado();
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (estaBloqueadaRef.current || finalizandoRef.current || finalizadoRef.current) {
        return;
      }
      guardarActa(ultimaActaRef.current).then((ok) => {
        if (!montadoRef.current || estaBloqueadaRef.current || finalizandoRef.current || finalizadoRef.current) {
          return;
        }
        setMensajeGuardado(
          ok
            ? `Borrador guardado · ${horaActualIso()}`
            : 'No se pudo guardar en el teléfono. No cierre la app.',
        );
      });
    }, 2500);

    return cancelarAutoGuardado;
  }, [acta, estaBloqueada, finalizado, guardarActa, cancelarAutoGuardado]);

  // Manejador seguro para regresar: espera a que el acta quede en SQLite antes de desmontar
  const handleVolver = useCallback(async () => {
    cancelarAutoGuardado();
    if (estaBloqueadaRef.current || finalizadoRef.current) {
      onVolver();
      return;
    }
    if (finalizandoRef.current) {
      return;
    }
    const ok = await guardarActa(ultimaActaRef.current);
    if (!ok) {
      Alert.alert(
        'No se pudo guardar',
        'El acta no quedó guardada en el teléfono. Si sale ahora puede perder los últimos cambios.',
        [
          { text: 'Permanecer', style: 'cancel' },
          { text: 'Salir de todos modos', style: 'destructive', onPress: onVolver },
        ],
      );
      return;
    }
    onVolver();
  }, [cancelarAutoGuardado, estaBloqueada, guardarActa, onVolver]);

  // Interceptar botón atrás de hardware en Android (y navegación por gestos)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleVolver();
      return true;
    });
    return () => sub.remove();
  }, [handleVolver]);

  // Resumen en vivo de estaciones de la planilla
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

  // Sincronizar automáticamente conteos de cebos si el técnico usa la planilla
  const actualizarConteoDesdePlanilla = () => {
    if (estaBloqueadaRef.current) return;
    setActa((prev) => ({
      ...prev,
      cebosConsumidos: metricasEstaciones.conConsumo,
      cebosRepuestos: metricasEstaciones.conConsumo,
    }));
  };

  const handleGuardarBorradorManual = async () => {
    if (estaBloqueadaRef.current) {
      Alert.alert(
        'Inspección cerrada',
        'Esta inspección ya fue finalizada y enviada a revisión. Está en modo de solo lectura.',
      );
      return;
    }
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }
    try {
      cancelarAutoGuardado();
      setGuardando(true);
      setErrorValidacion(null);
      const ok = await guardarActa(acta);
      if (!ok) {
        throw new Error('No se pudo guardar el acta');
      }
      const hora = horaActualIso();
      setMensajeGuardado(`Borrador guardado · ${hora}`);
    } catch {
      Alert.alert('Error al guardar', 'No se pudo guardar el borrador en el teléfono. Intente de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  const handleFinalizarServicio = async () => {
    if (estaBloqueadaRef.current) {
      Alert.alert(
        'Inspección ya cerrada',
        'Esta inspección ya fue finalizada previamente y enviada a revisión.',
      );
      return;
    }
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }

    // 1-3. Qué falta (esquema, estaciones, conformidad y firma), dicho con nombres claros y llevando al técnico
    // al primer dato pendiente (GAF-117).
    const pendientes = calcularFaltantes(acta);
    const resultado = ActaServicioDrtSchema.safeParse(acta);
    if (pendientes.length > 0 || !resultado.success) {
      setIntentoFinalizar(true);
      setErrorValidacion(null);
      const primera = pendientes.find((f) => f.seccion !== null);
      if (primera && primera.seccion !== null) {
        const conPendientes = pendientes.map((f) => f.seccion).filter((n): n is number => n !== null);
        setSeccionesAbiertas((prev) => {
          const nuevo = { ...prev };
          conPendientes.forEach((n) => {
            nuevo[n] = true;
          });
          return nuevo;
        });
        const estacion = /^estacion\.(\d+)$/.exec(primera.campo);
        irASeccion(primera.seccion, estacion ? Number(estacion[1]) : undefined);
        Alert.alert(
          pendientes.length === 1 ? 'Falta 1 dato' : `Faltan ${pendientes.length} datos`,
          `Le llevamos al primero: ${primera.etiqueta} (sección ${primera.seccion}, ${NOMBRE_SECCION[primera.seccion] ?? ''}). Lo pendiente está marcado en rojo.`,
        );
      } else {
        setErrorValidacion('El acta tiene datos que no cumplen las reglas del formulario. Revise las secciones marcadas.');
        Alert.alert('Formulario incompleto', 'Hay datos del acta que revisar antes de finalizar.');
      }
      return;
    }

    // 4. Validar tamaño de fotos (Decisión C15: <= 1 MB por foto)
    for (const foto of acta.fotos || []) {
      if (foto.tamanoBytes > MAX_TAMANO_FOTO_BYTES) {
        setErrorValidacion(
          `La foto ${foto.nombre} supera 1 MB (${Math.round(foto.tamanoBytes / 1024)} KB). Elimínela o tome una más liviana.`,
        );
        Alert.alert('Foto demasiado grande', `La foto ${foto.nombre} supera el tamaño máximo de 1 MB.`);
        return;
      }
    }

    // 5. Verificar sesión válida con UUID de técnico antes de encolar en sync_outbox
    const actorIdCheck = OperacionSyncSchema.shape.actorId.safeParse(usuario?.id);
    if (!actorIdCheck.success) {
      Alert.alert(
        'Sesión de técnico requerida',
        'No se pudo identificar al técnico autenticado. Vuelva a iniciar sesión e intente de nuevo.',
      );
      return;
    }
    const userId = actorIdCheck.data;

    Alert.alert(
      'Finalizar servicio',
      '¿Confirma que desea cerrar el acta de servicio DRT? Quedará guardada en el teléfono y se enviará sola cuando haya conexión.',
      [
        { text: 'Revisar', style: 'cancel' },
        {
          text: 'Finalizar servicio',
          style: 'default',
          onPress: async () => {
            if (estaBloqueadaRef.current || finalizandoRef.current || finalizadoRef.current) {
              return;
            }
            finalizandoRef.current = true;
            cancelarAutoGuardado();
            setGuardando(true);
            try {
              if (guardadoEnCursoRef.current) {
                await guardadoEnCursoRef.current;
              }
              const actaParaCierre: ActaServicioDrt = {
                ...resultado.data,
                cerradaEnRevision: true,
                cerradoPor: tecnicoNombre,
                actualizadoEn: new Date().toISOString(),
                actualizadoPor: tecnicoNombre,
              };
              const res = await finalizarServicioDrt(actaParaCierre, userId, {
                encolarEstacionesIndividuales: true,
              });
              finalizadoRef.current = true;
              setFinalizado(true);
              setGuardando(false);
              Alert.alert(
                'Servicio finalizado',
                'El acta quedó cerrada y guardada en este teléfono. Se enviará sola cuando haya conexión; verá su estado en la agenda.',
                [{ text: 'OK', onPress: onVolver }],
              );
            } catch (err: unknown) {
              finalizandoRef.current = false;
              setGuardando(false);
              const mensaje =
                err instanceof Error ? err.message : 'Ocurrió un error al guardar el servicio.';
              Alert.alert('Error al finalizar', mensaje);
            }
          },
        },
      ],
    );
  };

  // Manejador de firma capturada o ausencia de responsable (§13, GAF-36)
  // Persiste la firma de forma durable en filesystem + files_local + sync_outbox antes de actualizar UI (§2.4, §13.2).
  const handleGuardarFirmaModal = async (resultado: ResultadoFirma) => {
    if (estaBloqueadaRef.current) {
      return;
    }
    const actaActual = ultimaActaRef.current;
    const firmaArchivoPrevioId = actaActual.firmas.firmaArchivoId;

    if (resultado.responsableNoDisponible) {
      if (firmaArchivoPrevioId) {
        try {
          await repoArchivos.eliminar(firmaArchivoPrevioId);
        } catch {
          // Mantener el flujo de ausencia si el archivo anterior ya no existía.
        }
      }
      setActa((prev) => ({
        ...prev,
        firmas: {
          ...prev.firmas,
          firmaDigitalBase64: undefined,
          firmaArchivoId: undefined,
          firmaRutaLocalRelativa: undefined,
          responsableNoDisponible: true,
          motivoNoDisponible: resultado.motivoNoDisponible,
          clienteConformidadNombre:
            prev.firmas.clienteConformidadNombre || 'Responsable No Disponible',
          clienteConformidadCargo: prev.firmas.clienteConformidadCargo || 'N/A',
        },
      }));
      return;
    }

    if (!resultado.firmaBase64) {
      return;
    }

    try {
      const firmaGuardada = await repoArchivos.guardarFirma({
        inspectionId: actaActual.servicioId,
        firmaBase64: resultado.firmaBase64,
        firmanteNombre: actaActual.firmas.clienteConformidadNombre,
        firmanteCargo: actaActual.firmas.clienteConformidadCargo,
        actorId: usuario?.id,
      });

      if (firmaArchivoPrevioId && firmaArchivoPrevioId !== firmaGuardada.file_id) {
        try {
          await repoArchivos.eliminar(firmaArchivoPrevioId);
        } catch {
          // El archivo nuevo ya quedó durable en disco y SQLite.
        }
      }

      setActa((prev) => ({
        ...prev,
        firmas: {
          ...prev.firmas,
          // §13.2: no duplicar Base64 operativo en JSON de SQLite/sync; referenciar el archivo local durable.
          firmaDigitalBase64: undefined,
          firmaArchivoId: firmaGuardada.file_id,
          firmaRutaLocalRelativa: firmaGuardada.local_path_relative,
          responsableNoDisponible: false,
          motivoNoDisponible: undefined,
        },
      }));
    } catch (err: unknown) {
      const mensaje =
        err instanceof Error ? err.message : 'No se pudo guardar la firma en el dispositivo.';
      Alert.alert('Error al guardar firma', mensaje);
      throw err;
    }
  };

  // Mutadores de campos
  const actualizarCampoActa = (updater: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
    if (estaBloqueadaRef.current) return;
    setActa(updater);
  };

  const toggleEspecieRoedor = (esp: EspecieRoedorDrt) => {
    if (estaBloqueadaRef.current) return;
    setActa((prev) => {
      const yaExiste = prev.roedoresDetectados.includes(esp);
      return {
        ...prev,
        roedoresDetectados: yaExiste
          ? prev.roedoresDetectados.filter((e) => e !== esp)
          : [...prev.roedoresDetectados, esp],
      };
    });
  };

  // Mutadores de primera visita y planilla §5.1 (con marca temporal y autor para LWW §8.2)
  const handleTogglePrimeraVisita = (esPrimera: boolean) => {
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
        actividad: esPrimera ? 'INSTALACION' : (prev.actividad === 'INSTALACION' ? 'MONITOREO' : prev.actividad),
        planillaEstaciones: estacionesActualizadas,
      };
    });
  };

  const handleCopiarCeboATodas = () => {
    if (estaBloqueadaRef.current) return;
    if (acta.planillaEstaciones.length === 0) return;
    const ref = acta.planillaEstaciones[0];
    const tipoCebo = ref.tipoCebo || acta.tipoCebo;
    // Solo se replica lo que el técnico ya declaró en la primera estación: no se completa nada por defecto.
    if (!tipoCebo || !ref.cantidadGramos || !ref.lote?.trim() || !ref.vencimiento) {
      Alert.alert(
        'Complete la primera estación',
        'Indique tipo de cebo, gramos, lote y vencimiento de la primera estación antes de replicarlos a las demás.',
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
      `Se aplicó la formulación (${LABELS_CEBO[cebo.tipoCebo as TipoCeboDrt] ?? cebo.tipoCebo}, ${cebo.cantidadGramos} g, lote ${cebo.lote}, venc. ${cebo.vencimiento}) a todas las estaciones.`,
    );
  };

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

  const cambiarConsumoPorcentaje = (numero: number, huboConsumo: boolean, porcentaje?: PorcentajeConsumo) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((est) =>
        est.numero === numero ? actualizarConsumoEstacion(est, huboConsumo, porcentaje, meta) : est,
      ),
    }));
  };

  // Texto que el técnico escribe en cada coordenada; la posición solo se guarda cuando están las dos (no se inventan ceros).
  const [posicionTexto, setPosicionTexto] = useState<Record<number, { x?: string; y?: string }>>({});

  const textoPosicion = (est: ItemEstacionPlanilla, eje: 'x' | 'y'): string =>
    posicionTexto[est.numero]?.[eje] ?? textoNumero(est.posicion?.[eje]);

  const cambiarPosicionEstacion = (est: ItemEstacionPlanilla, eje: 'x' | 'y', texto: string) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    const escrito = { ...posicionTexto[est.numero], [eje]: texto };
    setPosicionTexto((prev) => ({ ...prev, [est.numero]: escrito }));
    const x = numeroOVacio(escrito.x ?? textoNumero(est.posicion?.x));
    const y = numeroOVacio(escrito.y ?? textoNumero(est.posicion?.y));
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((e) => {
        if (e.numero !== est.numero) return e;
        const { posicion: _anterior, ...resto } = e;
        return x !== undefined && y !== undefined ? { ...resto, posicion: { x, y }, ...meta } : { ...resto, ...meta };
      }),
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
        est.numero === numero ? actualizarEstadoFisicoEstacion(est, estadoFisico, undefined, meta) : est,
      ),
    }));
  };

  /** Elegir de nuevo el mismo plano lo quita: la estación puede quedar sin plano, nada se asigna solo. */
  const cambiarPlanoEstacion = (est: ItemEstacionPlanilla, planoId: string | undefined) => {
    if (estaBloqueadaRef.current) return;
    const meta = metaActualizacionEstacion();
    setActa((prev) => ({
      ...prev,
      planillaEstaciones: prev.planillaEstaciones.map((e) => {
        if (e.numero !== est.numero) return e;
        const { planoId: _anterior, ...resto } = e;
        return planoId ? { ...resto, planoId, ...meta } : { ...resto, ...meta };
      }),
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

  const agregarEstaciones = (cantidad = 1) => {
    if (estaBloqueadaRef.current) return;
    const ultima = ultimaActaRef.current.planillaEstaciones;
    setEstacionSeleccionada((ultima.length > 0 ? ultima[ultima.length - 1].numero : 0) + 1);
    const meta = metaActualizacionEstacion();
    setActa((prev) => {
      const actuales = [...prev.planillaEstaciones];
      const ultimoNumero = actuales.length > 0 ? actuales[actuales.length - 1].numero : 0;
      const ref = actuales[0];
      const nuevas: ItemEstacionPlanilla[] = [];
      for (let i = 1; i <= cantidad; i++) {
        nuevas.push(
          crearEstacionDrt(ultimoNumero + i, {
            esInstalacion: !!prev.primeraVisita,
            ...meta,
          }),
        );
      }
      return {
        ...prev,
        planillaEstaciones: [...actuales, ...nuevas],
      };
    });
  };

  // Acciones de la estación con identidad estable: la tarjeta memoizada no se redibuja por cambios ajenos.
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
    cambiarPosicion: cambiarPosicionEstacion,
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
      cambiarPosicion: (est, eje, t) => accionesRef.current?.cambiarPosicion(est, eje, t),
    }),
    [],
  );

  // ---- Faltantes, secciones plegables y tablero de estaciones (GAF-117, GAF-119)
  const [intentoFinalizar, setIntentoFinalizar] = useState(false);
  const [seccionesAbiertas, setSeccionesAbiertas] = useState<Record<number, boolean>>({ 1: true });
  const [estacionSeleccionada, setEstacionSeleccionada] = useState<number | null>(null);
  const [cantidadAgregar, setCantidadAgregar] = useState(1);
  const scrollRef = useRef<ScrollView>(null);
  const tarjetaEstacionRef = useRef<View>(null);
  const posicionesSeccion = useRef<Record<number, number>>({});

  const faltantes = useMemo(() => calcularFaltantes(acta), [acta]);
  // Mientras el técnico no intente finalizar no se le marca nada en rojo: el formulario nuevo está vacío a propósito.
  const faltantesVisibles = useMemo(() => (intentoFinalizar ? faltantes : []), [intentoFinalizar, faltantes]);
  const pendientesPorSeccion = useMemo(() => contarPorSeccion(faltantesVisibles), [faltantesVisibles]);

  // Datos que faltan por estación (siempre, no solo tras intentar finalizar: el tablero marca las incompletas).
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
    () => faltantesVisibles.filter((f) => f.campo === `estacion.${estacionSeleccionada}`).map((f) => f.mensaje),
    [faltantesVisibles, estacionSeleccionada],
  );
  const resumenEstaciones = useMemo<ResumenEstaciones>(
    () => ({
      total: metricasEstaciones.total,
      intactas: metricasEstaciones.sinActividad,
      conConsumo: metricasEstaciones.conConsumo,
      sinAcceso: metricasEstaciones.sinAcceso,
      extraviadas: metricasEstaciones.extraviada,
      incompletas: faltantesPorEstacion.size,
    }),
    [metricasEstaciones, faltantesPorEstacion],
  );

  // Estación elegida por defecto: la primera incompleta (o la primera). Si la elegida deja de existir, se vuelve a elegir.
  useEffect(() => {
    const lista = acta.planillaEstaciones;
    if (lista.length === 0) {
      if (estacionSeleccionada !== null) setEstacionSeleccionada(null);
      return;
    }
    if (estacionSeleccionada === null || !lista.some((e) => e.numero === estacionSeleccionada)) {
      setEstacionSeleccionada((lista.find((e) => faltantesPorEstacion.has(e.numero)) ?? lista[0]).numero);
    }
  }, [acta.planillaEstaciones, estacionSeleccionada, faltantesPorEstacion]);

  // Lleva la tarjeta de la estación elegida al borde superior de la pantalla (el tablero puede ser largo).
  const desplazarATarjetaEstacion = useCallback(() => {
    setTimeout(() => {
      try {
        const interior = scrollRef.current?.getInnerViewNode();
        const tarjeta = tarjetaEstacionRef.current;
        if (!interior || !tarjeta) return;
        tarjeta.measureLayout(
          interior,
          (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }),
          () => undefined,
        );
      } catch {
        // Sin medida disponible la estación queda elegida igual; solo no se desplaza la pantalla.
      }
    }, 80);
  }, []);

  const seleccionarEstacion = useCallback(
    (numero: number) => {
      setEstacionSeleccionada(numero);
      desplazarATarjetaEstacion();
    },
    [desplazarATarjetaEstacion],
  );
  const errorDe = (campo: string): string | null => faltantesVisibles.find((f) => f.campo === campo)?.mensaje ?? null;

  const alternarSeccion = (n: number) => setSeccionesAbiertas((prev) => ({ ...prev, [n]: !prev[n] }));

  const irASeccion = (n: number, estacion?: number) => {
    setSeccionesAbiertas((prev) => ({ ...prev, [n]: true }));
    if (estacion !== undefined) {
      seleccionarEstacion(estacion);
      return;
    }
    const y = posicionesSeccion.current[n];
    if (y !== undefined) {
      setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }), 60);
    }
  };

  const irAlSiguienteFaltante = () => {
    const f = faltantes.find((x) => x.seccion !== null);
    if (!f || f.seccion === null) return;
    const estacion = /^estacion\.(\d+)$/.exec(f.campo);
    irASeccion(f.seccion, estacion ? Number(estacion[1]) : undefined);
  };

  const resumenSeccion = (n: number): string | undefined => {
    switch (n) {
      case 1: {
        const horas = `${acta.horaInicio || '--:--'} a ${acta.horaTermino || '--:--'}`;
        return `${fechaLegible(acta.fecha) || 'Sin fecha'} · ${horas}`;
      }
      case 2:
        return acta.actividad ? LABELS_ACTIVIDAD[acta.actividad] : 'Sin elegir';
      case 3:
        return acta.tipoCebo ? LABELS_CEBO[acta.tipoCebo] : 'Sin elegir';
      case 4:
        return acta.tipoTrampa ? LABELS_TRAMPA[acta.tipoTrampa] : 'Sin elegir';
      case 5:
        return acta.roedoresDetectados.length > 0 ? `${acta.roedoresDetectados.length} especie(s)` : 'Ninguna marcada';
      case 7:
        return acta.firmas.responsableNoDisponible
          ? 'Responsable no disponible'
          : acta.firmas.firmaArchivoId || acta.firmas.firmaDigitalBase64
            ? 'Firmada'
            : 'Sin firma';
      case 8:
        return `${acta.planillaEstaciones.length} estación(es)`;
      default:
        return undefined;
    }
  };

  /** Lista, dentro de la sección, lo que le falta (solo después de intentar finalizar). */
  const faltantesDeSeccion = (n: number) => {
    const lista = faltantesVisibles.filter((f) => f.seccion === n && !f.campo.startsWith('estacion.'));
    if (lista.length === 0) return null;
    return (
      <View testID={`faltantes-seccion-${n}`} style={styles.listaFaltantes}>
        {lista.map((f) => (
          <Text key={`${f.campo}-${f.mensaje}`} style={styles.textoErrorCampo}>
            • {f.etiqueta}: {f.mensaje}
          </Text>
        ))}
      </View>
    );
  };

  const seccionProps = (n: number) => ({
    testID: `seccion-${n}`,
    abierta: !!seccionesAbiertas[n],
    onAlternar: () => alternarSeccion(n),
    pendientes: intentoFinalizar ? (pendientesPorSeccion[n] ?? 0) : undefined,
    resumen: resumenSeccion(n),
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      posicionesSeccion.current[n] = e.nativeEvent.layout.y;
    },
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />

      {/* Cabecera Técnica */}
      <View style={styles.cabeceraBar}>
        <TouchableOpacity
          testID="boton-volver-drt"
          style={styles.botonVolver}
          onPress={handleVolver}
          accessibilityRole="button"
          accessibilityLabel="Volver a la agenda"
        >
          <Text style={styles.textoBotonVolver}>Volver</Text>
        </TouchableOpacity>
        <View style={styles.cabeceraCentro}>
          <Text style={styles.cabeceraTitulo}>Acta de servicio DRT</Text>
          <Text style={styles.cabeceraSubtitulo}>Control de roedores</Text>
        </View>
      </View>

      <BarraSincronizacion />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContenido}
          keyboardShouldPersistTaps="handled"
        >
          {/* Alerta de Inspección Bloqueada / Cerrada para Colaboración (§8.2, GAF-37) */}
          {estaBloqueada ? (
            <View style={styles.alertaBloqueo}>
              <Text style={styles.alertaBloqueoTitulo}>Inspección cerrada y en revisión</Text>
              <Text style={styles.alertaBloqueoTexto}>
                Esta inspección fue concluida por {acta.cerradoPor || borrador?.guardadoPor?.nombre || 'otro operador'} y enviada a revisión. El formulario está en modo de solo lectura.
              </Text>
            </View>
          ) : null}

          {/* Banner Informativo de Borrador Colaborativo con Técnico y Hora (§8.2) */}
          <View testID="banner-borrador-info" style={styles.bannerBorradorInfo}>
            <Text style={styles.textoBorradorInfo}>
              {formatearDetalleBorrador(
                borrador?.actualizadoEn || acta.actualizadoEn,
                borrador?.guardadoPor?.nombre || acta.actualizadoPor || (usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador'),
              )}
            </Text>
          </View>

          {errorValidacion ? (
            <AlertBanner tipo="error" mensaje={errorValidacion} style={styles.alertaError} />
          ) : null}

          {/* 1. DATOS GENERALES */}
          <SeccionPlegable titulo="1. Datos generales del servicio" {...seccionProps(1)}>
            {faltantesDeSeccion(1)}
            <Text style={styles.campoEtiqueta}>Cliente / razón social:</Text>
            <TextInput
              testID="input-cliente-razon-social"
              style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('clienteRazonSocial') ? styles.inputConError : null]}
              editable={!estaBloqueada}
              value={acta.clienteRazonSocial}
              onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, clienteRazonSocial: t }))}
              placeholder="Razón social"
              placeholderTextColor={TOKENS.placeholder}
            />

            <Text style={styles.campoEtiqueta}>Dirección / sede:</Text>
            <TextInput
              testID="input-sede-direccion"
              style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('sedeDireccion') ? styles.inputConError : null]}
              editable={!estaBloqueada}
              value={acta.sedeDireccion}
              onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, sedeDireccion: t }))}
              placeholder="Dirección del establecimiento"
              placeholderTextColor={TOKENS.placeholder}
            />

            <SelectorFecha
              testID="selector-fecha"
              label="Fecha del servicio"
              valor={acta.fecha}
              deshabilitado={estaBloqueada}
              error={errorDe('fecha')}
              onCambio={(f) => actualizarCampoActa((p) => ({ ...p, fecha: f }))}
            />

            <Text style={styles.campoEtiqueta}>Área tratada (m²):</Text>
            <CampoDecimal
              testID="input-area-tratada"
              style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('areaTratadaM2') ? styles.inputConError : null]}
              editable={!estaBloqueada}
              valor={acta.areaTratadaM2}
              onCambio={(n) => actualizarCampoActa((p) => ({ ...p, areaTratadaM2: n }))}
              placeholder="Ej. 1200"
              placeholderTextColor={TOKENS.placeholder}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <SelectorHora
              testID="selector-hora-inicio"
              label="Hora de inicio"
              valor={acta.horaInicio}
              deshabilitado={estaBloqueada}
              error={errorDe('horaInicio')}
              onCambio={(h) => actualizarCampoActa((p) => ({ ...p, horaInicio: h }))}
            />
              </View>
              <View style={{ flex: 1 }}>
                <SelectorHora
              testID="selector-hora-termino"
              label="Hora de término"
              valor={acta.horaTermino}
              deshabilitado={estaBloqueada}
              error={errorDe('horaTermino')}
              onCambio={(h) => actualizarCampoActa((p) => ({ ...p, horaTermino: h }))}
            />
              </View>
            </View>
          </SeccionPlegable>

          {/* 2. ACTIVIDAD */}
          <SeccionPlegable titulo="2. Actividad realizada" {...seccionProps(2)}>
            {faltantesDeSeccion(2)}
            <View style={styles.chipsContenedor}>
              {ActividadDrtSchema.options.map((act) => {
                const seleccionado = acta.actividad === act;
                return (
                  <TouchableOpacity
                    key={`act-${act}`}
                    testID={`chip-actividad-${act}`}
                    disabled={estaBloqueada}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: seleccionado, disabled: estaBloqueada }}
                    style={[styles.chip, seleccionado && styles.chipActivo, estaBloqueada && styles.controlBloqueado]}
                    onPress={() => actualizarCampoActa((p) => ({ ...p, actividad: act }))}
                  >
                    <Text style={[styles.chipTexto, seleccionado && styles.chipTextoActivo]}>
                      {LABELS_ACTIVIDAD[act]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </SeccionPlegable>

          {/* 3. CEBOS QUÍMICOS */}
          <SeccionPlegable titulo="3. Cebos raticidas empleados" {...seccionProps(3)}>
            {faltantesDeSeccion(3)}
            <Text style={styles.campoEtiqueta}>Formulación de cebo:</Text>
            <View style={styles.chipsContenedor}>
              {TipoCeboDrtSchema.options.map((tc) => {
                const seleccionado = acta.tipoCebo === tc;
                return (
                  <TouchableOpacity
                    key={`cebo-${tc}`}
                    disabled={estaBloqueada}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: seleccionado, disabled: estaBloqueada }}
                    style={[styles.chip, seleccionado && styles.chipActivo, estaBloqueada && styles.controlBloqueado]}
                    onPress={() => actualizarCampoActa((p) => ({ ...p, tipoCebo: tc }))}
                  >
                    <Text style={[styles.chipTexto, seleccionado && styles.chipTextoActivo]}>
                      {LABELS_CEBO[tc]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.filaTresInputs}>
              <View style={styles.columnaTres}>
                <Text style={styles.campoEtiqueta}>Instalados:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('cebosInstalados') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={textoNumero(acta.cebosInstalados)}
                  keyboardType="number-pad"
                  onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, cebosInstalados: enteroOVacio(t) }))}
                />
              </View>
              <View style={styles.columnaTres}>
                <Text style={styles.campoEtiqueta}>Consumidos:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('cebosConsumidos') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={textoNumero(acta.cebosConsumidos)}
                  keyboardType="number-pad"
                  onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, cebosConsumidos: enteroOVacio(t) }))}
                />
              </View>
              <View style={styles.columnaTres}>
                <Text style={styles.campoEtiqueta}>Repuestos:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('cebosRepuestos') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={textoNumero(acta.cebosRepuestos)}
                  keyboardType="number-pad"
                  onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, cebosRepuestos: enteroOVacio(t) }))}
                />
              </View>
            </View>
            {metricasEstaciones.conConsumo > 0 ? (
              <TouchableOpacity
                style={[styles.botonAutoSuma, estaBloqueada && styles.controlBloqueado]}
                disabled={estaBloqueada}
                accessibilityRole="button"
                accessibilityLabel="Actualizar conteo de cebos con la suma de la planilla"
                onPress={actualizarConteoDesdePlanilla}
              >
                <Text style={styles.textoAutoSuma}>
                  Actualizar con suma de planilla ({metricasEstaciones.conConsumo} consumos / {metricasEstaciones.totalConsumoGramos} g)
                </Text>
              </TouchableOpacity>
            ) : null}
          </SeccionPlegable>

          {/* 4. TRAMPAS FÍSICAS */}
          <SeccionPlegable titulo="4. Trampas mecánicas y captura" {...seccionProps(4)}>
            {faltantesDeSeccion(4)}
            <Text style={styles.campoEtiqueta}>Tipo de trampa:</Text>
            <View style={styles.chipsContenedor}>
              {TipoTrampaDrtSchema.options.map((tt) => {
                const seleccionado = acta.tipoTrampa === tt;
                return (
                  <TouchableOpacity
                    key={`trampa-${tt}`}
                    disabled={estaBloqueada}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: seleccionado, disabled: estaBloqueada }}
                    style={[styles.chip, seleccionado && styles.chipActivo, estaBloqueada && styles.controlBloqueado]}
                    onPress={() => actualizarCampoActa((p) => ({ ...p, tipoTrampa: tt }))}
                  >
                    <Text style={[styles.chipTexto, seleccionado && styles.chipTextoActivo]}>
                      {LABELS_TRAMPA[tt]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Trampas instaladas:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('trampasInstaladas') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={textoNumero(acta.trampasInstaladas)}
                  keyboardType="number-pad"
                  onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, trampasInstaladas: enteroOVacio(t) }))}
                />
              </View>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Trampas activadas:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('trampasActivadas') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={textoNumero(acta.trampasActivadas)}
                  keyboardType="number-pad"
                  onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, trampasActivadas: enteroOVacio(t) }))}
                />
              </View>
            </View>
          </SeccionPlegable>

          {/* 5. ESPECIES DE ROEDORES */}
          <SeccionPlegable titulo="5. Especies de roedores detectadas" {...seccionProps(5)}>
            {faltantesDeSeccion(5)}
            <Text style={styles.instruccionTexto}>Seleccione las especies identificadas durante la inspección:</Text>
            <View style={styles.chipsContenedor}>
              {EspecieRoedorDrtSchema.options.map((esp) => {
                const marcada = acta.roedoresDetectados.includes(esp);
                return (
                  <TouchableOpacity
                    key={`esp-${esp}`}
                    disabled={estaBloqueada}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: marcada, disabled: estaBloqueada }}
                    style={[styles.chip, marcada && styles.chipActivo, estaBloqueada && styles.controlBloqueado]}
                    onPress={() => toggleEspecieRoedor(esp)}
                  >
                    <Text style={[styles.chipTexto, marcada && styles.chipTextoActivo]}>
                      {marcada ? '✓ ' : '+ '}
                      {LABELS_ROEDOR[esp]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </SeccionPlegable>

          {/* 6. RESULTADOS Y OBSERVACIONES */}
          <SeccionPlegable titulo="6. Resultados, recomendaciones y observaciones" {...seccionProps(6)}>
            {faltantesDeSeccion(6)}
            <Text style={styles.campoEtiqueta}>Resultados y recomendaciones técnicas:</Text>
            <TextInput
              style={[styles.inputTexto, styles.inputArea, estaBloqueada && styles.inputBloqueado]}
              editable={!estaBloqueada}
              value={acta.resultadosRecomendaciones}
              multiline
              numberOfLines={3}
              onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, resultadosRecomendaciones: t }))}
              placeholder="Describa el estado del perímetro, hallazgos y medidas sanitarias..."
              placeholderTextColor={TOKENS.placeholder}
            />

            <Text style={styles.campoEtiqueta}>Observaciones del cliente:</Text>
            <TextInput
              style={[styles.inputTexto, styles.inputArea, estaBloqueada && styles.inputBloqueado]}
              editable={!estaBloqueada}
              value={acta.observacionesCliente}
              multiline
              numberOfLines={2}
              onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, observacionesCliente: t }))}
              placeholder="Comentarios adicionales del responsable de sede..."
              placeholderTextColor={TOKENS.placeholder}
            />
          </SeccionPlegable>

          {/* 7. FIRMAS Y CONFORMIDAD */}
          <SeccionPlegable titulo="7. Firmas y conformidad" {...seccionProps(7)}>
            {faltantesDeSeccion(7)}
            <Text style={styles.subseccionTitulo}>Personal responsable GAFER:</Text>
            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Nombre del técnico:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado]}
                  editable={!estaBloqueada}
                  value={acta.firmas.personalResponsableNombre}
                  onChangeText={(t) =>
                    actualizarCampoActa((p) => ({ ...p, firmas: { ...p.firmas, personalResponsableNombre: t } }))
                  }
                />
              </View>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Cargo:</Text>
                <TextInput
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado]}
                  editable={!estaBloqueada}
                  value={acta.firmas.personalResponsableCargo}
                  onChangeText={(t) =>
                    actualizarCampoActa((p) => ({ ...p, firmas: { ...p.firmas, personalResponsableCargo: t } }))
                  }
                />
              </View>
            </View>

            <Text style={styles.subseccionTitulo}>Conformidad del cliente:</Text>
            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Nombre del contacto:</Text>
                <TextInput
                  testID="input-cliente-conformidad-nombre"
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('firmas.clienteConformidadNombre') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={acta.firmas.clienteConformidadNombre}
                  placeholder="Persona que recibe"
                  placeholderTextColor={TOKENS.placeholder}
                  onChangeText={(t) =>
                    actualizarCampoActa((p) => ({ ...p, firmas: { ...p.firmas, clienteConformidadNombre: t } }))
                  }
                />
              </View>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Cargo del contacto:</Text>
                <TextInput
                  testID="input-cliente-conformidad-cargo"
                  style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('firmas.clienteConformidadCargo') ? styles.inputConError : null]}
                  editable={!estaBloqueada}
                  value={acta.firmas.clienteConformidadCargo}
                  placeholder="Cargo / área"
                  placeholderTextColor={TOKENS.placeholder}
                  onChangeText={(t) =>
                    actualizarCampoActa((p) => ({ ...p, firmas: { ...p.firmas, clienteConformidadCargo: t } }))
                  }
                />
              </View>
            </View>

            {/* Estado y Captura de Firma Digital del Cliente (§13, GAF-36) */}
            <View style={styles.contenedorEstadoFirma}>
              {acta.firmas.responsableNoDisponible ? (
                <View style={styles.bannerFirmaAusente}>
                  <Text style={styles.textoFirmaAusente}>
                    Responsable no disponible: {acta.firmas.motivoNoDisponible || 'Sin motivo especificado'}
                  </Text>
                </View>
              ) : acta.firmas.firmaArchivoId || acta.firmas.firmaDigitalBase64 ? (
                <View style={styles.bannerFirmaExitosa}>
                  <Text style={styles.textoFirmaExitosa}>
                    ✓ Firma manuscrita capturada en pantalla
                  </Text>
                </View>
              ) : (
                <View style={styles.bannerFirmaPendiente}>
                  <Text style={styles.textoFirmaPendiente}>
                    Pendiente de firma manuscrita en pantalla
                  </Text>
                </View>
              )}

              <TouchableOpacity
                testID="boton-abrir-firma"
                disabled={estaBloqueada}
                accessibilityRole="button"
                accessibilityLabel={
                  acta.firmas.firmaArchivoId ||
                  acta.firmas.firmaDigitalBase64 ||
                  acta.firmas.responsableNoDisponible
                    ? 'Modificar firma o ausencia del cliente'
                    : 'Capturar firma del cliente en pantalla'
                }
                style={[styles.botonAbrirFirma, estaBloqueada && styles.controlBloqueado]}
                onPress={() => {
                  if (!estaBloqueadaRef.current) {
                    setModalFirmaVisible(true);
                  }
                }}
              >
                <Text style={styles.textoBotonAbrirFirma}>
                  {acta.firmas.firmaArchivoId ||
                  acta.firmas.firmaDigitalBase64 ||
                  acta.firmas.responsableNoDisponible
                    ? 'Modificar firma o ausencia'
                    : 'Capturar firma del cliente en pantalla'}
                </Text>
              </TouchableOpacity>
            </View>
          </SeccionPlegable>

          {/* 8. PLANILLA INDIVIDUAL POR ESTACIÓN (§5.1, GAF-35) */}
          <SeccionPlegable titulo="8. Planilla por estación de control" {...seccionProps(8)}>
            {faltantesDeSeccion(8)}
            <View style={styles.panelAgregarEstaciones}>
              <Text style={styles.agregarEstacionesTitulo}>¿Cuántas estaciones desea agregar?</Text>
              <View style={styles.agregarEstacionesFila}>
                <ChipGroup
                  opciones={OPCIONES_CANTIDAD}
                  valor={String(cantidadAgregar) as CantidadTexto}
                  onCambio={(c) => setCantidadAgregar(Number(c))}
                  accesibleEtiqueta="Cantidad de estaciones a agregar"
                  testIDPrefix="cantidad-agregar"
                  deshabilitado={estaBloqueada}
                />
              </View>
              <TouchableOpacity
                testID="boton-agregar-estacion-1"
                disabled={estaBloqueada}
                accessibilityRole="button"
                style={[styles.botonAgregarEstacionGrande, estaBloqueada && styles.controlBloqueado]}
                onPress={() => agregarEstaciones(cantidadAgregar)}
              >
                <Text style={styles.textoBotonAgregarGrande}>
                  ＋ Agregar {cantidadAgregar === 1 ? '1 estación' : `${cantidadAgregar} estaciones`}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Selector de Primera Visita (Instalación Inicial) */}
            <View style={styles.contenedorPrimeraVisita}>
              <View style={styles.filaPrimeraVisita}>
                <Text style={styles.etiquetaPrimeraVisita}>Tipo de visita:</Text>
                <View style={styles.chipsContenedorCompacto}>
                  <TouchableOpacity
                    testID="chip-primera-visita-false"
                    disabled={estaBloqueada}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: !acta.primeraVisita, disabled: estaBloqueada }}
                    style={[
                      styles.chipCompacto,
                      !acta.primeraVisita && styles.chipCompactoActivoVerde,
                      estaBloqueada && styles.controlBloqueado,
                    ]}
                    onPress={() => handleTogglePrimeraVisita(false)}
                  >
                    <Text
                      style={[
                        styles.chipCompactoTexto,
                        !acta.primeraVisita && styles.chipCompactoTextoActivo,
                      ]}
                    >
                      Monitoreo / regular
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="chip-primera-visita-true"
                    disabled={estaBloqueada}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: !!acta.primeraVisita, disabled: estaBloqueada }}
                    style={[
                      styles.chipCompacto,
                      acta.primeraVisita && styles.chipCompactoActivoVerde,
                      estaBloqueada && styles.controlBloqueado,
                    ]}
                    onPress={() => handleTogglePrimeraVisita(true)}
                  >
                    <Text
                      style={[
                        styles.chipCompactoTexto,
                        acta.primeraVisita && styles.chipCompactoTextoActivo,
                      ]}
                    >
                      Primera visita (instalación)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {acta.primeraVisita ? (
                <View style={styles.bannerPrimeraVisita}>
                  <Text style={styles.bannerPrimeraVisitaTexto}>
                    Modo instalación inicial: se instalan estaciones y se registra cebo, lote, vencimiento y estado físico. No se evalúa consumo.
                  </Text>
                </View>
              ) : null}

              {/* Botón rápido para replicar cebo a todas las estaciones */}
              <TouchableOpacity
                disabled={estaBloqueada}
                accessibilityRole="button"
                accessibilityLabel="Replicar cebo, lote y vencimiento de la primera estación a todas"
                style={[styles.botonCopiarCebo, estaBloqueada && styles.controlBloqueado]}
                onPress={handleCopiarCeboATodas}
              >
                <Text style={styles.textoBotonCopiarCebo}>Replicar cebo, lote y vencimiento a todas</Text>
              </TouchableOpacity>
            </View>

            {/* Tablero: una casilla por estación; la elegida se edita debajo */}
            <TableroEstaciones
              estaciones={acta.planillaEstaciones}
              faltantesPorEstacion={faltantesPorEstacion}
              seleccionada={estacionSeleccionada}
              primeraVisita={!!acta.primeraVisita}
              resumen={resumenEstaciones}
              onSeleccionar={seleccionarEstacion}
            />
            {estacionActiva ? (
              <View ref={tarjetaEstacionRef} collapsable={false}>
                <EstacionCard
                  est={estacionActiva}
                  total={acta.planillaEstaciones.length}
                  anteriorNumero={vecinas.anterior}
                  siguienteNumero={vecinas.siguiente}
                  onSeleccionar={seleccionarEstacion}
                  bloqueada={estaBloqueada}
                  esPrimera={!!acta.primeraVisita || !!estacionActiva.esInstalacion}
                  faltantes={faltantesPorEstacion.get(estacionActiva.numero) ?? 0}
                  mensajes={mensajesEstacionActiva}
                  opcionesCebo={OPCIONES_CEBO}
                  planos={planos}
                  planosDesactualizados={planosDesactualizados}
                  textoX={textoPosicion(estacionActiva, 'x')}
                  textoY={textoPosicion(estacionActiva, 'y')}
                  acciones={accionesEstacion}
                />
              </View>
            ) : null}
          </SeccionPlegable>

          {/* 9. EVIDENCIAS FOTOGRÁFICAS (§13, C15) */}
          <GaleriaEvidenciasFotos
            inspectionId={acta.servicioId}
            fotos={acta.fotos || []}
            actorId={usuario?.id}
            archivosRepo={repoArchivos}
            capturador={capturadorFotos}
            soloLectura={estaBloqueada}
            onFotosChange={(fotosActualizadas) =>
              actualizarCampoActa((prev) => ({ ...prev, fotos: fotosActualizadas }))
            }
          />
        </ScrollView>

        {/* Barra de Acciones Fijas Inferiores (§8.2) */}
        <View style={styles.barraAccionesFija}>
          {intentoFinalizar && faltantes.length > 0 && !estaBloqueada ? (
            <TouchableOpacity
              testID="tira-faltantes"
              style={styles.tiraFaltantes}
              onPress={irAlSiguienteFaltante}
              accessibilityRole="button"
              accessibilityLabel="Ir al siguiente dato pendiente"
            >
              <Text style={styles.tiraFaltantesTexto}>
                {faltantes.length === 1 ? 'Falta 1 dato' : `Faltan ${faltantes.length} datos`} · Ir al siguiente ›
              </Text>
            </TouchableOpacity>
          ) : null}
          {mensajeGuardado && !estaBloqueada ? (
            <Text
              testID="confirmacion-borrador-guardado"
              style={styles.confirmacionGuardadoTexto}
              accessibilityLiveRegion="polite"
            >
              {mensajeGuardado}
            </Text>
          ) : null}
          {estaBloqueada ? (
            <View testID="banner-barra-bloqueada" style={styles.bannerBarraBloqueada}>
              <Text style={styles.textoBarraBloqueada}>
                Inspección enviada a revisión — solo lectura
              </Text>
            </View>
          ) : (
            <View style={styles.botonesBarraContenedor}>
              <Button
                testID="boton-guardar-borrador"
                titulo="Guardar borrador"
                onPress={handleGuardarBorradorManual}
                variante="secundario"
                deshabilitado={guardando || finalizado}
                style={styles.botonBarra}
              />
              <Button
                testID="boton-finalizar-drt"
                titulo="Finalizar servicio"
                onPress={handleFinalizarServicio}
                variante="primario"
                deshabilitado={guardando || finalizado}
                cargando={guardando}
                style={styles.botonBarra}
              />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Modal de Firma en Pantalla (§13, GAF-36) */}
      <FirmaPadModal
        visible={modalFirmaVisible && !estaBloqueada}
        onCerrar={() => setModalFirmaVisible(false)}
        onGuardar={handleGuardarFirmaModal}
        nombreContactoInicial={acta.firmas.clienteConformidadNombre}
        cargoContactoInicial={acta.firmas.clienteConformidadCargo}
        responsableNoDisponibleInicial={acta.firmas.responsableNoDisponible}
        motivoNoDisponibleInicial={acta.firmas.motivoNoDisponible}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.marca,
  },
  cabeceraBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.md,
    backgroundColor: TOKENS.marca,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
  },
  botonVolver: {
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: TOKENS.marcaBorde,
    borderRadius: TOKENS.radius,
  },
  textoBotonVolver: {
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
  },
  cabeceraCentro: {
    flex: 1,
    alignItems: 'flex-start',
  },
  cabeceraTitulo: {
    fontSize: TOKENS.fs.destacado,
    fontWeight: '800',
    color: TOKENS.marcaInk,
  },
  cabeceraSubtitulo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.marcaInkSoft,
  },
  scroll: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  scrollContenido: {
    padding: TOKENS.esp.lg,
    gap: TOKENS.esp.md,
  },
  alertaError: {
    marginBottom: TOKENS.esp.xs,
  },
  subseccionTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.ink,
    marginTop: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.xs,
  },
  instruccionTexto: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.sm,
  },
  campoEtiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.xs,
    marginTop: TOKENS.esp.sm,
  },
  pistaCampo: {
    fontSize: TOKENS.fs.nota,
    color: TOKENS.inkFaint,
    marginTop: TOKENS.esp.xs,
    marginBottom: TOKENS.esp.sm,
  },
  inputTexto: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  inputBloqueado: {
    backgroundColor: TOKENS.panel,
    color: TOKENS.inkFaint,
  },
  controlBloqueado: {
    opacity: 0.55,
  },
  inputArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  filaInputs: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  columnaInput: {
    flex: 1,
  },
  filaTresInputs: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  columnaTres: {
    flex: 1,
  },
  chipsContenedor: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
    marginTop: TOKENS.esp.xs,
    marginBottom: TOKENS.esp.sm,
  },
  chip: {
    minHeight: TOKENS.toque,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  chipActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  chipTexto: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  chipTextoActivo: {
    color: TOKENS.sobreColor,
  },
  botonAutoSuma: {
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: TOKENS.radius,
    marginTop: TOKENS.esp.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoAutoSuma: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.verde,
  },
  panelMetricasPlanilla: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    padding: TOKENS.esp.sm,
    borderRadius: TOKENS.radius,
    marginBottom: TOKENS.esp.sm,
  },
  metricasPlanillaTexto: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
  },
  metricaNegrita: {
    fontWeight: '800',
    color: TOKENS.ink,
  },
  filaEstacionCard: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
  },
  estacionHeader: {
    minHeight: TOKENS.toque,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: TOKENS.esp.xs,
  },
  estacionNumero: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  badgeEstado: {
    paddingHorizontal: TOKENS.esp.sm,
    paddingVertical: TOKENS.esp.xs,
    borderRadius: TOKENS.radius,
  },
  badgeEstadoTexto: {
    color: TOKENS.sobreColor,
    fontSize: TOKENS.fs.nota,
    fontWeight: '800',
  },
  chipsContenedorCompacto: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  chipCompacto: {
    minHeight: TOKENS.toque,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  chipCompactoTexto: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '700',
    color: TOKENS.ink,
  },
  chipCompactoTextoActivo: {
    color: TOKENS.sobreColor,
  },
  chipCompactoActivoVerde: {
    backgroundColor: TOKENS.verde,
    borderColor: TOKENS.verde,
  },
  chipCompactoActivoNaranja: {
    backgroundColor: TOKENS.naranja,
    borderColor: TOKENS.naranja,
  },
  contenedorPrimeraVisita: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
    gap: TOKENS.esp.sm,
  },
  filaPrimeraVisita: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
  },
  etiquetaPrimeraVisita: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '800',
    color: TOKENS.ink,
  },
  bannerPrimeraVisita: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
  },
  bannerPrimeraVisitaTexto: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.verde,
    fontWeight: '600',
  },
  botonCopiarCebo: {
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.infoInk,
    borderColor: TOKENS.info,
    borderWidth: 1,
    borderRadius: TOKENS.radius,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoBotonCopiarCebo: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.info,
    fontWeight: '800',
  },
  contenedorConsumo: {
    marginTop: TOKENS.esp.xs,
  },
  seccionPorcentaje: {
    backgroundColor: TOKENS.naranjaInk,
    borderWidth: 1,
    borderColor: TOKENS.naranja,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    marginTop: TOKENS.esp.sm,
  },
  panelCalculoConsumo: {
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    borderWidth: 1,
    borderColor: TOKENS.naranja,
    marginTop: TOKENS.esp.xs,
  },
  textoCalculoConsumo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.naranja,
  },
  bannerPrimeraVisitaEstacion: {
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    marginTop: TOKENS.esp.sm,
  },
  bannerPrimeraVisitaEstacionTexto: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.verde,
    fontWeight: '600',
  },
  barraAccionesFija: {
    backgroundColor: TOKENS.panelRaised,
    borderTopWidth: 1,
    borderColor: TOKENS.ruleStrong,
    padding: TOKENS.esp.md,
    flexDirection: 'column',
    gap: TOKENS.esp.sm,
    shadowColor: TOKENS.ink,
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 8,
  },
  confirmacionGuardadoTexto: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.verde,
    textAlign: 'center',
  },
  listaFaltantes: { marginBottom: TOKENS.esp.sm },
  textoErrorCampo: { color: TOKENS.rojo, fontSize: TOKENS.fs.etiqueta, fontWeight: '600', marginTop: TOKENS.esp.xs },
  inputConError: { borderColor: TOKENS.rojo, borderWidth: 2 },
  panelAgregarEstaciones: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
  },
  agregarEstacionesTitulo: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.ink,
    marginBottom: TOKENS.esp.sm,
  },
  agregarEstacionesFila: { flexDirection: 'row', gap: TOKENS.esp.sm, marginBottom: TOKENS.esp.sm },
  botonAgregarEstacionGrande: {
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  textoBotonAgregarGrande: { color: TOKENS.marcaInk, fontWeight: '800', fontSize: TOKENS.fs.cuerpo },
  estacionFlecha: { fontSize: TOKENS.fs.nota, color: TOKENS.inkSoft, marginLeft: TOKENS.esp.sm },
  estacionOculta: { display: 'none' },
  tagEstacionOk: { color: TOKENS.verde, fontSize: TOKENS.fs.nota, fontWeight: '700', marginBottom: TOKENS.esp.xs },
  tagEstacionPendiente: { color: TOKENS.naranja, fontSize: TOKENS.fs.nota, fontWeight: '700', marginBottom: TOKENS.esp.xs },
  tiraFaltantes: {
    alignSelf: 'stretch',
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.rojoInk,
    borderWidth: 1,
    borderColor: TOKENS.rojo,
    borderRadius: TOKENS.radius,
  },
  tiraFaltantesTexto: { color: TOKENS.rojo, fontWeight: '800', fontSize: TOKENS.fs.etiqueta },
  botonBarra: {
    flex: 1,
    minHeight: TOKENS.toquePrincipal,
    height: TOKENS.toquePrincipal,
  },
  botonesBarraContenedor: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  contenedorEstadoFirma: {
    marginTop: TOKENS.esp.sm,
    gap: TOKENS.esp.sm,
  },
  bannerFirmaAusente: {
    backgroundColor: TOKENS.amarilloInk,
    borderWidth: 1,
    borderColor: TOKENS.amarillo,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
  },
  textoFirmaAusente: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.amarillo,
  },
  bannerFirmaExitosa: {
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
  },
  textoFirmaExitosa: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.verde,
  },
  bannerFirmaPendiente: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
  },
  textoFirmaPendiente: {
    fontSize: TOKENS.fs.etiqueta,
    fontWeight: '700',
    color: TOKENS.inkSoft,
  },
  botonAbrirFirma: {
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.info,
    borderRadius: TOKENS.radiusMd,
    paddingVertical: TOKENS.esp.md,
    paddingHorizontal: TOKENS.esp.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoBotonAbrirFirma: {
    color: TOKENS.sobreColor,
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '800',
  },
  alertaBloqueo: {
    backgroundColor: TOKENS.rojoInk,
    borderWidth: 1,
    borderColor: TOKENS.rojo,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
  },
  alertaBloqueoTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    fontWeight: '900',
    color: TOKENS.rojo,
    marginBottom: TOKENS.esp.xs,
  },
  alertaBloqueoTexto: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.rojoBorde,
    lineHeight: 19,
  },
  bannerBorradorInfo: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    marginBottom: TOKENS.esp.xs,
  },
  textoBorradorInfo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
    fontWeight: '700',
  },
  bannerBarraBloqueada: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ruleStrong,
    borderWidth: 1,
    borderRadius: TOKENS.radiusMd,
    paddingVertical: TOKENS.esp.md,
    alignItems: 'center',
  },
  textoBarraBloqueada: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
    fontWeight: '800',
  },
});
