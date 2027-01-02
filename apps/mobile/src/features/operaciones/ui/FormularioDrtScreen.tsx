import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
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
  EspecieRoedorDrt,
  OperacionSyncSchema,
} from '@gafer/contracts';
import { MAX_TAMANO_FOTO_BYTES } from '../model/fotos-compresion';
import { conCamposMapa } from '../model/estaciones-drt';
import { formatearDetalleBorrador } from '../model/trabajo-colaborativo';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { CapturadorFotosPort } from '../model/captura-fotos';
import { FirmaPadModal, ResultadoFirma } from './FirmaPadModal';
import { GaleriaEvidenciasFotos } from './GaleriaEvidenciasFotos';
import { BarraSincronizacion } from './BarraSincronizacion';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useBorradorStore } from '../model/use-borrador-store';
import { Button, AlertBanner, ScreenHeader, SelectorFecha, SelectorHora, usePantallaBaja } from '../../../shared/ui';
import { fechaHoy } from '../../../shared/ui/tiempo';
import { avisar } from '../../../shared/ui/AvisoBreve';
import { mostrarDialogo } from '../../../shared/ui/DialogoConfirmacion';
import { CampoDecimal } from './drt/CampoDecimal';
import { calcularFaltantes, claveEstacionDeFaltante, type Faltante } from '../model/acta-faltantes';
import { prellenarActaDesdeFormulario } from '../model/acta-prellenado';
import { ProgresoPasos } from './pasos/ProgresoPasos';
import {
  PASOS_ACTA,
  TOTAL_PASOS,
  pasoDeFaltante,
  resumirPasos,
  siguienteFaltante,
  tituloDelPaso,
  type PasoActa,
} from './drt/pasos';
import {
  PasoActividadDrt,
  PasoCebosDrt,
  PasoEspeciesDrt,
  PasoEstacionesDrt,
  PasoTrampasDrt,
  useEstacionesDrt,
} from './drt/pasos/index';
import { fuente } from '../../../shared/theme/tipografia';
import { TOKENS } from '../../../shared/theme/tokens';
import { MobileApiClient } from '../../../shared/api/api-client';
import { PlanosCacheRepository } from '../model/planos-cache.repository';
import { FuentePlanos, usePlanosProyecto } from '../model/use-planos-proyecto';
import { crearDepsMapaPorDefecto } from '../model/deps-mapa';
import { useMapaMurino, type DepsMapa } from '../model/use-mapa-murino';

interface FormularioDrtScreenProps {
  onVolver: () => void;
  /** Proyecto (sede) de la visita: de ahí salen los planos donde se ubican las estaciones. */
  proyectoId?: string;
  /** Dependencias del Mapa Murino; por defecto las reales cuando no se inyecta `fuentePlanos`. */
  depsMapa?: DepsMapa;
  /** Fuente de planos; por defecto el servidor con copia local. */
  fuentePlanos?: FuentePlanos;
  archivosRepo?: ArchivosLocalRepository;
  capturadorFotos?: CapturadorFotosPort;
}

function fechaActualIso(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
  depsMapa: depsMapaProp,
  archivosRepo,
  capturadorFotos,
}) => {
  const { usuario, token } = useAuthStore();
  const borradorActivo = useBorradorStore((state) => state.borrador);
  // Al continuar un borrador no llega `proyectoId` desde la agenda: se toma del borrador guardado.
  const proyectoIdEfectivo = proyectoId ?? borradorActivo?.configServicio?.proyectoId;
  const fuentePlanosEfectiva = useMemo<FuentePlanos | undefined>(() => {
    if (fuentePlanos) return fuentePlanos;
    if (!proyectoIdEfectivo) return undefined;
    const cliente = new MobileApiClient();
    return {
      obtener: (id) => cliente.listarPlanos(id, token || undefined),
      cache: new PlanosCacheRepository(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fuentePlanos, proyectoIdEfectivo, token]);
  const { planos: planosServidor, desactualizados: planosDesactualizados } = usePlanosProyecto(proyectoIdEfectivo, fuentePlanosEfectiva);
  const depsMapa = useMemo<DepsMapa | undefined>(() => {
    if (!proyectoIdEfectivo) return undefined;
    if (depsMapaProp) return depsMapaProp;
    return fuentePlanos ? undefined : crearDepsMapaPorDefecto(token, usuario?.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectoIdEfectivo, depsMapaProp, fuentePlanos, token, usuario?.id]);
  const mapaMurino = useMapaMurino(proyectoIdEfectivo, planosServidor, depsMapa, usuario?.id);
  const planos = useMemo(
    () => (depsMapa ? mapaMurino.planos.map((p) => ({ id: p.id, nombre: p.nombre })) : planosServidor),
    [depsMapa, mapaMurino.planos, planosServidor],
  );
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
    // Fecha y hora de inicio ya capturadas en el formulario general del servicio: no se piden otra vez.
    if (borrador?.datosDrt) {
      return prellenarActaDesdeFormulario(borrador.datosDrt, borrador.datosCampo);
    }

    // Nada se completa por defecto: lo que el técnico no llena queda vacío y bloquea el cierre del acta.
    const nueva: ActaServicioDrtBorrador = {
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
    const prellenada = prellenarActaDesdeFormulario({ ...nueva, fecha: '' }, borrador?.datosCampo);
    return prellenada.fecha ? prellenada : { ...prellenada, fecha: nueva.fecha };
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
  // Solo reacciona a una nueva revisión remota: otros cambios del borrador (p. ej. recordar el paso actual) no pisan lo editado.
  const borradorRef = useRef(borrador);
  borradorRef.current = borrador;
  useEffect(() => {
    const actual = borradorRef.current;
    if (revisionRemota === 0) {
      return;
    }
    if (actual?.servicioId === ultimaActaRef.current.servicioId && actual.datosDrt) {
      cancelarAutoGuardado();
      saltarAutoSaveRef.current = true;
      setActa(prellenarActaDesdeFormulario(actual.datosDrt, actual.datosCampo));
    }
  }, [revisionRemota, cancelarAutoGuardado]);

  useEffect(() => {
    if (estaBloqueada) {
      cancelarAutoGuardado();
      setModalFirmaVisible(false);
    }
  }, [estaBloqueada, cancelarAutoGuardado]);

  const usuarioId = usuario?.id;
  const tecnicoNombre = usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador';
  const tecnicoCargo = usuario?.cargo;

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
      mostrarDialogo(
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

  const handleGuardarBorradorManual = async () => {
    if (estaBloqueadaRef.current) {
      avisar('Esta inspección ya fue finalizada y enviada a revisión. Está en modo de solo lectura.');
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
      avisar('No se pudo guardar el borrador en el teléfono. Intente de nuevo.', { tipo: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  const handleFinalizarServicio = async () => {
    if (estaBloqueadaRef.current) {
      avisar('Esta inspección ya fue finalizada previamente y enviada a revisión.');
      return;
    }
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }

    // 1-3. Qué falta (esquema, estaciones, conformidad y firma), dicho con nombres claros y llevando al técnico
    // al primer dato pendiente (GAF-117).
    const actaConHora = acta.horaTermino?.trim() ? acta : { ...acta, horaTermino: horaActualIso() };
    if (actaConHora !== acta) {
      actualizarCampoActa((p) => (p.horaTermino?.trim() ? p : { ...p, horaTermino: actaConHora.horaTermino }));
    }
    const pendientes = calcularFaltantes(actaConHora);
    const resultado = ActaServicioDrtSchema.safeParse(actaConHora);
    if (pendientes.length > 0 || !resultado.success) {
      setIntentoFinalizar(true);
      setErrorValidacion(null);
      const primera = siguienteFaltante(pendientes);
      if (primera) {
        irAFaltante(primera.faltante, primera.paso);
        avisar(
          `${pendientes.length === 1 ? 'Falta 1 dato' : `Faltan ${pendientes.length} datos`}. Lo llevamos al primero: ${primera.faltante.etiqueta} (paso ${primera.paso}, ${tituloDelPaso(primera.paso)}). Lo pendiente está marcado en rojo.`,
          { tipo: 'error' },
        );
      } else {
        setErrorValidacion('El acta tiene datos que no cumplen las reglas del formulario. Revise los pasos marcados en rojo.');
        avisar('Formulario incompleto: hay datos del acta que revisar antes de finalizar.', { tipo: 'error' });
      }
      return;
    }

    // 4. Validar tamaño de fotos (Decisión C15: <= 1 MB por foto)
    for (const foto of acta.fotos || []) {
      if (foto.tamanoBytes > MAX_TAMANO_FOTO_BYTES) {
        setErrorValidacion(
          `La foto ${foto.nombre} supera 1 MB (${Math.round(foto.tamanoBytes / 1024)} KB). Elimínela o tome una más liviana.`,
        );
        avisar(`La foto ${foto.nombre} supera el tamaño máximo de 1 MB.`, { tipo: 'error' });
        return;
      }
    }

    // 5. Verificar sesión válida con UUID de técnico antes de encolar en sync_outbox
    const actorIdCheck = OperacionSyncSchema.shape.actorId.safeParse(usuario?.id);
    if (!actorIdCheck.success) {
      avisar('No se pudo identificar al técnico. Vuelva a iniciar sesión e intente de nuevo.', { tipo: 'error' });
      return;
    }
    const userId = actorIdCheck.data;

    mostrarDialogo(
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
                ...conCamposMapa(resultado.data, acta),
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
              avisar(
                'Servicio finalizado. Quedó guardado en este teléfono y se enviará solo cuando haya conexión; verá su estado en la agenda.',
                { tipo: 'exito' },
              );
              onVolver();
            } catch (err: unknown) {
              finalizandoRef.current = false;
              setGuardando(false);
              const mensaje =
                err instanceof Error ? err.message : 'Ocurrió un error al guardar el servicio.';
              avisar(`No se pudo finalizar el servicio. ${mensaje}`, { tipo: 'error' });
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
      avisar(`No se pudo guardar la firma. ${mensaje}`, { tipo: 'error' });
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

  // ---- Faltantes, secciones plegables y tablero de estaciones (GAF-117, GAF-119)
  const [intentoFinalizar, setIntentoFinalizar] = useState(false);
  // "Continuar servicio" reabre en el último paso visitado; un borrador viejo sin el dato abre en el paso 1.
  const [pasoInicial] = useState(() => Math.min(TOTAL_PASOS, Math.max(1, borrador?.pasoActual ?? 1)));
  const [paso, setPaso] = useState(pasoInicial);
  const [visitados, setVisitados] = useState<Record<number, boolean>>({ 1: true, [pasoInicial]: true });
  const [listaPasosAbierta, setListaPasosAbierta] = useState(false);
  const baja = usePantallaBaja();
  const scrollRef = useRef<ScrollView>(null);

  const faltantes = useMemo(() => calcularFaltantes(acta), [acta]);
  // Mientras el técnico no intente finalizar no se le marca nada en rojo: el formulario nuevo está vacío a propósito.
  const faltantesVisibles = useMemo(() => (intentoFinalizar ? faltantes : []), [intentoFinalizar, faltantes]);
  const resumenPasos = useMemo(
    () => resumirPasos(faltantes, visitados, intentoFinalizar),
    [faltantes, visitados, intentoFinalizar],
  );

  const estacionesUi = useEstacionesDrt({
    acta,
    setActa,
    estaBloqueadaRef,
    tecnicoNombre,
    faltantes,
    faltantesVisibles,
    scrollRef,
  });

  // Cada paso empieza arriba del todo.
  useEffect(() => {
    try {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch {
      // Sin ScrollView montado no hay nada que desplazar.
    }
  }, [paso]);

  const errorDe = (campo: string): string | null => faltantesVisibles.find((f) => f.campo === campo)?.mensaje ?? null;

  const irAlPaso = useCallback((numero: number) => {
    const destino = Math.min(TOTAL_PASOS, Math.max(1, numero));
    setPaso(destino);
    void useBorradorStore.getState().guardarPasoActual(destino);
    setVisitados((prev) => (prev[destino] ? prev : { ...prev, [destino]: true }));
    setListaPasosAbierta(false);
  }, []);

  const irAFaltante = (f: Faltante, destino: number) => {
    irAlPaso(destino);
    const clave = claveEstacionDeFaltante(f.campo);
    if (clave !== undefined) estacionesUi.seleccionarEstacion(clave);
  };

  /** "Ir al siguiente": el próximo paso (hacia delante, dando la vuelta) que tiene datos pendientes. */
  const irAlSiguienteFaltante = () => {
    const sig = siguienteFaltante(faltantes, (paso % TOTAL_PASOS) + 1);
    if (sig) irAFaltante(sig.faltante, sig.paso);
  };

  /** Lista, dentro del paso, lo que le falta (solo después de intentar finalizar). */
  const faltantesDelPaso = (p: PasoActa) => {
    const lista = faltantesVisibles.filter((f) => pasoDeFaltante(f) === p.numero && !f.campo.startsWith('estacion.'));
    if (lista.length === 0) return null;
    return (
      <View testID={p.seccion !== null ? `faltantes-seccion-${p.seccion}` : `faltantes-paso-${p.numero}`} style={styles.listaFaltantes}>
        {lista.map((f) => (
          <Text key={`${f.campo}-${f.mensaje}`} style={styles.textoErrorCampo}>
            • {f.etiqueta}: {f.mensaje}
          </Text>
        ))}
      </View>
    );
  };

  const pasoActivo = PASOS_ACTA[paso - 1];
  const esUltimoPaso = paso === TOTAL_PASOS;

  const renderCuerpoPaso = () => {
    switch (paso) {
      case 1:
        return (
          <View style={styles.pasoCuerpo}>
            <Text style={styles.campoEtiqueta}>Cliente / razón social</Text>
            <TextInput
              testID="input-cliente-razon-social"
              style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('clienteRazonSocial') ? styles.inputConError : null]}
              editable={!estaBloqueada}
              value={acta.clienteRazonSocial}
              onChangeText={(t) => actualizarCampoActa((p) => ({ ...p, clienteRazonSocial: t }))}
              placeholder="Razón social"
              placeholderTextColor={TOKENS.placeholder}
            />

            <Text style={styles.campoEtiqueta}>Dirección / sede</Text>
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
              maximo={fechaHoy()}
              deshabilitado={estaBloqueada}
              error={errorDe('fecha')}
              onCambio={(f) => actualizarCampoActa((p) => ({ ...p, fecha: f }))}
            />

            <Text style={styles.campoEtiqueta}>Área tratada (m²)</Text>
            <CampoDecimal
              testID="input-area-tratada"
              style={[styles.inputTexto, estaBloqueada && styles.inputBloqueado, errorDe('areaTratadaM2') ? styles.inputConError : null]}
              editable={!estaBloqueada}
              valor={acta.areaTratadaM2 ?? undefined}
              onCambio={(n) => actualizarCampoActa((p) => ({ ...p, areaTratadaM2: n }))}
              placeholder="Ej. 1200"
              placeholderTextColor={TOKENS.placeholder}
            />
            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <SelectorHora
                  testID="selector-hora-inicio"
                  label="Hora de inicio"
                  valor={acta.horaInicio}
                  deshabilitado={estaBloqueada}
                  error={errorDe('horaInicio')}
                  onCambio={(h) => actualizarCampoActa((p) => ({ ...p, horaInicio: h }))}
                />
              </View>
              <View style={styles.columnaInput}>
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
          </View>
        );

      case 2:
        return (
          <PasoActividadDrt
            actividad={acta.actividad}
            bloqueada={estaBloqueada}
            onCambiarActividad={(act) => actualizarCampoActa((p) => ({ ...p, actividad: act }))}
          />
        );

      case 3:
        return (
          <PasoCebosDrt
            tipoCebo={acta.tipoCebo}
            cebosInstalados={acta.cebosInstalados}
            cebosConsumidos={acta.cebosConsumidos}
            cebosRepuestos={acta.cebosRepuestos}
            bloqueada={estaBloqueada}
            conConsumoEstaciones={estacionesUi.metricasEstaciones.conConsumo}
            totalConsumoGramos={estacionesUi.metricasEstaciones.totalConsumoGramos}
            errorDe={errorDe}
            onCambiarTipoCebo={(tc) => actualizarCampoActa((p) => ({ ...p, tipoCebo: tc }))}
            onCambiarCebosInstalados={(v) => actualizarCampoActa((p) => ({ ...p, cebosInstalados: v }))}
            onCambiarCebosConsumidos={(v) => actualizarCampoActa((p) => ({ ...p, cebosConsumidos: v }))}
            onCambiarCebosRepuestos={(v) => actualizarCampoActa((p) => ({ ...p, cebosRepuestos: v }))}
            onActualizarDesdePlanilla={estacionesUi.actualizarConteoDesdePlanilla}
          />
        );

      case 4:
        return (
          <PasoTrampasDrt
            tipoTrampa={acta.tipoTrampa}
            trampasInstaladas={acta.trampasInstaladas}
            trampasActivadas={acta.trampasActivadas}
            bloqueada={estaBloqueada}
            errorDe={errorDe}
            onCambiarTipoTrampa={(tt) => actualizarCampoActa((p) => ({ ...p, tipoTrampa: tt }))}
            onCambiarTrampasInstaladas={(v) => actualizarCampoActa((p) => ({ ...p, trampasInstaladas: v }))}
            onCambiarTrampasActivadas={(v) => actualizarCampoActa((p) => ({ ...p, trampasActivadas: v }))}
          />
        );

      case 5:
        return (
          <PasoEspeciesDrt
            roedoresDetectados={acta.roedoresDetectados}
            bloqueada={estaBloqueada}
            onToggleEspecie={toggleEspecieRoedor}
          />
        );

      case 6:
        return (
          <PasoEstacionesDrt
            primeraVisita={!!acta.primeraVisita}
            estaciones={acta.planillaEstaciones}
            bloqueada={estaBloqueada}
            estacionSeleccionada={estacionesUi.estacionSeleccionada}
            estacionActiva={estacionesUi.estacionActiva}
            vecinas={estacionesUi.vecinas}
            faltantesPorEstacion={estacionesUi.faltantesPorEstacion}
            mensajesEstacionActiva={estacionesUi.mensajesEstacionActiva}
            resumenEstaciones={estacionesUi.resumenEstaciones}
            planos={planos}
            planosDesactualizados={planosDesactualizados}
            cantidadAgregar={estacionesUi.cantidadAgregar}
            mapa={
              depsMapa
                ? {
                    planos: mapaMurino.planos,
                    datos: mapaMurino.datos,
                    cargandoDatos: mapaMurino.cargandoDatos,
                    errorPlano: mapaMurino.error,
                    onCargarDatos: mapaMurino.cargarDatos,
                    onCrearPlano: mapaMurino.crearPlano,
                    onUbicar: estacionesUi.ubicarEstacionEnPlano,
                    onCrearEstacion: estacionesUi.crearEstacionEnMapa,
                    onVincular: estacionesUi.vincularEstacionesDelPlano,
                  }
                : undefined
            }
            accionesEstacion={estacionesUi.accionesEstacion}
            onTogglePrimeraVisita={estacionesUi.handleTogglePrimeraVisita}
            onSeleccionarEstacion={estacionesUi.seleccionarEstacion}
            onCambiarCantidadAgregar={estacionesUi.setCantidadAgregar}
            onAgregarEstaciones={estacionesUi.agregarEstaciones}
            onCopiarCeboATodas={estacionesUi.handleCopiarCeboATodas}
            onLayoutCuerpo={estacionesUi.onLayoutCuerpoEstaciones}
            onLayoutTarjeta={estacionesUi.onLayoutTarjetaEstacion}
          />
        );

      case 7:
        return (
          <View style={styles.pasoCuerpo}>
            {/* Evidencias fotográficas (§13, C15) */}
            <GaleriaEvidenciasFotos
              inspectionId={acta.servicioId}
              seccion="DRT"
              fotos={acta.fotos || []}
              actorId={usuario?.id}
              archivosRepo={repoArchivos}
              capturador={capturadorFotos}
              soloLectura={estaBloqueada}
              onFotosChange={(fotosActualizadas) =>
                actualizarCampoActa((prev) => ({ ...prev, fotos: fotosActualizadas }))
              }
            />
          </View>
        );

      case 8:
        return (
          <View style={styles.pasoCuerpo}>
            <Text style={styles.campoEtiqueta}>Resultados y recomendaciones técnicas</Text>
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

            <Text style={styles.campoEtiqueta}>Observaciones del cliente</Text>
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
          </View>
        );

      default:
        return (
          <View style={styles.pasoCuerpo}>
            <Text style={styles.subseccionTitulo}>Personal responsable GAFER</Text>
            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Nombre del técnico</Text>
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
                <Text style={styles.campoEtiqueta}>Cargo</Text>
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

            <Text style={styles.subseccionTitulo}>Conformidad del cliente</Text>
            <View style={styles.filaInputs}>
              <View style={styles.columnaInput}>
                <Text style={styles.campoEtiqueta}>Nombre del contacto</Text>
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
                <Text style={styles.campoEtiqueta}>Cargo del contacto</Text>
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
          </View>
        );
    }
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar style="light" />

      <ScreenHeader
        testID="cabecera-drt"
        titulo="Acta de servicio DRT"
        subtitulo={acta.clienteRazonSocial || borrador?.clienteRazonSocial || undefined}
        onVolver={handleVolver}
        derecha={baja ? <BarraSincronizacion enCabecera /> : undefined}
      />

      {baja ? null : <BarraSincronizacion />}

      <KeyboardAvoidingView style={styles.flex1} behavior="padding">
        <ProgresoPasos
          pasoActual={paso}
          pasos={resumenPasos}
          intentoFinalizar={intentoFinalizar}
          listaAbierta={listaPasosAbierta}
          tituloLista="Pasos del acta"
          onAbrirLista={() => setListaPasosAbierta(true)}
          onCerrarLista={() => setListaPasosAbierta(false)}
          onIrAlPaso={irAlPaso}
        />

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
          {paso === 1 ? (
            <View testID="banner-borrador-info" style={styles.bannerBorradorInfo}>
              <Text style={styles.textoBorradorInfo}>
                {formatearDetalleBorrador(
                  borrador?.actualizadoEn || acta.actualizadoEn,
                  borrador?.guardadoPor?.nombre || acta.actualizadoPor || (usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador'),
                )}
              </Text>
            </View>
          ) : null}

          {errorValidacion ? (
            <AlertBanner tipo="error" mensaje={errorValidacion} style={styles.alertaError} />
          ) : null}

          {faltantesDelPaso(pasoActivo)}
          {renderCuerpoPaso()}
        </ScrollView>

        {/* Barra de acciones fija inferior (§8.2) */}
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.barraSegura}>
          <View style={[styles.barraAccionesFija, baja ? styles.barraAccionesBaja : null]}>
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
            <View style={[styles.filaNavegacion, baja ? styles.parteDeFila : null]}>
              {paso > 1 ? (
                <Button
                  testID="boton-paso-anterior"
                  titulo="Anterior"
                  onPress={() => irAlPaso(paso - 1)}
                  variante="secundario"
                  style={styles.botonBarra}
                />
              ) : null}
              {!esUltimoPaso ? (
                <Button
                  testID="boton-paso-siguiente"
                  titulo="Siguiente"
                  onPress={() => irAlPaso(paso + 1)}
                  variante="primario"
                  style={styles.botonBarra}
                />
              ) : !estaBloqueada ? (
                <Button
                  testID="boton-finalizar-drt"
                  titulo="Finalizar servicio"
                  onPress={handleFinalizarServicio}
                  variante="primario"
                  deshabilitado={guardando || finalizado}
                  cargando={guardando}
                  style={styles.botonBarra}
                />
              ) : null}
            </View>
            {estaBloqueada ? (
              <View testID="banner-barra-bloqueada" style={styles.bannerBarraBloqueada}>
                <Text style={styles.textoBarraBloqueada}>
                  Inspección enviada a revisión — solo lectura
                </Text>
              </View>
            ) : (
              <View style={[styles.filaBorrador, baja ? styles.parteDeFila : null]}>
                <Button
                  testID="boton-guardar-borrador"
                  titulo="Guardar borrador"
                  onPress={handleGuardarBorradorManual}
                  variante="secundario"
                  deshabilitado={guardando || finalizado}
                  style={styles.botonBorrador}
                />
                {mensajeGuardado ? (
                  <Text
                    testID="confirmacion-borrador-guardado"
                    style={styles.confirmacionGuardadoTexto}
                    accessibilityLiveRegion="polite"
                  >
                    {mensajeGuardado}
                  </Text>
                ) : null}
              </View>
            )}
          </View>
        </SafeAreaView>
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
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.bg,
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
    ...fuente('800'),
    color: TOKENS.ink,
    marginTop: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.xs,
  },
  instruccionTexto: {
    ...fuente('400'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.sm,
  },
  campoEtiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.xs,
    marginTop: TOKENS.esp.sm,
  },
  inputTexto: {
    ...fuente('400'),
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
    ...fuente('700'),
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
    ...fuente('700'),
    color: TOKENS.verde,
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
    ...fuente('700'),
    color: TOKENS.ink,
  },
  chipCompactoTextoActivo: {
    color: TOKENS.sobreColor,
  },
  chipCompactoActivoVerde: {
    backgroundColor: TOKENS.verde,
    borderColor: TOKENS.verde,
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
    ...fuente('800'),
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
    ...fuente('600'),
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
    ...fuente('800'),
  },
  flex1: { flex: 1 },
  pasoCuerpo: {
    gap: TOKENS.esp.xs,
  },
  barraSegura: {
    backgroundColor: TOKENS.panelRaised,
    borderTopWidth: 1,
    borderColor: TOKENS.ruleStrong,
  },
  barraAccionesFija: {
    padding: TOKENS.esp.md,
    flexDirection: 'column',
    gap: TOKENS.esp.xs,
  },
  // Celular girado: navegar y guardar en una sola fila.
  barraAccionesBaja: { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 0 },
  parteDeFila: { flex: 1 },
  filaNavegacion: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  filaBorrador: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.md,
  },
  botonBorrador: {
    minHeight: TOKENS.toque,
    height: TOKENS.toque,
  },
  confirmacionGuardadoTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.verde,
    flex: 1,
  },
  listaFaltantes: { marginBottom: TOKENS.esp.sm },
  textoErrorCampo: { color: TOKENS.rojo, fontSize: TOKENS.fs.etiqueta, ...fuente('600'), marginTop: TOKENS.esp.xs },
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
    ...fuente('700'),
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
  textoBotonAgregarGrande: { color: TOKENS.marcaInk, ...fuente('800'), fontSize: TOKENS.fs.cuerpo },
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
  tiraFaltantesTexto: { color: TOKENS.rojo, ...fuente('800'), fontSize: TOKENS.fs.etiqueta },
  botonBarra: {
    flex: 1,
    minHeight: TOKENS.toquePrincipal,
    height: TOKENS.toquePrincipal,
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
    ...fuente('700'),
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
    ...fuente('700'),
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
    ...fuente('700'),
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
    ...fuente('800'),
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
    ...fuente('900'),
    color: TOKENS.rojo,
    marginBottom: TOKENS.esp.xs,
  },
  alertaBloqueoTexto: {
    ...fuente('400'),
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
    ...fuente('700'),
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
    ...fuente('800'),
  },
});
