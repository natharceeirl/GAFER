import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Pressable,
  TouchableOpacity,
  Alert,
  TextInput,
  Image,
  BackHandler,
  KeyboardAvoidingView,
  useWindowDimensions,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { disposicionRecorrido } from '../model/recorrido-estaciones';
import {
  ActaServicioDrt,
  ActaServicioDrtBorrador,
  ActaServicioDrtSchema,
  CatalogoTexto,
  EspecieRoedorDrt,
  NOMBRES_TIPO_SERVICIO,
  OperacionSyncSchema,
} from '@gafer/contracts';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { BorradorInspeccion, useBorradorStore } from '../model/use-borrador-store';
import {
  FormularioCampo,
  InsumoAplicado,
  EquipoCatalogoItem,
  EQUIPOS_CATALOGO_SEMILLA,
  BloqueCierre,
  errorHorario,
  UNIDADES,
  MENSAJE_SIN_EQUIPOS_AUTORIZADOS,
  MENSAJE_SIN_INSUMOS_AUTORIZADOS,
  completarZonasInsumos,
  cambiarAreasAtendidas,
  marcarSinAplicacion,
  crearFormularioCampo,
  requiereNivelInfestacion,
  validarCierre,
  validarCamposCierre,
} from '../model/formulario-campo';
import { calcularFaltantes, claveEstacionDeFaltante } from '../model/acta-faltantes';
import { conCamposMapa } from '../model/estaciones-drt';
import {
  editarCantidadLoteAdicional,
  editarInsumoAplicado,
  lotesSugeridosInsumo,
  prellenarAreaTratada,
  propagarCeboAlInsumo,
  proponerSinAplicacionDrt,
  sincronizarActaConFormulario,
  type FormularioConInsumoCebo,
} from '../model/acta-prellenado';
import {
  conIntegrantes,
  esDniValido,
  hayIntegranteSupervisor,
  integrantesDe,
  prellenarTecnico,
  supervisorDe,
  tecnicoResponsableDe,
  type IntegrantePersonal,
} from '../model/personal-firmas';
import { PreferenciasTecnicoRepository, type PreferenciasTecnico } from '../model/preferencias-tecnico.repository';
import { esFirmaDataUriValida } from '../model/firma-svg';
import {
  alternarEspecieRoedor,
  aplicarResultadosCalculados,
  CAMPOS_RESULTADO,
  calcularResultadosDrt,
  cambiarCapturaEspecie,
  ceboVisitaDesdeInsumos,
  drtLocalDesdeActa,
  DRT_LOCAL_VACIO,
  estacionCoincideConCebo,
  inferirTipoTrampaDesdeEstaciones,
  nivelInfestacionSugerido,
  proponerNivelInfestacionDrt,
  resumenCebo,
  type CampoResultado,
} from '../model/drt-visita';
import { MAX_TAMANO_FOTO_BYTES } from '../model/fotos-compresion';
import { fusionarFotosEvidencia } from '../model/trabajo-colaborativo';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { CapturadorFotosPort } from '../model/captura-fotos';
import { PlanosCacheRepository } from '../model/planos-cache.repository';
import { FuentePlanos, usePlanosProyecto } from '../model/use-planos-proyecto';
import { crearDepsMapaPorDefecto } from '../model/deps-mapa';
import { useMapaMurino, type DepsMapa } from '../model/use-mapa-murino';
import { MobileApiClient } from '../../../shared/api/api-client';
import { FirmaPadModal } from './FirmaPadModal';
import { PersonalServicio } from './campo/PersonalServicio';
import { FirmasPersonal } from './campo/FirmasPersonal';
import { SelectorCatalogoTexto } from './campo/SelectorCatalogoTexto';
import { DetalleServicioPaso } from './campo/DetalleServicio';
import { tieneDetalleServicio } from '../model/detalle-servicio';
import { CatalogosTextoCacheRepository, opcionesCatalogoCampo } from '../model/catalogos-texto';
import { ConfiguracionFormularioCacheRepository } from '../model/configuracion-formulario';
import { useEtiquetasFormulario } from '../model/etiquetas-formulario';
import {
  cambiarValorCampo,
  cambiarZonaHallazgo,
  camposDelPaso,
  sincronizarCamposPersonalizados,
} from '../model/campos-personalizados';
import { CamposPersonalizadosPaso } from './campo/CamposPersonalizadosPaso';
import { OpcionesUnicas } from './campo/OpcionesUnicas';
import { ZonasHallazgos } from './campo/ZonasHallazgos';
import { GaleriaEvidenciasFotos } from './GaleriaEvidenciasFotos';
import { BarraSincronizacion } from './BarraSincronizacion';
import { ProgresoPasos } from './pasos/ProgresoPasos';
import { BarraPasos } from './pasos/BarraPasos';
import {
  bloquesDelPaso,
  clavePasoDeFaltanteDrt,
  numeroPasoGuardado,
  pasoDeBloque,
  pasosCampo,
  pasosVisitadosIniciales,
  primerPasoConError,
  resumirPasosCampo,
  type ClavePasoCampo,
} from './campo/pasos';
import { CampoDecimal } from './drt/CampoDecimal';
import { RecorridoEstaciones } from './drt/recorrido/RecorridoEstaciones';
import {
  useLabelsCebo,
  PasoActividadDrt,
  PasoCeboVisitaDrt,
  PasoResultadosDrt,
  useDrtLocal,
  useEstacionesDrt,
} from './drt/pasos/index';
import {
  Button,
  AlertBanner,
  ScreenHeader,
  SeccionPlegable,
  SelectorFecha,
  SelectorHora,
  StatusBadge,
  Icono,
  estiloFilaIcono,
} from '../../../shared/ui';
import { abrirSelectorSistema } from '../../../shared/ui/selector-sistema';
import { ajustarHora, dateAHora, esHoraValida, fechaHoy, horaADate, horaAhora } from '../../../shared/ui/tiempo';
import { avisoLote, buscarLoteInventario, TEXTO_AVISO_LOTE } from '../model/lotes-inventario';
import { avisar } from '../../../shared/ui/AvisoBreve';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';

export interface FormularioCampoScreenProps {
  onVolver: () => void;
  onAbrirPlanillaDrt?: () => void;
  formularioInicial?: FormularioCampo;
  proyectoId?: string;
  /** Dependencias del Mapa Murino; por defecto las reales cuando no se inyecta `fuentePlanos`. */
  depsMapa?: DepsMapa;
  fuentePlanos?: FuentePlanos;
  archivosRepo?: ArchivosLocalRepository;
  capturadorFotos?: CapturadorFotosPort;
  /** DNI, cargo y firma recordados del técnico; por defecto los de SQLite. */
  preferenciasRepo?: PreferenciasTecnicoRepository;
  /** Catálogos de texto descargados (SQLite). Sin ellos se usa el catálogo escrito en la app. */
  catalogosRepo?: Pick<CatalogosTextoCacheRepository, 'obtener'>;
  /** Etiquetas y campos personalizados descargados (SQLite). Sin ellos, etiquetas de fábrica y sin campos extra. */
  configuracionRepo?: Pick<ConfiguracionFormularioCacheRepository, 'obtener'>;
}

interface UsuarioBasico {
  id: string;
  nombres: string;
  apellidos: string;
  cargo?: string;
  dni?: string;
}

const ATAJOS_OBSERVACION: Partial<Record<ClavePasoCampo, { palabras: RegExp; titulo: string }>> = {
  drt_estaciones: { palabras: /estaci|mapa/i, titulo: 'Estaciones' },
  insumos: { palabras: /lote|insumo/i, titulo: 'Insumos' },
  diagnostico: { palabras: /diagn|hallaz/i, titulo: 'Diagnóstico' },
  fotos: { palabras: /foto/i, titulo: 'Fotos' },
  conformidad: { palabras: /firma/i, titulo: 'Firma' },
};

interface AtajoCampoProps {
  titulo: string;
  testID: string;
  onPress: () => void;
  accessibilityLabel?: string;
  deshabilitado?: boolean;
  seleccionado?: boolean;
}

function AtajoCampo({
  titulo, testID, onPress, accessibilityLabel = titulo, deshabilitado, seleccionado,
}: AtajoCampoProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={deshabilitado}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: deshabilitado, selected: seleccionado }}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      style={({ pressed }) => [
        styles.atajoCampo,
        seleccionado && styles.atajoCampoSeleccionado,
        (pressed || deshabilitado) && styles.controlAtenuado,
      ]}
    >
      <View style={estiloFilaIcono}>
        {seleccionado ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marca} /> : null}
        <Text style={[styles.textoAtajoCampo, seleccionado && styles.textoAtajoCampoSeleccionado]}>{titulo}</Text>
      </View>
    </Pressable>
  );
}

// Bloque de cierre al que pertenece cada campo (para limpiar su error al editarlo).
const BLOQUE_POR_CAMPO: Partial<Record<keyof FormularioCampo, BloqueCierre>> = {
  personal: 'personal',
  equipos: 'equipos',
  insumos: 'insumos',
  metodos: 'metodos',
  detalleServicio: 'detalle',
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
  certificadoEntregado: 'conformidad',
};

function hidratarFormularioDesdeActa(
  base: FormularioCampo,
  datosDrt: ActaServicioDrtBorrador | undefined,
): FormularioCampo {
  if (!datosDrt) return base;
  const fotosUnificadas = fusionarFotosEvidencia(base.fotos ?? [], datosDrt.fotos ?? []);
  return {
    ...base,
    fecha: base.fecha || datosDrt.fecha,
    horaInicio: base.horaInicio || datosDrt.horaInicio,
    horaFin: base.horaFin || datosDrt.horaTermino,
    fotos: fotosUnificadas,
    firmanteNombre: base.firmanteNombre || datosDrt.firmas?.clienteConformidadNombre || '',
    firmanteCargo: base.firmanteCargo || datosDrt.firmas?.clienteConformidadCargo || '',
    responsableNoDisponible:
      base.responsableNoDisponible || Boolean(datosDrt.firmas?.responsableNoDisponible),
    firma: base.firma || datosDrt.firmas?.firmaDigitalBase64 || null,
  };
}

/**
 * Datos locales de la visita DRT (cebo de la visita, cebo propio, totales corregidos). Un borrador anterior no los
 * tiene: se infieren del acta y de las estaciones, y si tampoco hay nada se prellena el cebo desde el insumo
 * raticida autorizado del servicio (vacío si el catálogo no trae datos).
 */
function conDrtLocal(f: FormularioCampo, borrador: BorradorInspeccion | null): FormularioCampo {
  if (f.tipoServicio !== 'DRT' || f.drtLocal) return f;
  const prellenado = {
    ...DRT_LOCAL_VACIO,
    ceboVisita: ceboVisitaDesdeInsumos(
      borrador?.configServicio?.insumosAutorizados,
      borrador?.configServicio?.ultimaVisita?.cebo,
      f.fecha,
    ),
  };
  if (!borrador?.datosDrt) return { ...f, drtLocal: prellenado };
  const desdeActa = drtLocalDesdeActa(borrador.datosDrt);
  const c = desdeActa.ceboVisita;
  const sinCebo = !c.tipoCebo && !c.lote.trim() && !c.vencimiento && !c.cantidadGramos;
  return { ...f, drtLocal: sinCebo ? { ...desdeActa, ceboVisita: prellenado.ceboVisita } : desdeActa };
}

const CARGO_POR_ROL: Record<string, string> = {
  TECNICO_OPERADOR: 'Técnico',
  SUPERVISOR: 'Supervisor',
  ADMINISTRADOR: 'Administrador',
  DIRECTOR_TECNICO: 'Director técnico',
};

/** Cargo y DNI de la sesión con los que se prellena al técnico (lo recordado en el teléfono los reemplaza después). */
function personalPorDefectoDe(usuario: UsuarioBasico | null): { cargo?: string; dni?: string } {
  return {
    dni: usuario?.dni || undefined,
    cargo: usuario?.cargo ? (CARGO_POR_ROL[usuario.cargo.toUpperCase()] ?? usuario.cargo) : undefined,
  };
}

function construirFormularioInicial(
  borrador: BorradorInspeccion | null,
  usuario: UsuarioBasico | null,
  formularioInicial?: FormularioCampo,
): FormularioCampo {
  const conCebo = conDrtLocal(construirFormularioBase(borrador, usuario, formularioInicial), borrador);
  // Vincula el insumo al cebo con la planilla guardada: así se distingue lo calculado de lo que corrigió el técnico.
  const base = borrador?.datosDrt && !borrador.bloqueada && !borrador.datosDrt.cerradaEnRevision
    ? propagarCeboAlInsumo(conCebo, borrador.datosDrt)
    : conCebo;
  const cfg = borrador?.configServicio;
  const catalogo = new Map<string, EquipoCatalogoItem>(base.equiposCatalogo?.map((equipo) => [equipo.id, equipo]));
  // Conserva las opciones de borradores antiguos aunque el técnico quite su marca.
  for (const equipo of [...(cfg?.equiposAutorizados ?? []), ...base.equipos]) {
    const id = typeof equipo === 'string' ? equipo : equipo.id;
    if (catalogo.has(id)) continue;
    const codigoInterno = id.slice(0, 8).toUpperCase();
    catalogo.set(id, typeof equipo === 'string'
      ? EQUIPOS_CATALOGO_SEMILLA.find((item) => item.id === id) ?? {
          id, codigoInterno, nombre: `Equipo autorizado (${codigoInterno})`, tipo: 'AUTORIZADO',
        }
      : equipo);
  }
  const formulario = catalogo.size ? { ...base, equiposCatalogo: Array.from(catalogo.values()) } : base;
  if (!base.servicioId || borrador?.bloqueada || borrador?.datosDrt?.cerradaEnRevision) return formulario;

  const areaConfigurada = cfg && 'areaTratada' in cfg && typeof cfg.areaTratada === 'string'
    ? cfg.areaTratada
    : undefined;
  const sedeNombre = borrador?.sedeNombre?.trim() ||
    (borrador?.datosCampo || formularioInicial ? base.proyectoNombre : undefined);
  const areaTratada = borrador?.datosDrt?.areas?.trim() || areaConfigurada?.trim();
  const conAreas = areaTratada && !borrador?.datosCampo && !formularioInicial
    ? { ...formulario, areas: areaTratada }
    : prellenarAreaTratada(formulario, { areaTratada, sedeNombre });
  // Formulario nuevo: el insumo que ya viene «Aplicado» toma como zonas las áreas atendidas (D2a-8).
  if (borrador?.datosCampo || formularioInicial) return conAreas;
  return { ...conAreas, insumos: completarZonasInsumos(conAreas.insumos, conAreas.areas) };
}

function normalizarDosis(dosis: string | undefined): string {
  return (dosis ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(\d|^),(?=\d)/g, '$1.')
    .replace(/\bpor\s+litro\s+de\s+agua\b/g, '/l')
    .replace(/\bpor\s+litro\b/g, '/l')
    .replace(/\bpor\s+l\b/g, '/l')
    .replace(/\s*\/\s*l\b/g, '/l')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+ml\b/g, 'ml')
    .replace(/\s+(?:gr?|gramos?)\b/g, 'g')
    .replace(/\s+kg\b/g, 'kg')
    .replace(/\s+l\b/g, 'l')
    .replace(/(\d) (?=[a-zµμ%°])/g, '$1');
}

function construirFormularioBase(
  borrador: BorradorInspeccion | null,
  usuario: UsuarioBasico | null,
  formularioInicial?: FormularioCampo,
): FormularioCampo {
  if (borrador?.datosCampo) {
    return hidratarFormularioDesdeActa(borrador.datosCampo, borrador.datosDrt);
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
      personalPorDefecto: personalPorDefectoDe(usuario),
    });
  }

  const cfg = borrador.configServicio;
  const creado = crearFormularioCampo({
    cliente: {
      razonSocial: borrador.clienteRazonSocial || 'Cliente no especificado',
    },
    sede: {
      id: cfg?.proyectoId,
      nombre: borrador.sedeNombre || 'Sede no especificada',
      direccion: cfg?.sedeDireccion,
    },
    servicio: {
      id: borrador.servicioId,
      tipo: borrador.servicioTipo || 'Inspección de Saneamiento',
      tipoServicio: cfg?.tipoServicio,
      requiereCertificado: cfg?.requiereCertificado ?? false,
      insumosAutorizados: cfg?.insumosAutorizados,
      dosisReferencial: cfg?.dosisReferencial,
      equiposAutorizados: cfg?.equiposAutorizados,
      ultimaVisita: cfg?.ultimaVisita,
    },
    tecnicoNombre,
    tecnicoId: usuario?.id,
    personalPorDefecto: personalPorDefectoDe(usuario),
  });
  return hidratarFormularioDesdeActa(creado, borrador.datosDrt);
}

function construirActaInicial(
  borrador: BorradorInspeccion | null,
  formulario: FormularioCampo,
  usuario: UsuarioBasico | null,
): ActaServicioDrtBorrador {
  const tecnico = {
    nombre: usuario ? `${usuario.nombres} ${usuario.apellidos}` : undefined,
    cargo: usuario?.cargo,
  };
  if (borrador?.datosDrt) {
    return sincronizarActaConFormulario(borrador.datosDrt, formulario, tecnico);
  }
  const nueva: ActaServicioDrtBorrador = {
    servicioId: formulario.servicioId,
    clienteRazonSocial: formulario.clienteRazon,
    sedeDireccion: formulario.sedeDireccion || borrador?.sedeNombre || formulario.proyectoNombre,
    fecha: formulario.fecha,
    horaInicio: formulario.horaInicio,
    horaTermino: formulario.horaFin,
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    firmas: {
      personalResponsableNombre: tecnico.nombre || formulario.personal[0] || 'Técnico Operador',
      personalResponsableCargo: tecnico.cargo || 'Técnico Operador',
      clienteConformidadNombre: formulario.firmanteNombre,
      clienteConformidadCargo: formulario.firmanteCargo,
      fecha: formulario.fecha,
      responsableNoDisponible: formulario.responsableNoDisponible,
    },
    planillaEstaciones: [],
    fotos: formulario.fotos ?? [],
    // §7.3: la superficie a tratar del contrato; el técnico la corrige si en la visita fue otra.
    ...(borrador?.configServicio?.areaTratarM2 != null ? { areaTratadaM2: borrador.configServicio.areaTratarM2 } : {}),
  };
  return sincronizarActaConFormulario(nueva, formulario, tecnico);
}

export const FormularioCampoScreen: React.FC<FormularioCampoScreenProps> = ({
  onVolver,
  onAbrirPlanillaDrt,
  formularioInicial,
  proyectoId,
  fuentePlanos,
  depsMapa: depsMapaProp,
  archivosRepo,
  capturadorFotos,
  preferenciasRepo,
  catalogosRepo,
  configuracionRepo,
}) => {
  const { usuario, token } = useAuthStore();
  const borrador = useBorradorStore((state) => state.borrador);
  const revisionRemota = useBorradorStore((state) => state.revisionRemota);
  const borradorRef = useRef(borrador);
  borradorRef.current = borrador;
  const actualizarCampo = useBorradorStore((state) => state.actualizarCampo);
  const actualizarUnificado = useBorradorStore((state) => state.actualizarUnificado);
  const finalizarServicioCampo = useBorradorStore((state) => state.finalizarServicioCampo);
  const finalizarServicioUnificado = useBorradorStore((state) => state.finalizarServicioUnificado);
  const repoArchivos = useMemo(() => archivosRepo ?? new ArchivosLocalRepository(), [archivosRepo]);

  const [guardandoBorrador, setGuardandoBorrador] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [finalizado, setFinalizado] = useState(false);
  const [confirmacion, setConfirmacion] = useState<'borrador' | 'firma' | null>(null);
  const [errorValidacion, setErrorValidacion] = useState<string | null>(null);
  const [modalFirmaVisible, setModalFirmaVisible] = useState(false);
  const [firmaInternaObjetivo, setFirmaInternaObjetivo] = useState<'tecnico' | 'supervisor' | null>(null);
  const [firmaHabitual, setFirmaHabitual] = useState<{ tecnicoId: string; firma: string } | null>(null);
  const [firmaParaGuardar, setFirmaParaGuardar] = useState<{ tecnicoId: string; servicioId: string; firma: string } | null>(null);
  const repoPreferencias = useMemo(() => preferenciasRepo ?? new PreferenciasTecnicoRepository(), [preferenciasRepo]);

  // Inicializar estado del formulario con borrador activo o inicial (sin datos ficticios)
  const [formularioEditado, setFormulario] = useState<FormularioConInsumoCebo>(() =>
    construirFormularioInicial(borrador, usuario, formularioInicial),
  );
  const [acta, setActa] = useState<ActaServicioDrtBorrador>(() =>
    construirActaInicial(borrador, formularioEditado, usuario),
  );
  const estaBloqueada = Boolean(borrador?.bloqueada) || Boolean(acta.cerradaEnRevision) || finalizado;
  const { planillaEstaciones, primeraVisita } = acta;
  const formularioSinNivel = useMemo(() => estaBloqueada
    ? formularioEditado
    : proponerSinAplicacionDrt(
      propagarCeboAlInsumo(formularioEditado, { planillaEstaciones, primeraVisita }),
      { planillaEstaciones, primeraVisita },
    ),
  [formularioEditado, planillaEstaciones, primeraVisita, estaBloqueada]);

  // Catálogos de texto descargados en la última sincronización (sin conexión se usa la copia; sin copia, el catálogo de la app).
  const [catalogosTexto, setCatalogosTexto] = useState<CatalogoTexto[] | null>(null);
  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const guardados = await (catalogosRepo ?? new CatalogosTextoCacheRepository()).obtener();
        if (vigente) setCatalogosTexto(guardados);
      } catch {
        // Sin acceso a la copia local se queda el catálogo escrito en la app.
      }
    })();
    return () => {
      vigente = false;
    };
  }, [catalogosRepo]);
  const opcionesCatalogo = useMemo(
    () => opcionesCatalogoCampo(catalogosTexto, formularioSinNivel.tipoServicio, formularioSinNivel.hallazgos),
    [catalogosTexto, formularioSinNivel.tipoServicio, formularioSinNivel.hallazgos],
  );
  // D2a-11: en DRT el nivel de infestación viene sugerido por el consumo de las estaciones; el técnico lo puede cambiar.
  const formulario = useMemo(() => estaBloqueada
    ? formularioSinNivel
    : proponerNivelInfestacionDrt(formularioSinNivel, { planillaEstaciones, primeraVisita }, opcionesCatalogo.nivelesInfestacion),
  [formularioSinNivel, planillaEstaciones, primeraVisita, estaBloqueada, opcionesCatalogo.nivelesInfestacion]);
  const nivelSugerido = formulario.tipoServicio === 'DRT' && !estaBloqueada
    ? nivelInfestacionSugerido(planillaEstaciones, opcionesCatalogo.nivelesInfestacion, primeraVisita)
    : undefined;
  // §5.1: causas de malas condiciones para el panel de estaciones (catálogo editable).
  useEffect(() => {
    useEtiquetasFormulario.getState().establecerCausas(opcionesCatalogo.causasMalasCondiciones);
  }, [opcionesCatalogo.causasMalasCondiciones]);
  const labelsCebo = useLabelsCebo();

  // §4.5, §13: etiquetas de códigos fijos y campos personalizados de la última descarga (sin señal, la copia local).
  // Los campos se congelan en el borrador con su definición; un formulario ya cerrado no se toca.
  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const configuracion = await (configuracionRepo ?? new ConfiguracionFormularioCacheRepository()).obtener();
        if (!vigente || !configuracion) return;
        useEtiquetasFormulario.getState().establecer(configuracion.etiquetas);
        if (borradorRef.current?.bloqueada) return;
        setFormulario((prev) => {
          if (prev.estado !== 'BORRADOR') return prev;
          const campos = sincronizarCamposPersonalizados(prev, configuracion.camposPersonalizados);
          return JSON.stringify(campos) === JSON.stringify(prev.camposPersonalizados ?? []) ? prev : { ...prev, camposPersonalizados: campos };
        });
      } catch {
        // Sin acceso a la copia local: etiquetas de fábrica y sin campos extra.
      }
    })();
    return () => {
      vigente = false;
    };
  }, [configuracionRepo]);

  const esDrt = formulario.tipoServicio === 'DRT';
  const tecnicoNombre = usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Técnico Operador';
  const tecnicoCargo = usuario?.cargo;

  // Al continuar un borrador la pantalla no recibe `proyectoId` (no hay visita ni sede elegidas): se toma del formulario guardado.
  const proyectoIdEfectivo = proyectoId ?? formulario.proyectoId ?? borrador?.configServicio?.proyectoId;
  const fuentePlanosEfectiva = useMemo<FuentePlanos | undefined>(() => {
    if (!esDrt) return undefined;
    if (fuentePlanos) return fuentePlanos;
    if (!proyectoIdEfectivo) return undefined;
    const cliente = new MobileApiClient();
    return {
      obtener: (id) => cliente.listarPlanos(id, token || undefined),
      cache: new PlanosCacheRepository(),
    };
  }, [esDrt, fuentePlanos, proyectoIdEfectivo, token]);
  const { planos: planosServidor } = usePlanosProyecto(
    esDrt ? proyectoIdEfectivo : undefined,
    fuentePlanosEfectiva,
  );
  const depsMapa = useMemo<DepsMapa | undefined>(() => {
    if (!esDrt || !proyectoIdEfectivo) return undefined;
    if (depsMapaProp) return depsMapaProp;
    return fuentePlanos ? undefined : crearDepsMapaPorDefecto(token, usuario?.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esDrt, proyectoIdEfectivo, depsMapaProp, fuentePlanos, token]);
  const mapaMurino = useMapaMurino(esDrt ? proyectoIdEfectivo : undefined, planosServidor, depsMapa);

  const estaBloqueadaRef = useRef(estaBloqueada);
  estaBloqueadaRef.current = estaBloqueada;

  const setFormularioDrt = useCallback<React.Dispatch<React.SetStateAction<FormularioCampo>>>((cambio) => {
    setFormulario((prev) => {
      const siguiente = typeof cambio === 'function' ? cambio(prev) : cambio;
      const insumoCebo = prev.drtLocal?.insumoCebo;
      // El editor DRT normaliza los datos de la visita. Conserva aquí la vinculación del insumo.
      if (!insumoCebo || !siguiente.drtLocal) return siguiente;
      const drtLocal = { ...siguiente.drtLocal, insumoCebo };
      return { ...siguiente, drtLocal };
    });
  }, []);
  const drtUi = useDrtLocal({ formulario, setFormulario: setFormularioDrt, setActa, estaciones: acta.planillaEstaciones, estaBloqueadaRef, tecnicoNombre });

  // Los totales de Resultados DRT se calculan desde las estaciones, salvo los que el técnico corrigió a mano.
  const actaSincronizada = useMemo(() => {
    const base = sincronizarActaConFormulario(acta, formulario, {
      nombre: tecnicoNombre,
      cargo: tecnicoCargo,
    });
    return esDrt ? aplicarResultadosCalculados(base, drtUi.drtLocal.resultadosManual) : base;
  }, [acta, formulario, tecnicoNombre, tecnicoCargo, esDrt, drtUi.drtLocal.resultadosManual]);

  const scrollRef = useRef<ScrollView>(null);
  // La clave conserva el paso al cambiar la numeración del formulario.
  const [pasoInicial] = useState(() =>
    numeroPasoGuardado(
      pasosCampo(formulario.requiereCertificado, formulario.tipoServicio === 'DRT'),
      borrador?.pasoActualClave,
      borrador?.pasoActual,
    ),
  );
  const [paso, setPaso] = useState(pasoInicial);
  // Los pasos ya abiertos antes de salir siguen figurando revisados al continuar (y tras reiniciar la app).
  const [visitados, setVisitados] = useState<Record<number, boolean>>(() =>
    pasosVisitadosIniciales(
      pasosCampo(formulario.requiereCertificado, formulario.tipoServicio === 'DRT'),
      borrador?.pasosVisitados,
      pasoInicial,
    ),
  );
  const [listaPasosAbierta, setListaPasosAbierta] = useState(false);
  const [intentoCierre, setIntentoCierre] = useState(false);
  const [equiposExpandidos, setEquiposExpandidos] = useState(false);
  const [detallesDiagnosticoAbiertos, setDetallesDiagnosticoAbiertos] = useState(false);
  const [observacionAbierta, setObservacionAbierta] = useState(true);
  const observacionSupervisor = borrador?.configServicio?.observacionSupervisor?.trim();

  const pasos = useMemo(
    () => pasosCampo(formulario.requiereCertificado, esDrt),
    [formulario.requiereCertificado, esDrt],
  );
  const totalPasos = pasos.length;
  const pasoActualNumero = Math.min(paso, totalPasos);
  const pasoActivo = pasos[pasoActualNumero - 1] ?? pasos[0];
  const esUltimoPaso = pasoActualNumero === totalPasos;

  const erroresActuales = useMemo(() => validarCierre(formulario), [formulario]);
  const erroresCamposVisibles = useMemo(
    () => (intentoCierre ? validarCamposCierre(formulario) : {}),
    [intentoCierre, formulario],
  );
  const errorCampo = (clave: string): string | null => erroresCamposVisibles[clave] ?? null;

  const faltantesDrt = useMemo(
    () => (esDrt ? calcularFaltantes(actaSincronizada) : []),
    [esDrt, actaSincronizada],
  );
  const faltantesDrtVisibles = useMemo(
    () => (intentoCierre ? faltantesDrt : []),
    [intentoCierre, faltantesDrt],
  );
  const resumenPasos = useMemo(
    () => resumirPasosCampo(pasos, erroresActuales, visitados, intentoCierre, faltantesDrt),
    [pasos, erroresActuales, visitados, intentoCierre, faltantesDrt],
  );

  // Total en vivo de campos faltantes (para la tira inferior y el botón de revisión).
  const totalFaltantesEnVivo = useMemo(() => {
    if (!intentoCierre) return 0;
    const camposBase = Object.keys(erroresCamposVisibles).length;
    const drtUnicos = faltantesDrtVisibles.filter(
      (f) => clavePasoDeFaltanteDrt(f) !== 'conformidad',
    ).length;
    return camposBase + drtUnicos;
  }, [intentoCierre, erroresCamposVisibles, faltantesDrtVisibles]);

  const { width: anchoVentana, height: altoVentana } = useWindowDimensions();
  const estacionesUi = useEstacionesDrt({
    acta: actaSincronizada,
    setActa,
    estaBloqueadaRef,
    tecnicoNombre,
    faltantes: faltantesDrt,
    faltantesVisibles: faltantesDrtVisibles,
    scrollRef,
    ceboVisitaRef: drtUi.ceboVisitaRef,
    onClaveCambiada: drtUi.renombrarEstacion,
    // Celular: el recorrido arranca sin estación elegida (plano a todo el alto); tablet: elige la primera pendiente.
    autoSeleccionar: disposicionRecorrido(anchoVentana, altoVentana) === 'tablet',
  });
  const { handleCambiarActividad } = estacionesUi;

  const resultadosCalculados = useMemo(
    () => calcularResultadosDrt(actaSincronizada.planillaEstaciones),
    [actaSincronizada.planillaEstaciones],
  );
  const [condicionesAbiertas, setCondicionesAbiertas] = useState(() =>
    !esDrt && Boolean(formulario.temperatura || formulario.humedad || formulario.viento),
  );

  const errorDrtDe = (campo: string): string | null =>
    faltantesDrtVisibles.find((f) => f.campo === campo)?.mensaje ?? null;

  // Cada paso empieza arriba del todo.
  useEffect(() => {
    try {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch {
      // Sin ScrollView montado no hay nada que desplazar.
    }
  }, [pasoActualNumero]);

  const irAlPaso = useCallback(
    (numero: number) => {
      const destino = Math.min(totalPasos, Math.max(1, numero));
      if (pasos[destino - 1]?.clave === 'conformidad' && !estaBloqueadaRef.current) {
        const horaFin = horaAhora();
        setFormulario((prev) => prev.horaFin?.trim() ? prev : { ...prev, horaFin });
      }
      setPaso(destino);
      void useBorradorStore.getState().guardarPasoActual(destino, pasos[destino - 1]?.clave);
      setVisitados((prev) => (prev[destino] ? prev : { ...prev, [destino]: true }));
      setListaPasosAbierta(false);
    },
    [totalPasos, pasos],
  );
  const ultimoFormularioRef = useRef(formulario);
  ultimoFormularioRef.current = formulario;
  const ultimaActaRef = useRef(actaSincronizada);
  ultimaActaRef.current = actaSincronizada;
  const esDrtRef = useRef(esDrt);
  esDrtRef.current = esDrt;
  const servicioIdCargadoRef = useRef<string>(formulario.servicioId);
  const actividadAutoRef = useRef<string | null>(null);
  const tipoTrampaAutoRef = useRef<boolean>(false);
  const montadoRef = useRef(true);
  const finalizandoRef = useRef(false);
  const finalizadoRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mensajeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardadoEnCursoRef = useRef<Promise<boolean> | null>(null);
  const guardadoFirmaEnCursoRef = useRef<Promise<void> | null>(null);
  const firmaAutoAplicadaRef = useRef<string | null>(null);
  const guardadoInmediatoRef = useRef(false);

  const mostrarConfirmacion = (tipo: 'borrador' | 'firma') => {
    if (!montadoRef.current) return;
    if (mensajeTimerRef.current !== null) clearTimeout(mensajeTimerRef.current);
    setConfirmacion(tipo);
    mensajeTimerRef.current = setTimeout(() => {
      mensajeTimerRef.current = null;
      setConfirmacion(null);
    }, 4000);
  };

  const usuarioId = usuario?.id ?? borrador?.usuarioId;

  const cancelarAutoGuardado = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  // Guarda ya lo que el autoguardado tenía pendiente (cambios de los últimos 1,5 s). Se usa al salir de la pantalla y
  // cuando la app pasa a segundo plano: Android puede cerrarla sin aviso y esos cambios se perderían.
  const guardarPendienteAhoraRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      guardarPendienteAhoraRef.current();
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
      tipoTrampaAutoRef.current = false;
      const nuevoForm = construirFormularioInicial(borrador, usuario);
      setFormulario(nuevoForm);
      setActa(construirActaInicial(borrador, nuevoForm, usuario));
      const pasoGuardado = numeroPasoGuardado(
        pasosCampo(nuevoForm.requiereCertificado, nuevoForm.tipoServicio === 'DRT'),
        borrador.pasoActualClave,
        borrador.pasoActual,
      );
      setPaso(pasoGuardado);
      setVisitados(
        pasosVisitadosIniciales(
          pasosCampo(nuevoForm.requiereCertificado, nuevoForm.tipoServicio === 'DRT'),
          borrador.pasosVisitados,
          pasoGuardado,
        ),
      );
      setListaPasosAbierta(false);
      setIntentoCierre(false);
    }
  }, [borrador, formularioInicial, usuario]);

  // Reflejar fusiones remotas LWW de estaciones/acta DRT (§8.2, GAF-37)
  useEffect(() => {
    if (revisionRemota === 0 || !esDrtRef.current) {
      return;
    }
    const borradorActual = borradorRef.current;
    if (borradorActual?.servicioId === ultimoFormularioRef.current.servicioId && borradorActual.datosDrt) {
      cancelarAutoGuardado();
      setActa(
        sincronizarActaConFormulario(borradorActual.datosDrt, ultimoFormularioRef.current, {
          nombre: tecnicoNombre,
          cargo: tecnicoCargo,
        }),
      );
    }
  }, [revisionRemota, cancelarAutoGuardado, tecnicoNombre, tecnicoCargo]);

  // Guarda el formulario (y el acta DRT si aplica) en SQLite. Nunca escribe si no hay servicioId válido o si está cerrando/cerrado.
  const guardarFormulario = useCallback(
    async (
      formularioAGuardar: FormularioCampo,
      actaAGuardar?: ActaServicioDrtBorrador,
    ): Promise<boolean> => {
      if (guardadoFirmaEnCursoRef.current) {
        await guardadoFirmaEnCursoRef.current;
      }
      if (
        finalizandoRef.current ||
        finalizadoRef.current ||
        !formularioAGuardar.servicioId.trim()
      ) {
        return false;
      }
      const metadata = {
        usuarioId,
        clienteRazonSocial: formularioAGuardar.clienteRazon,
        sedeNombre: formularioAGuardar.proyectoNombre,
        servicioTipo: formularioAGuardar.servicioEtiqueta,
        tecnicoId: usuarioId,
        tecnicoNombre,
        tecnicoCargo,
      };
      const promesa =
        formularioAGuardar.tipoServicio === 'DRT'
          ? actualizarUnificado(
              formularioAGuardar,
              actaAGuardar ?? ultimaActaRef.current,
              metadata,
            )
          : actualizarCampo(formularioAGuardar, metadata);
      guardadoEnCursoRef.current = promesa;
      try {
        return await promesa;
      } finally {
        if (guardadoEnCursoRef.current === promesa) {
          guardadoEnCursoRef.current = null;
        }
      }
    },
    [actualizarCampo, actualizarUnificado, usuarioId, tecnicoNombre, tecnicoCargo],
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
    // Tras agregar o quitar una foto se guarda enseguida: la foto ya está en el teléfono y el formulario debe saberlo.
    const espera = guardadoInmediatoRef.current ? 0 : 1500;
    guardadoInmediatoRef.current = false;
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (finalizandoRef.current || finalizadoRef.current) {
        return;
      }
      guardarFormulario(ultimoFormularioRef.current, ultimaActaRef.current).then((ok) => {
        if (!montadoRef.current || finalizandoRef.current || finalizadoRef.current) {
          return;
        }
        if (!ok) {
          setErrorValidacion(
            'No se pudo guardar en el teléfono. No cierre la app y avise a soporte.',
          );
        }
      });
    }, espera);

    return cancelarAutoGuardado;
  }, [formulario, acta, finalizado, guardarFormulario, cancelarAutoGuardado]);

  guardarPendienteAhoraRef.current = () => {
    if (autoSaveTimerRef.current === null) return;
    cancelarAutoGuardado();
    if (finalizandoRef.current || finalizadoRef.current) return;
    void guardarFormulario(ultimoFormularioRef.current, ultimaActaRef.current);
  };

  useEffect(() => {
    if (typeof AppState?.addEventListener !== 'function') return undefined;
    const suscripcion = AppState.addEventListener('change', (estado) => {
      if (estado === 'background' || estado === 'inactive') guardarPendienteAhoraRef.current();
    });
    return () => suscripcion?.remove?.();
  }, []);

  // Manejo de cambios en el formulario (los errores de campo se actualizan en vivo al corregir)
  const cambiar = useCallback(<K extends keyof FormularioCampo>(campo: K, valor: FormularioCampo[K]) => {
    setFormulario((prev) => (campo === 'areas'
      ? cambiarAreasAtendidas(prev, String(valor ?? ''))
      : { ...prev, [campo]: valor }));
    setErrorValidacion(null);
  }, []);

  const cambiarInsumo = (insumoId: string, cambio: Partial<InsumoAplicado>) => {
    if (estaBloqueadaRef.current) return;
    setFormulario((prev) => {
      const editado = editarInsumoAplicado(propagarCeboAlInsumo(prev, acta), insumoId, cambio);
      // Marcar un insumo como aplicado deja sin efecto «Sin aplicación en esta visita» (D2b).
      return cambio.aplicado === true && editado.sinAplicacion ? { ...editado, sinAplicacion: false } : editado;
    });
    setErrorValidacion(null);
  };

  const cambiarCantidadLote = (insumoId: string, lote: string, cantidad: string) => {
    if (estaBloqueadaRef.current) return;
    setFormulario((prev) => editarCantidadLoteAdicional(propagarCeboAlInsumo(prev, acta), insumoId, lote, cantidad));
    setErrorValidacion(null);
  };

  const cambiarSinAplicacion = (sinAplicacion: boolean) => {
    if (estaBloqueadaRef.current) return;
    setFormulario((prev) => {
      const marcado = marcarSinAplicacion(propagarCeboAlInsumo(prev, acta), sinAplicacion);
      if (!marcado.drtLocal) return marcado;
      // En DRT la elección a mano ya no se propone sola; el cebo no vuelve a marcarse «Aplicado» por sí mismo.
      const vinculo = marcado.drtLocal.insumoCebo;
      return {
        ...marcado,
        drtLocal: {
          ...marcado.drtLocal,
          sinAplicacionManual: true,
          ...(vinculo && sinAplicacion ? { insumoCebo: { ...vinculo, manuales: [...new Set([...vinculo.manuales, 'aplicado' as const])] } } : {}),
        },
      };
    });
    setErrorValidacion(null);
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
  };

  const cambiarCampoPersonalizado = (campoId: string, valor: Parameters<typeof cambiarValorCampo>[2]) => {
    setFormulario((prev) => ({ ...prev, camposPersonalizados: cambiarValorCampo(prev.camposPersonalizados ?? [], campoId, valor) }));
    setErrorValidacion(null);
  };

  const cambiarZona = (hallazgo: string, zona: string) => {
    setFormulario((prev) => ({ ...prev, hallazgosZona: cambiarZonaHallazgo(prev.hallazgosZona, hallazgo, zona) }));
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
      // §4.12: un hallazgo desmarcado pierde su zona.
      const zonas = campo === 'hallazgos' && existe ? { hallazgosZona: cambiarZonaHallazgo(prev.hallazgosZona, item, '') } : {};
      return { ...prev, [campo]: nuevos, ...zonas };
    });
  };

  // DNI y cargo del técnico logueado: lo recordado en este teléfono manda; si no hay nada, los de la sesión.
  const { cargo: cargoSesion, dni: dniSesion } = personalPorDefectoDe(usuario);
  const tecnicoId = usuario?.id;
  const tecnicoResponsable = tecnicoResponsableDe(formulario);
  const responsableEsUsuario = Boolean(tecnicoId && tecnicoResponsable?.nombre === tecnicoNombre);
  const firmaGuardada = responsableEsUsuario && firmaHabitual && firmaHabitual.tecnicoId === tecnicoId
    ? firmaHabitual.firma
    : undefined;
  useEffect(() => {
    if (firmaGuardada && !estaBloqueada && responsableEsUsuario && !formulario.firmaTecnico &&
      firmaAutoAplicadaRef.current !== formulario.servicioId) {
      firmaAutoAplicadaRef.current = formulario.servicioId;
      cambiar('firmaTecnico', firmaGuardada);
    }
  }, [firmaGuardada, estaBloqueada, responsableEsUsuario, formulario.servicioId, formulario.firmaTecnico, cambiar]);

  const puedeGuardarFirma = responsableEsUsuario && firmaParaGuardar !== null &&
    firmaParaGuardar.tecnicoId === tecnicoId && firmaParaGuardar.servicioId === formulario.servicioId &&
    firmaParaGuardar.firma === formulario.firmaTecnico && firmaParaGuardar.firma !== firmaGuardada;
  useEffect(() => {
    if (!tecnicoId) return undefined;
    let vigente = true;
    const aplicar = (p: PreferenciasTecnico) => {
      if (!vigente || estaBloqueadaRef.current) return;
      setFirmaHabitual(p.firmaDataUri && esFirmaDataUriValida(p.firmaDataUri)
        ? { tecnicoId, firma: p.firmaDataUri.trim() }
        : null);
      setFormulario((prev) =>
        prellenarTecnico(
          prev,
          tecnicoNombre,
          { cargo: p.cargo ?? cargoSesion, dni: p.dni ?? dniSesion },
          { cargo: cargoSesion, dni: dniSesion },
        ),
      );
    };
    repoPreferencias.obtener(tecnicoId).then(aplicar, () => aplicar({}));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tecnicoId, formulario.servicioId, repoPreferencias]);

  const recordarPreferencias = (cambios: PreferenciasTecnico) => {
    if (!tecnicoId || Object.keys(cambios).length === 0) return;
    repoPreferencias.guardar(tecnicoId, cambios).catch(() => {
      // Recordarlo es una comodidad: si no se puede guardar, el servicio sigue igual.
    });
  };

  const cambiarIntegrantes = (siguientes: IntegrantePersonal[]) => {
    setFormulario((prev) => {
      const actualizado = conIntegrantes(prev, siguientes);
      // Una firma habitual pertenece al usuario que la guardó.
      if (firmaGuardada && actualizado.firmaTecnico === firmaGuardada &&
        tecnicoResponsableDe(actualizado)?.nombre !== tecnicoNombre) {
        actualizado.firmaTecnico = null;
      }
      // Sin integrante Supervisor ya no hay firma de supervisor que enviar.
      return hayIntegranteSupervisor(actualizado) ? actualizado : { ...actualizado, firmaSupervisor: null };
    });
    setErrorValidacion(null);
    const yo = siguientes.find((i) => i.nombre === tecnicoNombre);
    if (yo) {
      recordarPreferencias({
        ...(esDniValido(yo.dni) ? { dni: yo.dni.trim() } : {}),
        ...(yo.cargo.trim() ? { cargo: yo.cargo.trim() } : {}),
      });
    }
  };

  const handleConfirmarFirmaInterna = (firmaDataUri: string) => {
    const objetivo = firmaInternaObjetivo;
    setFirmaInternaObjetivo(null);
    if (objetivo === 'tecnico') {
      cambiar('firmaTecnico', firmaDataUri);
      setFirmaParaGuardar(tecnicoId && responsableEsUsuario
        ? { tecnicoId, servicioId: formulario.servicioId, firma: firmaDataUri }
        : null);
    } else if (objetivo === 'supervisor') {
      cambiar('firmaSupervisor', firmaDataUri);
    }
  };

  const usarFirmaGuardada = () => {
    if (!firmaGuardada || estaBloqueadaRef.current) return;
    cambiar('firmaTecnico', firmaGuardada);
    mostrarConfirmacion('firma');
  };

  const guardarFirmaHabitual = async () => {
    const firma = formulario.firmaTecnico;
    if (!tecnicoId || !puedeGuardarFirma || !firma || estaBloqueadaRef.current) return;
    try {
      await repoPreferencias.guardarFirmaHabitual(tecnicoId, firma);
      if (montadoRef.current && useAuthStore.getState().usuario?.id === tecnicoId) {
        setFirmaHabitual({ tecnicoId, firma });
      }
    } catch {
      if (montadoRef.current && useAuthStore.getState().usuario?.id === tecnicoId) {
        avisar('No se pudo guardar la firma habitual. La firma de este servicio sigue registrada; puede volver a intentar.', { tipo: 'error' });
      }
    }
  };

  const actualizarCampoActa = useCallback((
    updater: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador,
  ) => {
    if (estaBloqueadaRef.current) return;
    setActa(updater);
    setErrorValidacion(null);
  }, []);

  const { actividad, tipoTrampa, planillaEstaciones: estacionesParaInferir } = actaSincronizada;
  const { servicioId, prellenadoDesdeFecha } = formulario;
  useEffect(() => {
    if (!esDrt || estaBloqueada || servicioId !== servicioIdCargadoRef.current) return;
    if (actividad || !prellenadoDesdeFecha || actividadAutoRef.current === servicioId) return;
    actividadAutoRef.current = servicioId;
    handleCambiarActividad('MONITOREO');
  }, [esDrt, estaBloqueada, servicioId, actividad, prellenadoDesdeFecha, handleCambiarActividad]);

  useEffect(() => {
    if (!esDrt || estaBloqueada || servicioId !== servicioIdCargadoRef.current) return;
    if (tipoTrampa || tipoTrampaAutoRef.current) return;
    const inferido = inferirTipoTrampaDesdeEstaciones(estacionesParaInferir);
    // El contrato del acta solo permite los tipos individuales y NINGUNA.
    if (!inferido || inferido === 'OTRA') return;
    tipoTrampaAutoRef.current = true;
    actualizarCampoActa((p) => (p.tipoTrampa ? p : { ...p, tipoTrampa: inferido }));
  }, [esDrt, estaBloqueada, servicioId, tipoTrampa, estacionesParaInferir, actualizarCampoActa]);

  const toggleEspecieRoedor = (esp: EspecieRoedorDrt) => {
    actualizarCampoActa((prev) => alternarEspecieRoedor(prev, esp));
  };

  const limpiarArchivoFirmaDrt = async () => {
    const archivoPrevioId = ultimaActaRef.current.firmas.firmaArchivoId;
    if (archivoPrevioId) {
      try {
        await repoArchivos.eliminar(archivoPrevioId);
      } catch {
        // El archivo puede no existir ya en disco.
      }
    }
    setActa((prev) => ({
      ...prev,
      firmas: {
        ...prev.firmas,
        firmaDigitalBase64: undefined,
        firmaArchivoId: undefined,
        firmaRutaLocalRelativa: undefined,
      },
    }));
  };

  const handleConfirmarFirma = async (firmaDataUri: string) => {
    cambiar('firma', firmaDataUri);
    // Fecha y hora de la firma del cliente para el acta y el informe (requisito 18).
    cambiar('firmaClienteEn', new Date().toISOString());
    setModalFirmaVisible(false);

    if (!esDrtRef.current) {
      return;
    }

    const servicioId = ultimoFormularioRef.current.servicioId.trim();
    if (!servicioId) {
      setActa((prev) => ({
        ...prev,
        firmas: {
          ...prev.firmas,
          firmaDigitalBase64: firmaDataUri,
          firmaArchivoId: undefined,
          firmaRutaLocalRelativa: undefined,
          responsableNoDisponible: false,
        },
      }));
      return;
    }

    const tarea = (async () => {
      const archivoPrevioId = ultimaActaRef.current.firmas.firmaArchivoId;
      try {
        const firmaGuardada = await repoArchivos.guardarFirma({
          inspectionId: servicioId,
          firmaBase64: firmaDataUri,
          firmanteNombre: ultimoFormularioRef.current.firmanteNombre,
          firmanteCargo: ultimoFormularioRef.current.firmanteCargo,
          actorId: usuario?.id,
        });
        if (archivoPrevioId && archivoPrevioId !== firmaGuardada.file_id) {
          try {
            await repoArchivos.eliminar(archivoPrevioId);
          } catch {
            // El archivo nuevo ya quedó durable en disco y SQLite.
          }
        }
        const firmasActualizadas = {
          ...ultimaActaRef.current.firmas,
          firmaDigitalBase64: undefined,
          firmaArchivoId: firmaGuardada.file_id,
          firmaRutaLocalRelativa: firmaGuardada.local_path_relative,
          responsableNoDisponible: false,
        };
        ultimaActaRef.current = {
          ...ultimaActaRef.current,
          firmas: firmasActualizadas,
        };
        setActa((prev) => ({
          ...prev,
          firmas: {
            ...prev.firmas,
            firmaDigitalBase64: undefined,
            firmaArchivoId: firmaGuardada.file_id,
            firmaRutaLocalRelativa: firmaGuardada.local_path_relative,
            responsableNoDisponible: false,
          },
        }));
      } catch {
        // Si el guardado binario falla en un entorno sin storage, conservar el data URI como respaldo.
        setActa((prev) => ({
          ...prev,
          firmas: {
            ...prev.firmas,
            firmaDigitalBase64: firmaDataUri,
            responsableNoDisponible: false,
          },
        }));
      }
    })();

    guardadoFirmaEnCursoRef.current = tarea;
    try {
      await tarea;
    } finally {
      if (guardadoFirmaEnCursoRef.current === tarea) {
        guardadoFirmaEnCursoRef.current = null;
      }
    }
  };

  const confirmarBorrarFirma = () => {
    Alert.alert('¿Borrar la firma del cliente?', 'Tendrá que pedirle que firme de nuevo.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar firma',
        style: 'destructive',
        onPress: () => {
          cambiar('firma', null);
          if (esDrtRef.current) {
            void limpiarArchivoFirmaDrt();
          }
        },
      },
    ]);
  };

  const handleGuardarBorrador = async () => {
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }
    cancelarAutoGuardado();
    setGuardandoBorrador(true);
    try {
      const ok = await guardarFormulario(ultimoFormularioRef.current);
      if (!ok) {
        throw new Error('No se pudo guardar el formulario en el teléfono');
      }
      mostrarConfirmacion('borrador');
    } catch {
      if (montadoRef.current) setErrorValidacion('No se pudo guardar el borrador. Vuelve a intentarlo.');
    } finally {
      if (montadoRef.current) setGuardandoBorrador(false);
    }
  };

  const pasosConErrorNumeros = useMemo(
    () => (intentoCierre ? resumenPasos.filter((r) => r.estado === 'faltan').map((r) => r.numero) : []),
    [intentoCierre, resumenPasos],
  );

  const siguientePasoFaltante = useMemo(() => {
    if (pasosConErrorNumeros.length === 0) return null;
    const posterior = pasosConErrorNumeros.find((n) => n > pasoActualNumero);
    return posterior ?? pasosConErrorNumeros[0];
  }, [pasosConErrorNumeros, pasoActualNumero]);

  const etiquetaIrAFaltante =
    siguientePasoFaltante !== null && siguientePasoFaltante !== pasoActualNumero
      ? `Ir al paso ${siguientePasoFaltante}`
      : 'Revisar aquí';

  const irAlSiguientePasoConError = () => {
    if (siguientePasoFaltante === null) return;
    if (siguientePasoFaltante !== pasoActualNumero) {
      irAlPaso(siguientePasoFaltante);
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
    const pasoDestino = pasos[siguientePasoFaltante - 1];
    if (pasoDestino?.clave === 'drt_estaciones') {
      const faltanteEst = faltantesDrt.find((f) => f.campo.startsWith('estacion.'));
      const claveFaltante = faltanteEst ? claveEstacionDeFaltante(faltanteEst.campo) : undefined;
      if (claveFaltante !== undefined) {
        estacionesUi.seleccionarEstacion(claveFaltante);
      }
    }
  };

  const handleCerrarInspeccion = () => {
    if (finalizandoRef.current || finalizadoRef.current) {
      return;
    }

    const actual = ultimoFormularioRef.current;
    const formActual = actual.horaFin?.trim() || estaBloqueadaRef.current
      ? actual
      : { ...actual, horaFin: horaAhora() };
    if (formActual !== actual) {
      setFormulario((prev) => ({ ...prev, horaFin: formActual.horaFin }));
    }
    const actaActual = sincronizarActaConFormulario(ultimaActaRef.current, formActual, {
      nombre: tecnicoNombre,
      cargo: tecnicoCargo,
    });
    const errores = validarCierre(formActual);

    const faltantesActa = esDrtRef.current ? calcularFaltantes(actaActual) : [];
    const parseActa = esDrtRef.current ? ActaServicioDrtSchema.safeParse(actaActual) : null;
    const tieneErroresCampo = Object.keys(errores).length > 0;
    const tieneErroresDrt =
      esDrtRef.current && (faltantesActa.length > 0 || (parseActa !== null && !parseActa.success));

    if (tieneErroresCampo || tieneErroresDrt) {
      const primerPaso = primerPasoConError(pasos, errores, faltantesActa);
      const primerFaltanteDrt = primerPaso
        ? faltantesActa.find((f) => clavePasoDeFaltanteDrt(f) === primerPaso.clave)
        : faltantesActa[0];

      // Sin AlertBanner redundante arriba: la tira inferior y cada campo marcado indican exactamente qué falta.
      setErrorValidacion(null);
      setIntentoCierre(true);
      if (primerPaso) {
        irAlPaso(primerPaso.numero);
        if (primerPaso.clave === 'drt_estaciones' && primerFaltanteDrt) {
          const claveFaltante = claveEstacionDeFaltante(primerFaltanteDrt.campo);
          if (claveFaltante !== undefined) {
            estacionesUi.seleccionarEstacion(claveFaltante);
          }
        }
      }
      return;
    }

    if (esDrtRef.current) {
      for (const foto of formActual.fotos || []) {
        if (foto.tamanoBytes > MAX_TAMANO_FOTO_BYTES) {
          setErrorValidacion(
            `La foto ${foto.nombre} supera 1 MB (${Math.round(foto.tamanoBytes / 1024)} KB). Elimínela o tome una más liviana.`,
          );
          avisar(`La foto ${foto.nombre} supera el tamaño máximo de 1 MB.`, { tipo: 'error' });
          return;
        }
      }
    }

    // Validar UUID del servicio y sesión del técnico antes de encolar en sync_outbox (F6)
    const agregadoIdCheck = OperacionSyncSchema.shape.agregadoId.safeParse(formActual.servicioId);
    if (!agregadoIdCheck.success) {
      avisar('No se reconoce este servicio. Vuelva a iniciar la visita desde la agenda.', { tipo: 'error' });
      return;
    }

    const actorIdCheck = OperacionSyncSchema.shape.actorId.safeParse(usuario?.id);
    if (!actorIdCheck.success) {
      avisar('No se pudo identificar al técnico. Vuelva a iniciar sesión e inténtelo otra vez.', { tipo: 'error' });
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
            setFinalizando(true);
            try {
              if (guardadoFirmaEnCursoRef.current) {
                await guardadoFirmaEnCursoRef.current;
              }
              if (guardadoEnCursoRef.current) {
                await guardadoEnCursoRef.current;
              }
              const ultimo = ultimoFormularioRef.current;
              const formularioFinal = ultimo.horaFin?.trim() ? ultimo : { ...ultimo, horaFin: formActual.horaFin };
              if (esDrtRef.current) {
                const actaFinal = sincronizarActaConFormulario(
                  ultimaActaRef.current,
                  formularioFinal,
                  { nombre: tecnicoNombre, cargo: tecnicoCargo },
                );
                const parsedFinal = ActaServicioDrtSchema.parse(actaFinal);
                const actaParaCierre: ActaServicioDrt = {
                  ...conCamposMapa(parsedFinal, actaFinal),
                  cerradaEnRevision: true,
                  cerradoPor: tecnicoNombre,
                  actualizadoEn: new Date().toISOString(),
                  actualizadoPor: tecnicoNombre,
                };
                await finalizarServicioUnificado(
                  formularioFinal,
                  actaParaCierre,
                  actorId,
                  { encolarEstacionesIndividuales: true },
                );
              } else {
                await finalizarServicioCampo(formularioFinal, actorId);
              }
              finalizadoRef.current = true;
              setFinalizado(true);

              avisar('Servicio finalizado. Quedó guardado en este celular y se enviará cuando haya conexión; verá su estado en la agenda.', {
                tipo: 'exito',
              });
              onVolver();
            } catch (err: unknown) {
              finalizandoRef.current = false;
              const mensaje =
                err instanceof Error ? err.message : 'No se pudo cerrar la inspección.';
              setErrorValidacion(mensaje);
            } finally {
              if (montadoRef.current) {
                setFinalizando(false);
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

    const ok = await guardarFormulario(ultimoFormularioRef.current, ultimaActaRef.current);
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
        avisar('No se guardaron los últimos cambios. Inténtelo de nuevo antes de abrir la planilla DRT.', { tipo: 'error' });
        return;
      }
    }
    onAbrirPlanillaDrt();
  }, [cancelarAutoGuardado, guardarFormulario, onAbrirPlanillaDrt]);

  const firmarConformidad = () => {
    if (!formulario.firmanteNombre.trim() || !formulario.firmanteCargo.trim()) {
      avisar('Escriba el nombre y el cargo del contacto del cliente antes de pedirle la firma.', { tipo: 'error' });
      return;
    }

    setModalFirmaVisible(true);
  };

  // Solo se muestra resumen arriba cuando el error es de selección general del paso
  // (donde no hay un campo individual debajo con su propio texto inline).
  const mostrarResumenBloqueArriba =
    (pasoActivo.clave === 'personal' && formulario.personal.length === 0) ||
    (pasoActivo.clave === 'insumos' && !formulario.insumos.some((i) => i.aplicado) && !formulario.sinAplicacion);

  const errorPasoActual =
    intentoCierre && mostrarResumenBloqueArriba && pasoActivo.clave in erroresActuales
      ? erroresActuales[pasoActivo.clave as BloqueCierre]
      : undefined;

  const faltantesDrtPasoActual = useMemo(() => {
    if (!esDrt || faltantesDrtVisibles.length === 0) return [];
    // Datos, cebo y firmas muestran sus errores junto al control.
    if (pasoActivo.clave === 'personal' || pasoActivo.clave === 'conformidad') return [];
    return faltantesDrtVisibles.filter((f) => {
      if (f.campo.startsWith('estacion.')) return false;
      // Los controles de Resultados ya muestran sus propios errores.
      if (pasoActivo.clave === 'diagnostico' && f.seccion !== 6) return false;
      if (clavePasoDeFaltanteDrt(f) !== pasoActivo.clave) return false;
      return true;
    });
  }, [esDrt, faltantesDrtVisibles, pasoActivo.clave]);

  const hayErrorCondiciones = Boolean(intentoCierre && erroresActuales.condiciones);
  const resumenCondiciones = [
    formulario.temperatura ? `${formulario.temperatura} °C` : '',
    formulario.humedad ? `${formulario.humedad} %` : '',
    formulario.viento ? `${formulario.viento} km/h` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const renderCondiciones = () => (
    <SeccionPlegable
      testID="seccion-condiciones"
      titulo="Condiciones ambientales (opcional)"
      abierta={condicionesAbiertas || hayErrorCondiciones}
      onAlternar={() => setCondicionesAbiertas((v) => !(v || hayErrorCondiciones))}
      resumen={resumenCondiciones || 'No es obligatorio'}
    >
        <View style={styles.pasoCuerpo}>
          <View style={styles.filaTripleInput}>
            <View style={styles.campoTercio}>
              <Text style={styles.labelInput}>Temp. (°C)</Text>
              <TextInput
                testID="input-temperatura"
                style={[
                  styles.inputTexto,
                  errorCampo('condiciones.temperatura') ? styles.inputConError : null,
                ]}
                value={formulario.temperatura}
                onChangeText={(t) => cambiar('temperatura', t)}
                placeholder="Ej. 22"
                keyboardType="numeric"
                placeholderTextColor={TOKENS.placeholder}
              />
              {errorCampo('condiciones.temperatura') ? (
                <Text style={styles.textoErrorInline}>{errorCampo('condiciones.temperatura')}</Text>
              ) : null}
            </View>

            <View style={styles.campoTercio}>
              <Text style={styles.labelInput}>Humedad (%)</Text>
              <TextInput
                testID="input-humedad"
                style={[
                  styles.inputTexto,
                  errorCampo('condiciones.humedad') ? styles.inputConError : null,
                ]}
                value={formulario.humedad}
                onChangeText={(t) => cambiar('humedad', t)}
                placeholder="Ej. 65"
                keyboardType="numeric"
                placeholderTextColor={TOKENS.placeholder}
              />
              {errorCampo('condiciones.humedad') ? (
                <Text style={styles.textoErrorInline}>{errorCampo('condiciones.humedad')}</Text>
              ) : null}
            </View>

            <View style={styles.campoTercio}>
              <Text style={styles.labelInput}>Viento (km/h)</Text>
              <TextInput
                testID="input-viento"
                style={[
                  styles.inputTexto,
                  errorCampo('condiciones.viento') ? styles.inputConError : null,
                ]}
                value={formulario.viento}
                onChangeText={(t) => cambiar('viento', t)}
                placeholder="Ej. 10"
                keyboardType="numeric"
                placeholderTextColor={TOKENS.placeholder}
              />
              {errorCampo('condiciones.viento') ? (
                <Text style={styles.textoErrorInline}>{errorCampo('condiciones.viento')}</Text>
              ) : null}
            </View>
          </View>
        </View>

    </SeccionPlegable>
  );

  /** Cada paso con los campos que agregó el Administrador a sus bloques (§4.5). */
  const renderCuerpoPaso = () => {
    const campos = bloquesDelPaso(pasoActivo.clave).flatMap((bloque) =>
      camposDelPaso(formulario.camposPersonalizados, bloque),
    );
    if (campos.length === 0) return renderCuerpoPasoBase();
    return (
      <View>
        {renderCuerpoPasoBase()}
        <CamposPersonalizadosPaso
          campos={campos}
          onCambio={cambiarCampoPersonalizado}
          errorCampo={(clave) => errorCampo(clave) ?? undefined}
        />
      </View>
    );
  };

  const renderEquipos = () => {
    const equiposDisponibles = formulario.equiposCatalogo ?? [];
    const confirmados = equiposDisponibles.filter((eq) => formulario.equipos.includes(eq.id)).length;
    const todosVerificados = confirmados > 0 && confirmados === equiposDisponibles.length;
    const plegado = todosVerificados && !equiposExpandidos;
    return (
      <View style={styles.subseccionInsumos}>
        <Text style={styles.tituloSeccionDetalle} accessibilityRole="header">2. Equipos de GAFER asignados</Text>
        {todosVerificados ? (
          <Pressable
            testID="boton-plegar-equipos"
            onPress={() => setEquiposExpandidos((abiertos) => !abiertos)}
            accessibilityRole="button"
            accessibilityLabel={plegado ? 'Ver herramientas y equipos' : 'Ocultar herramientas y equipos'}
            accessibilityState={{ expanded: !plegado }}
            style={({ pressed }) => [styles.botonPlegable, pressed && styles.controlAtenuado]}
          >
            <Text style={styles.textoAtajoCampo}>
              {plegado ? `Todos verificados (${confirmados}/${equiposDisponibles.length}) · Ver` : 'Ocultar lista'}
            </Text>
          </Pressable>
        ) : null}
        {plegado ? null : equiposDisponibles.length === 0 ? (
          <Text testID="aviso-sin-equipos" style={styles.indicacionBloque}>
            {MENSAJE_SIN_EQUIPOS_AUTORIZADOS}
          </Text>
        ) : (
          <View>
            <Text style={styles.indicacionBloque}>
              Desmarca los equipos que no usaste.
            </Text>
            <Text accessibilityLiveRegion="polite" style={styles.labelInput}>
              {confirmados} de {equiposDisponibles.length} equipos marcados
            </Text>
          </View>
        )}

        {plegado ? null : <View style={[styles.listaEquipos, errorCampo('equipos') ? styles.grupoConError : null]}>
          {equiposDisponibles.map((eq) => {
            const seleccionado = formulario.equipos.includes(eq.id);
            return (
              <TouchableOpacity
                key={eq.id}
                testID={`equipo-toggle-${eq.id}`}
                onPress={() => {
                  setEquiposExpandidos(true);
                  toggleEquipo(eq.id);
                }}
                disabled={estaBloqueada}
                style={[
                  styles.itemEquipo,
                  seleccionado && styles.itemEquipoSeleccionado,
                ]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: seleccionado, disabled: estaBloqueada }}
                accessibilityLabel={eq.nombre}
              >
                <View style={[styles.checkboxEquipo, seleccionado && styles.checkboxEquipoMarcado]}>
                  {seleccionado ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marcaInk} /> : null}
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
                    {eq.codigoInterno ? `Código: ${eq.codigoInterno}` : 'Sin código'}
                    {eq.tipo ? ` · Tipo: ${eq.tipo}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>}
        {errorCampo('equipos') ? <Text style={styles.textoErrorInline}>{errorCampo('equipos')}</Text> : null}
      </View>
    );
  };

  const renderMetodos = () => (
    <View style={styles.subseccionInsumos}>
      <Text style={styles.tituloSeccionDetalle} accessibilityRole="header">3. Método y detalle</Text>
      <View style={[styles.contenedorChips, errorCampo('metodos') ? styles.grupoConError : null]}>
        {[...opcionesCatalogo.metodos, ...formulario.metodos.filter((m) => !opcionesCatalogo.metodos.includes(m))].map((metodo) => {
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
              <View style={estiloFilaIcono}>
                <Icono nombre={activo ? 'confirmar' : 'mas'} tamano="sm" color={activo ? TOKENS.marca : TOKENS.ink} />
                <Text
                  style={[
                    styles.textoChipMetodo,
                    activo && styles.textoChipMetodoActivo,
                  ]}
                >
                  {metodo}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      {errorCampo('metodos') ? <Text style={styles.textoErrorInline}>{errorCampo('metodos')}</Text> : null}

      {tieneDetalleServicio(formulario.tipoServicio) ? (
        <View testID="seccion-detalle-servicio" style={styles.seccionDetalleServicio}>
          <Text style={styles.tituloSeccionDetalle} accessibilityRole="header">
            Detalle del servicio
          </Text>
          <DetalleServicioPaso
            tipoServicio={formulario.tipoServicio}
            detalle={formulario.detalleServicio}
            onCambio={(d) => cambiar('detalleServicio', d)}
            errorCampo={errorCampo}
          />
        </View>
      ) : null}
    </View>
  );

  const renderAtajoFoto = () => (
    <AtajoCampo
      testID="boton-atajo-foto"
      titulo="+ Foto"
      accessibilityLabel="Ir a fotos de evidencia"
      onPress={() => {
        const destino = pasoDeBloque(pasos, 'fotos');
        if (destino !== null) irAlPaso(destino);
      }}
    />
  );

  const renderHoraTermino = () => {
    const error = esDrt ? errorDrtDe('horaTermino') : errorHorario(formulario);
    const inicioValido = esHoraValida(formulario.horaInicio);
    const cambiarHoraFin = (hora: string) => cambiar('horaFin', hora);
    return (
      <View style={styles.campoHoraTermino}>
        <Text style={styles.labelInput}>Hora de término</Text>
        <View style={styles.filaAtajos}>
          <Pressable
            testID="selector-hora-fin-abrir"
            onPress={() => {
              const abierto = abrirSelectorSistema('time', horaADate(formulario.horaFin), (d) => cambiarHoraFin(dateAHora(d)));
              if (!abierto) {
                avisar('No se pudo abrir el selector. Intente de nuevo; si sigue fallando, reinicie la app.', { tipo: 'error' });
              }
            }}
            disabled={estaBloqueada}
            accessibilityRole="button"
            accessibilityLabel="Hora de término: elegir hora"
            style={({ pressed }) => [
              styles.campoReloj,
              error ? styles.inputConError : null,
              (pressed || estaBloqueada) && styles.controlAtenuado,
            ]}
          >
            <Text testID="selector-hora-fin-valor" style={styles.valorReloj}>
              {esHoraValida(formulario.horaFin) ? formulario.horaFin : '--:--'}
            </Text>
          </Pressable>
          <AtajoCampo
            testID="selector-hora-fin-ahora"
            titulo="Hora actual"
            accessibilityLabel="Hora de término: usar la hora actual"
            deshabilitado={estaBloqueada}
            onPress={() => cambiarHoraFin(horaAhora())}
          />
          <AtajoCampo
            testID="selector-hora-fin-mas-1h"
            titulo="+1 h"
            accessibilityLabel={inicioValido
              ? 'Hora de término: una hora después del inicio'
              : 'Hora de término: una hora después de la hora actual'}
            deshabilitado={estaBloqueada}
            onPress={() => {
              const base = inicioValido ? formulario.horaInicio : horaAhora();
              const [h, m] = base.split(':').map(Number);
              const total = Math.min(23 * 60 + 59, h * 60 + m + 60);
              cambiarHoraFin(`${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`);
            }}
          />
        </View>
        {error ? <Text style={styles.textoErrorInline}>{error}</Text> : null}
      </View>
    );
  };

  const renderCeboVisita = () => {
    const principio = drtUi.drtLocal.ceboVisita.componenteActivo?.trim().toLowerCase();
    const idCebo = formulario.drtLocal && 'insumoCebo' in formulario.drtLocal
      ? (formulario.drtLocal as { insumoCebo?: { id?: string } }).insumoCebo?.id
      : undefined;
    const insumoCebo = formulario.insumos.find((i) => idCebo && i.insumoId === idCebo)
      ?? formulario.insumos.find((i) => principio && i.principioActivo?.trim().toLowerCase() === principio && i.lotesDisponibles)
      ?? formulario.insumos.find((i) => i.lotesDisponibles?.length);
    return (
      <PasoCeboVisitaDrt
        cebo={drtUi.drtLocal.ceboVisita}
        lotesDisponibles={insumoCebo?.lotesDisponibles}
        bloqueada={estaBloqueada}
        errorDe={errorDrtDe}
        onCambiar={drtUi.cambiarCeboVisita}
        fechaServicio={formulario.fecha}
      />
    );
  };

  const renderResultados = () => (
    <PasoResultadosDrt
      calculados={resultadosCalculados}
      valores={
        Object.fromEntries(
          CAMPOS_RESULTADO.map((campo) => [campo, actaSincronizada[campo]]),
        ) as Partial<Record<CampoResultado, number>>
      }
      manuales={drtUi.drtLocal.resultadosManual}
      tipoTrampa={actaSincronizada.tipoTrampa}
      roedoresDetectados={actaSincronizada.roedoresDetectados}
      capturas={actaSincronizada.capturasPorEspecie}
      bloqueada={estaBloqueada}
      errorDe={errorDrtDe}
      onEditar={drtUi.editarResultado}
      onVolverAlCalculo={drtUi.volverAlCalculo}
      onCambiarTipoTrampa={(tt) => {
        if (estaBloqueadaRef.current) return;
        tipoTrampaAutoRef.current = true;
        actualizarCampoActa((p) => ({ ...p, tipoTrampa: tt }));
      }}
      onToggleEspecie={toggleEspecieRoedor}
      onCambiarCaptura={(esp, n) => actualizarCampoActa((p) => cambiarCapturaEspecie(p, esp, n))}
    />
  );

  const renderCuerpoPasoBase = () => {
    switch (pasoActivo.clave) {
      case 'personal':
        return (
          <View style={styles.pasoCuerpo}>
            {formulario.prellenadoDesdeFecha ? (
              <Text testID="aviso-prellenado-ultima-visita" style={styles.indicacionBloque}>
                Sugerido desde visita del {formulario.prellenadoDesdeFecha} (editable).
              </Text>
            ) : null}
            <View style={styles.cardInfo}>
              <Text style={styles.labelFijo}>Cliente</Text>
              <Text style={styles.valorFijo}>{formulario.clienteRazon || 'No especificado'}</Text>
              <Text style={styles.labelFijo}>Sede o proyecto</Text>
              <Text style={styles.valorFijo}>{formulario.proyectoNombre}</Text>
              {formulario.sedeDireccion ? (
                <View>
                  <Text style={styles.labelFijo}>Dirección</Text>
                  <Text style={styles.valorFijo}>{formulario.sedeDireccion}</Text>
                </View>
              ) : null}
              <Text style={styles.labelFijo}>Tipo de servicio</Text>
              <Text style={styles.valorFijo}>{formulario.servicioEtiqueta}</Text>
            </View>

            <SelectorFecha
              testID="selector-fecha-servicio"
              label="Fecha del servicio"
              valor={formulario.fecha}
              maximo={fechaHoy()}
              error={esDrt ? errorDrtDe('fecha') : null}
              onCambio={(f) => cambiar('fecha', f)}
            />
            <SelectorHora
              testID="selector-hora-inicio"
              label="Hora de inicio"
              valor={formulario.horaInicio}
              error={esDrt ? errorDrtDe('horaInicio') : null}
              onCambio={(h) => cambiar('horaInicio', h)}
              deshabilitado={estaBloqueada}
            />
            {renderHoraTermino()}

            <View style={styles.campoLleno}>
              <Text style={styles.labelInput}>Áreas atendidas</Text>
              <TextInput
                testID="input-areas-atendidas"
                style={styles.inputTexto}
                editable={!estaBloqueada}
                accessibilityLabel="Áreas atendidas"
                value={formulario.areas ?? ''}
                onChangeText={(t) => cambiar('areas', t)}
                placeholder="Ej. Almacén, cocina y perímetro"
                placeholderTextColor={TOKENS.placeholder}
              />
            </View>

            {esDrt ? (
              <View style={styles.campoLleno}>
                <Text style={styles.labelInput}>Área tratada (m²)</Text>
                <CampoDecimal
                  testID="input-area-tratada"
                  style={[
                    styles.inputTexto,
                    errorDrtDe('areaTratadaM2') ? styles.inputConError : null,
                  ]}
                  editable={!estaBloqueada}
                  valor={actaSincronizada.areaTratadaM2 ?? undefined}
                  onCambio={(n) => actualizarCampoActa((p) => ({ ...p, areaTratadaM2: n }))}
                  placeholder="Ej. 1200"
                  placeholderTextColor={TOKENS.placeholder}
                />
                {errorDrtDe('areaTratadaM2') ? (
                  <Text style={styles.textoErrorInline}>{errorDrtDe('areaTratadaM2')}</Text>
                ) : null}
              </View>
            ) : null}

            {esDrt ? (
              <View style={styles.campoLleno}>
                <Text style={styles.labelInput}>Actividad (obligatoria)</Text>
                <PasoActividadDrt
                  actividad={actaSincronizada.actividad}
                  bloqueada={estaBloqueada}
                  error={errorDrtDe('actividad')}
                  onCambiarActividad={handleCambiarActividad}
                />
              </View>
            ) : null}

            <PersonalServicio
              integrantes={integrantesDe(formulario)}
              bloqueado={estaBloqueada}
              errorCampo={errorCampo}
              onCambiar={cambiarIntegrantes}
            />
            {esDrt ? renderCeboVisita() : null}
          </View>
        );

      case 'insumos':
        return (
          <View style={styles.pasoCuerpo}>
            <View style={styles.cabeceraSeccion}>
              <Text style={[styles.tituloSeccionDetalle, styles.tituloEnFila]} accessibilityRole="header">
                1. Insumos y dosis
              </Text>
              {renderAtajoFoto()}
            </View>
            {esDrt ? (
              <Text testID="aviso-insumo-drt-calculado" style={styles.indicacionBloque}>
                El consumo del cebo se calcula desde las estaciones. Solo edita o marca otro insumo si aplicaste un producto adicional.
              </Text>
            ) : null}

            {formulario.insumos.length === 0 ? (
              <Text testID="aviso-sin-insumos-autorizados" style={styles.indicacionBloque}>
                {MENSAJE_SIN_INSUMOS_AUTORIZADOS}
              </Text>
            ) : null}

            {formulario.insumos.length > 0 ? (
              <TouchableOpacity
                testID="toggle-sin-aplicacion"
                onPress={() => cambiarSinAplicacion(!formulario.sinAplicacion)}
                disabled={estaBloqueada}
                style={[styles.toggleInsumo, styles.toggleSinAplicacion, formulario.sinAplicacion && styles.toggleInsumoActivo]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: Boolean(formulario.sinAplicacion), disabled: estaBloqueada }}
                accessibilityLabel="Sin aplicación en esta visita"
              >
                <View style={estiloFilaIcono}>
                  {formulario.sinAplicacion ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marcaInk} /> : null}
                  <Text style={[styles.textoToggleInsumo, formulario.sinAplicacion && styles.textoToggleInsumoActivo]}>
                    Sin aplicación en esta visita
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null}
            {formulario.sinAplicacion ? (
              <Text testID="ayuda-sin-aplicacion" style={styles.ayudaInsumo}>
                {esDrt
                  ? 'No hubo reposición de cebo: la visita se cierra sin productos y el informe lo indica. Si aplicó algo, márquelo abajo.'
                  : 'La visita se cierra sin productos y el informe lo indica. Si aplicó algo, márquelo abajo.'}
              </Text>
            ) : null}

            {formulario.insumos.map((ins, index) => {
              const lotesSugeridos = lotesSugeridosInsumo(formulario, ins.insumoId);
              const loteInventario = buscarLoteInventario(ins.lote, ins.lotesDisponibles);
              // D2a-2: con un lote del inventario, el vencimiento es el del lote y no se edita.
              const vencimientoDelLote = Boolean(loteInventario?.fechaVencimiento && loteInventario.fechaVencimiento === ins.vencimiento);
              const aviso = avisoLote(ins.lote, ins.vencimiento, ins.lotesDisponibles, formulario.fecha);
              const dosisReal = normalizarDosis(ins.dosisReal);
              const dosisReferencia = normalizarDosis(ins.dosisReferencial);
              const advertenciaDosis = dosisReal && dosisReferencia && dosisReal !== dosisReferencia;
              const referencia = dosisReferencia ? (
                <Text style={styles.dosisRefTexto}>Referencia del servicio: {ins.dosisReferencial}</Text>
              ) : null;

              return (
                <View key={ins.insumoId || index} style={styles.tarjetaInsumo}>
                  <View style={styles.cabeceraTarjetaInsumo}>
                    <View>
                      <Text style={styles.nombreInsumo}>
                        {ins.nombreComercial || 'Insumo químico'}
                      </Text>
                      {ins.principioActivo ? (
                        <Text style={styles.principioInsumo}>
                          Principio activo: {ins.principioActivo}
                        </Text>
                      ) : null}
                      {ins.concentracion ? (
                        <Text testID={`insumo-concentracion-${ins.insumoId}`} style={styles.principioInsumo}>
                          Concentración: {ins.concentracion}
                        </Text>
                      ) : null}
                      {ins.registroDigesa ? (
                        <Text testID={`insumo-digesa-${ins.insumoId}`} style={styles.principioInsumo}>
                          Reg. DIGESA: {ins.registroDigesa}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.opcionesAplicacion}>
                      {[true, false].map((aplicado) => {
                        const etiqueta = aplicado ? 'Aplicado' : 'No aplicado';
                        const activo = Boolean(ins.aplicado) === aplicado;
                        return (
                          <TouchableOpacity
                            key={etiqueta}
                            testID={`insumo-toggle-${aplicado ? 'aplicado' : 'no-aplicado'}-${ins.insumoId}`}
                            onPress={() => cambiarInsumo(ins.insumoId, { aplicado })}
                            disabled={estaBloqueada}
                            style={[styles.toggleInsumo, activo && styles.toggleInsumoActivo]}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: activo, disabled: estaBloqueada }}
                            accessibilityLabel={`${etiqueta}: ${ins.nombreComercial || 'Insumo químico'}`}
                          >
                            <View style={estiloFilaIcono}>
                              {activo ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marcaInk} /> : null}
                              <Text style={[styles.textoToggleInsumo, activo && styles.textoToggleInsumoActivo]}>
                                {etiqueta}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {!ins.aplicado ? (
                    <View>
                      {referencia}
                      <Text testID={`ayuda-insumo-${ins.insumoId}`} style={styles.ayudaInsumo}>
                        Marca «Aplicado» para registrar lote y consumo.
                      </Text>
                    </View>
                  ) : null}

                  {ins.aplicado ? (
                    <View style={styles.camposInsumo}>
                      {lotesSugeridos.length > 0 ? (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.filaAtajosScroll}
                          testID={`lotes-sugeridos-${ins.insumoId}`}
                        >
                          {lotesSugeridos.map(({ lote, vencimiento, cantidadDisponible, unidadMedida }) => {
                            const stock = cantidadDisponible === undefined
                              ? undefined
                              : `${cantidadDisponible}${unidadMedida ? ` ${unidadMedida}` : ''}`;
                            return (
                              <AtajoCampo
                                key={lote}
                                testID={`lote-chip-${ins.insumoId}-${lote}`}
                                titulo={stock === undefined ? lote : `${lote} · ${stock}`}
                                accessibilityLabel={`Usar lote ${lote} para ${ins.nombreComercial || 'el insumo'}${stock === undefined ? '' : `, stock disponible ${stock}`}${vencimiento ? `, vence ${vencimiento}` : ''}`}
                                seleccionado={ins.lote === lote}
                                deshabilitado={estaBloqueada}
                                onPress={() => cambiarInsumo(ins.insumoId, {
                                  lote,
                                  vencimiento: vencimiento || (ins.lote === lote ? ins.vencimiento : ''),
                                })}
                              />
                            );
                          })}
                        </ScrollView>
                      ) : null}
                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>N° de lote (*)</Text>
                        <TextInput
                          testID={`input-lote-${ins.insumoId}`}
                          style={[
                            styles.inputTexto,
                            errorCampo(`insumos.${ins.insumoId}.lote`) ? styles.inputConError : null,
                          ]}
                          value={ins.lote}
                          editable={!estaBloqueada}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { lote: t })
                          }
                          placeholder="Ej. L-2451-SA"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                        {errorCampo(`insumos.${ins.insumoId}.lote`) ? (
                          <Text style={styles.textoErrorInline}>
                            {errorCampo(`insumos.${ins.insumoId}.lote`)}
                          </Text>
                        ) : null}
                      </View>

                      {aviso ? (
                        <Text testID={`aviso-lote-${ins.insumoId}`} accessibilityLiveRegion="polite" style={styles.avisoDosisModificada}>
                          {TEXTO_AVISO_LOTE[aviso]}
                        </Text>
                      ) : null}

                      <SelectorFecha
                        testID={`input-vencimiento-${ins.insumoId}`}
                        label={vencimientoDelLote ? 'Vencimiento (del lote)' : 'Vencimiento (*)'}
                        valor={ins.vencimiento}
                        error={errorCampo(`insumos.${ins.insumoId}.vencimiento`)}
                        onCambio={(f) => cambiarInsumo(ins.insumoId, { vencimiento: f })}
                        mostrarHoy={false}
                        minimo={formulario.fecha}
                        deshabilitado={estaBloqueada || vencimientoDelLote}
                      />

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>
                          {ins.lotesAdicionales?.length ? `Cantidad utilizada del lote ${ins.lote} (*)` : 'Cantidad utilizada (*)'}
                        </Text>
                        <View style={ins.unidadFija && ins.unidad ? styles.filaCantidadFija : undefined}>
                          <TextInput
                            testID={`input-cantidad-${ins.insumoId}`}
                            style={[
                              styles.inputTexto,
                              ins.unidadFija && ins.unidad ? styles.inputCantidadFija : null,
                              errorCampo(`insumos.${ins.insumoId}.cantidad`) ? styles.inputConError : null,
                            ]}
                            value={ins.cantidad}
                            onChangeText={(t) =>
                              cambiarInsumo(ins.insumoId, { cantidad: t })
                            }
                            placeholder="Ej. 2,5"
                            keyboardType="decimal-pad"
                            placeholderTextColor={TOKENS.placeholder}
                          />
                          {ins.unidadFija && ins.unidad ? (
                            <View testID={`unidad-fija-${ins.insumoId}`} style={styles.insigniaUnidadFija}>
                              <Text style={styles.textoUnidadFija}>{ins.unidad}</Text>
                            </View>
                          ) : null}
                        </View>
                        {errorCampo(`insumos.${ins.insumoId}.cantidad`) ? (
                          <Text style={styles.textoErrorInline}>
                            {errorCampo(`insumos.${ins.insumoId}.cantidad`)}
                          </Text>
                        ) : null}
                      </View>

                      {ins.lotesAdicionales?.map((l) => {
                        const claveError = `insumos.${ins.insumoId}.lotes.${l.lote}`;
                        const avisoAdicional = avisoLote(l.lote, l.vencimiento, ins.lotesDisponibles, formulario.fecha);
                        return (
                          <View key={l.lote} testID={`lote-adicional-${ins.insumoId}-${l.lote}`} style={styles.campoLleno}>
                            <Text style={styles.labelInput}>
                              {`Cantidad utilizada del lote ${l.lote || 'sin número'} (*)`}
                            </Text>
                            <Text style={styles.ayudaInsumo}>
                              {`Usado en las estaciones${l.vencimiento ? ` · vence ${l.vencimiento}` : ''}. Se descuenta y figura en el informe por separado.`}
                            </Text>
                            <View style={styles.filaCantidadFija}>
                              <TextInput
                                testID={`input-cantidad-lote-${ins.insumoId}-${l.lote}`}
                                style={[styles.inputTexto, styles.inputCantidadFija, errorCampo(claveError) ? styles.inputConError : null]}
                                value={l.cantidad}
                                editable={!estaBloqueada}
                                onChangeText={(t) => cambiarCantidadLote(ins.insumoId, l.lote, t)}
                                accessibilityLabel={`Cantidad utilizada del lote ${l.lote}`}
                                placeholder="Ej. 2,5"
                                keyboardType="decimal-pad"
                                placeholderTextColor={TOKENS.placeholder}
                              />
                              {l.unidad ? (
                                <View style={styles.insigniaUnidadFija}>
                                  <Text style={styles.textoUnidadFija}>{l.unidad}</Text>
                                </View>
                              ) : null}
                            </View>
                            {errorCampo(claveError) ? <Text style={styles.textoErrorInline}>{errorCampo(claveError)}</Text> : null}
                            {avisoAdicional ? (
                              <Text accessibilityLiveRegion="polite" style={styles.avisoDosisModificada}>
                                {TEXTO_AVISO_LOTE[avisoAdicional]}
                              </Text>
                            ) : null}
                          </View>
                        );
                      })}

                      {ins.unidadFija && ins.unidad ? null : (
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
                      )}

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Dosis aplicada (opcional)</Text>
                        <Text testID={`ayuda-dosis-cantidad-${ins.insumoId}`} style={styles.ayudaInsumo}>
                          Dosis = concentración preparada; Cantidad = total de producto usado en la visita.
                        </Text>
                        <TextInput
                          testID={`input-dosis-real-${ins.insumoId}`}
                          style={styles.inputTexto}
                          editable={!estaBloqueada}
                          accessibilityLabel={`Dosis aplicada: ${ins.nombreComercial || 'Insumo químico'}`}
                          value={ins.dosisReal || ''}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { dosisReal: t })
                          }
                          placeholder={ins.dosisReferencial ? 'Igual a la referencia si queda vacío' : 'Dosis aplicada en campo'}
                          placeholderTextColor={TOKENS.placeholder}
                        />
                        {ins.dosisReferencial ? (
                          <View style={styles.filaAtajos}>
                            <Text style={styles.dosisRefTexto}>
                              Si queda vacío se usará la referencia: {ins.dosisReferencial}
                            </Text>
                            <AtajoCampo
                              testID={`dosis-ref-chip-${ins.insumoId}`}
                              titulo="Copiar referencia"
                              accessibilityLabel={`Copiar dosis de referencia ${ins.dosisReferencial} para ${ins.nombreComercial || 'el insumo'}`}
                              seleccionado={Boolean(dosisReal && dosisReal === dosisReferencia)}
                              deshabilitado={estaBloqueada}
                              onPress={() => cambiarInsumo(ins.insumoId, { dosisReal: ins.dosisReferencial })}
                            />
                          </View>
                        ) : null}
                        {advertenciaDosis ? (
                          <Text accessibilityLiveRegion="polite" style={styles.avisoDosisModificada}>
                            La dosis ingresada es distinta de la de referencia.
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.campoLleno}>
                        <Text style={styles.labelInput}>Zonas o áreas tratadas (*)</Text>
                        <TextInput
                          testID={`input-zonas-${ins.insumoId}`}
                          style={[
                            styles.inputTexto,
                            errorCampo(`insumos.${ins.insumoId}.zonas`) ? styles.inputConError : null,
                          ]}
                          value={ins.zonas}
                          onChangeText={(t) =>
                            cambiarInsumo(ins.insumoId, { zonas: t })
                          }
                          placeholder="Ej. Almacén 1, perímetro y garita principal"
                          placeholderTextColor={TOKENS.placeholder}
                        />
                        {errorCampo(`insumos.${ins.insumoId}.zonas`) ? (
                          <Text style={styles.textoErrorInline}>
                            {errorCampo(`insumos.${ins.insumoId}.zonas`)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
            {renderEquipos()}
            {renderMetodos()}
          </View>
        );

      case 'diagnostico': {
        const nivelObligatorio = requiereNivelInfestacion(formulario.tipoServicio);
        const detallesAbiertos = detallesDiagnosticoAbiertos || hayErrorCondiciones;
        const nivelInfestacion = (
          <OpcionesUnicas
            etiqueta={nivelObligatorio ? 'Nivel de infestación (*)' : 'Nivel de infestación'}
            prefijo="nivel-infestacion"
            opciones={opcionesCatalogo.nivelesInfestacion}
            valor={formulario.nivelInfestacion}
            onCambio={(v) => cambiar('nivelInfestacion', v)}
            opcional={!nivelObligatorio}
            error={errorCampo('diagnostico.nivelInfestacion') ?? undefined}
          />
        );
        const ayudaNivel = nivelSugerido ? (
          <Text testID="nivel-infestacion-sugerido" style={styles.ayudaInsumo}>
            {`Sugerido por el consumo: ${nivelSugerido.nivel} (${nivelSugerido.activas} de ${nivelSugerido.evaluadas} estaciones con actividad). Puede cambiarlo.`}
          </Text>
        ) : null;
        return (
          <View style={styles.pasoCuerpo}>
            {esDrt ? renderResultados() : null}
            <OpcionesUnicas
              etiqueta="Estado general del establecimiento (*)"
              prefijo="estado-general"
              opciones={opcionesCatalogo.estadosGenerales}
              valor={formulario.estadoGeneral}
              onCambio={(v) => cambiar('estadoGeneral', v)}
              error={errorCampo('diagnostico.estadoGeneral') ?? undefined}
            />
            {nivelObligatorio ? nivelInfestacion : null}
            {nivelObligatorio ? ayudaNivel : null}

            <SelectorCatalogoTexto
              titulo="Hallazgos observados"
              clave="hallazgos"
              opciones={opcionesCatalogo.hallazgos}
              marcados={formulario.hallazgos}
              onAlternar={(t) => toggleItemCatalogo('hallazgos', t)}
            />
            <ZonasHallazgos hallazgos={formulario.hallazgos} zonas={formulario.hallazgosZona} onCambio={cambiarZona} />
            <SelectorCatalogoTexto
              titulo="Acciones correctivas"
              clave="acciones"
              opciones={opcionesCatalogo.acciones}
              marcados={formulario.acciones}
              onAlternar={(t) => toggleItemCatalogo('acciones', t)}
            />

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

            <SelectorCatalogoTexto
              titulo="Recomendaciones"
              clave="recomendaciones"
              opciones={opcionesCatalogo.recomendaciones}
              marcados={formulario.recomendaciones}
              onAlternar={(t) => toggleItemCatalogo('recomendaciones', t)}
            />

            <Pressable
              testID="toggle-detalles-diagnostico"
              accessibilityRole="button"
              accessibilityState={{ expanded: detallesAbiertos }}
              onPress={() => setDetallesDiagnosticoAbiertos((abiertos) => !(abiertos || hayErrorCondiciones))}
              style={({ pressed }) => [styles.botonPlegable, styles.cabeceraSeccion, pressed && styles.controlAtenuado]}
            >
              <Text style={[styles.tituloSeccionDetalle, styles.tituloEnFila]}>Detalles adicionales (opcional)</Text>
              <Icono nombre={detallesAbiertos ? 'plegar' : 'desplegar'} color={TOKENS.inkSoft} />
            </Pressable>
            <View testID="detalles-diagnostico" style={detallesAbiertos ? styles.pasoCuerpo : styles.detallesDiagnosticoOcultos}>
              {!nivelObligatorio ? nivelInfestacion : null}
              <OpcionesUnicas
                etiqueta="Tipo de infestación"
                prefijo="tipo-infestacion"
                opciones={opcionesCatalogo.tiposInfestacion}
                valor={formulario.tipoInfestacion}
                onCambio={(v) => cambiar('tipoInfestacion', v || undefined)}
                opcional
              />
              <SelectorCatalogoTexto
                titulo="Observaciones frecuentes"
                clave="observaciones"
                opciones={opcionesCatalogo.observaciones}
                marcados={formulario.observaciones}
                onAlternar={(t) => toggleItemCatalogo('observaciones', t)}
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
              {renderCondiciones()}
            </View>
          </View>
        );
      }

      case 'drt_estaciones':
        return (
          <RecorridoEstaciones
            primeraVisita={!!actaSincronizada.primeraVisita}
            estaciones={actaSincronizada.planillaEstaciones}
            bloqueada={estaBloqueada}
            estacionSeleccionada={estacionesUi.estacionSeleccionada}
            vecinas={estacionesUi.vecinas}
            faltantesPorEstacion={estacionesUi.faltantesPorEstacion}
            mensajesEstacionActiva={estacionesUi.mensajesEstacionActiva}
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
                    onReintentarPlano: mapaMurino.reintentarPlano,
                  }
                : undefined
            }
            accionesEstacion={estacionesUi.accionesEstacion}
            ceboVisita={{
              resumen: resumenCebo(drtUi.drtLocal.ceboVisita, (t) => labelsCebo[t]),
              propias: drtUi.drtLocal.ceboPropio,
              coincide: (e) => estacionCoincideConCebo(e, drtUi.drtLocal.ceboVisita),
              onMarcarPropio: drtUi.marcarCeboPropio,
              onUsarVisita: drtUi.usarCeboVisita,
            }}
            onSeleccionarEstacion={estacionesUi.elegirEstacion}
            onDeseleccionarEstacion={estacionesUi.deseleccionarEstacion}
            onContinuar={() => irAlPaso(pasoActualNumero + 1)}
            onAgregarEstacion={() => estacionesUi.agregarEstaciones(1, { estadoFisico: 'BUENAS_CONDICIONES' })}
            onRetirarEstacion={estacionesUi.retirarEstacion}
          />
        );

      case 'fotos':
        return (
          <View style={styles.pasoCuerpo}>
            <GaleriaEvidenciasFotos
              inspectionId={formulario.servicioId}
              fotos={formulario.fotos ?? []}
              actorId={usuario?.id}
              archivosRepo={repoArchivos}
              capturador={capturadorFotos}
              sedeNombre={formulario.proyectoNombre}
              tipoServicioNombre={NOMBRES_TIPO_SERVICIO[formulario.tipoServicio] ?? formulario.tipoServicio}
              soloLectura={finalizado || !formulario.servicioId.trim()}
              onFotosChange={(fotosActualizadas) => {
                guardadoInmediatoRef.current = true;
                cambiar('fotos', fotosActualizadas);
              }}
            />
          </View>
        );

      case 'conformidad':
        return (
          <View style={styles.pasoCuerpo}>
            {formulario.requiereCertificado ? (
              <View testID="certificado-entregado" style={styles.campoLleno}>
                <Text style={styles.labelInput}>¿Se entregó el certificado? (*)</Text>
                <View
                  style={[
                    styles.filaBotonesSeleccion,
                    errorCampo('conformidad.certificadoEntregado') ? styles.grupoConError : null,
                  ]}
                >
                  {([true, false] as const).map((valor) => {
                    const etiqueta = valor ? 'Sí' : 'No';
                    const activo = formulario.certificadoEntregado === valor;
                    return (
                      <TouchableOpacity
                        key={etiqueta}
                        testID={`certificado-entregado-${valor ? 'si' : 'no'}`}
                        onPress={() => cambiar('certificadoEntregado', valor)}
                        style={[styles.botonOpcion, activo && styles.botonOpcionActivo]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: activo }}
                        accessibilityLabel={`Certificado entregado: ${etiqueta}`}
                      >
                        <Text style={[styles.textoBotonOpcion, activo && styles.textoBotonOpcionActivo]}>{etiqueta}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {errorCampo('conformidad.certificadoEntregado') ? (
                  <Text style={styles.textoErrorInline}>{errorCampo('conformidad.certificadoEntregado')}</Text>
                ) : null}
                <Text style={styles.textoAyudaCertificado}>El número del certificado lo asigna la oficina.</Text>
              </View>
            ) : null}

            <TouchableOpacity
              testID="toggle-responsable-no-disponible"
              onPress={() => {
                const proximo = !formulario.responsableNoDisponible;
                cambiar('responsableNoDisponible', proximo);
                if (proximo && esDrtRef.current) {
                  void limpiarArchivoFirmaDrt();
                }
              }}
              style={[
                styles.itemDisponibilidad,
                formulario.responsableNoDisponible && styles.itemDisponibilidadActivo,
              ]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: formulario.responsableNoDisponible }}
              accessibilityLabel="El responsable del cliente no estuvo disponible"
            >
              <View style={styles.checkboxDisponibilidad}>
                <Icono
                  nombre={formulario.responsableNoDisponible ? 'casillaMarcada' : 'casilla'}
                  tamano="lg"
                  color={formulario.responsableNoDisponible ? TOKENS.marca : TOKENS.inkSoft}
                />
              </View>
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
                      style={[
                        styles.inputTexto,
                        errorCampo('conformidad.firmanteNombre') ? styles.inputConError : null,
                      ]}
                      value={formulario.firmanteNombre}
                      onChangeText={(t) => cambiar('firmanteNombre', t)}
                      placeholder="Nombre"
                      placeholderTextColor={TOKENS.placeholder}
                    />
                    {errorCampo('conformidad.firmanteNombre') ? (
                      <Text style={styles.textoErrorInline}>
                        {errorCampo('conformidad.firmanteNombre')}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.campoMitad}>
                    <Text style={styles.labelInput}>Cargo del contacto (*)</Text>
                    <TextInput
                      testID="input-firmante-cargo"
                      style={[
                        styles.inputTexto,
                        errorCampo('conformidad.firmanteCargo') ? styles.inputConError : null,
                      ]}
                      value={formulario.firmanteCargo}
                      onChangeText={(t) => cambiar('firmanteCargo', t)}
                      placeholder="Ej. Jefe de Planta"
                      placeholderTextColor={TOKENS.placeholder}
                    />
                    {errorCampo('conformidad.firmanteCargo') ? (
                      <Text style={styles.textoErrorInline}>
                        {errorCampo('conformidad.firmanteCargo')}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View
                  style={[
                    styles.cajaFirma,
                    errorCampo('conformidad.firma') ? styles.grupoConError : null,
                  ]}
                >
                  {formulario.firma ? (
                    <View style={styles.estadoFirmaRegistrada}>
                      <View style={styles.marcoFirmaPreview}>
                        <Image
                          testID="preview-firma-cliente"
                          source={{ uri: formulario.firma }}
                          style={styles.imagenFirmaPreview}
                          resizeMode="contain"
                          accessibilityLabel={`Vista previa de la firma de ${formulario.firmanteNombre}`}
                        />
                        <View style={styles.lineaGuiaFirma} />
                        <Text style={styles.pieFirmaPreview} numberOfLines={1}>
                          {formulario.firmanteNombre}
                          {formulario.firmanteCargo ? ` · ${formulario.firmanteCargo}` : ''}
                        </Text>
                      </View>
                      <View style={[estiloFilaIcono, styles.filaFirmaRegistrada]}>
                        <Icono nombre="confirmar" tamano="sm" color={TOKENS.verde} />
                        <Text style={[styles.textoFirmaRegistrada, styles.textoFirmaRegistradaFlex]}>
                          Firma registrada de {formulario.firmanteNombre}
                        </Text>
                      </View>
                      <View style={styles.filaAccionesFirma}>
                        <TouchableOpacity
                          testID="boton-volver-a-firmar"
                          onPress={firmarConformidad}
                          style={styles.botonRehacerFirma}
                          accessibilityRole="button"
                          accessibilityLabel="Volver a capturar la firma del cliente"
                        >
                          <Text style={styles.textoRehacerFirma}>Volver a firmar</Text>
                        </TouchableOpacity>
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
                    </View>
                  ) : (
                    <Button
                      testID="boton-firmar-cliente"
                      titulo="Capturar firma de conformidad"
                      onPress={firmarConformidad}
                      variante="secundario"
                    />
                  )}
                  {errorCampo('conformidad.firma') ? (
                    <Text style={styles.textoErrorInline}>{errorCampo('conformidad.firma')}</Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.cajaNoDisponibleAviso}>
                <Text style={styles.textoNoDisponibleAviso}>
                  Se dejará constancia en el documento de que no había un responsable disponible para firmar.
                </Text>
              </View>
            )}

            <View style={styles.campoLleno}>
              <Text style={styles.labelInput}>Observaciones del cliente</Text>
              <TextInput
                testID="input-observaciones-cliente"
                style={[styles.inputTexto, styles.inputArea]}
                editable={!estaBloqueada}
                multiline
                value={formulario.observacionesCliente ?? ''}
                onChangeText={(t) => cambiar('observacionesCliente', t)}
                placeholder="Lo que el cliente pide dejar anotado (opcional)"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel="Observaciones del cliente"
              />
            </View>

            <FirmasPersonal
              tecnico={tecnicoResponsable}
              firmaTecnico={formulario.firmaTecnico}
              hayFirmaGuardada={Boolean(firmaGuardada)}
              esFirmaHabitual={Boolean(firmaGuardada && firmaGuardada === formulario.firmaTecnico)}
              onGuardarFirmaHabitual={puedeGuardarFirma ? guardarFirmaHabitual : undefined}
              supervisor={supervisorDe(formulario)}
              firmaSupervisor={formulario.firmaSupervisor}
              errorTecnico={errorCampo('conformidad.firmaTecnico')}
              errorSupervisor={errorCampo('conformidad.firmaSupervisor')}
              bloqueado={estaBloqueada}
              onCapturarTecnico={() => setFirmaInternaObjetivo('tecnico')}
              onUsarFirmaGuardada={usarFirmaGuardada}
              onBorrarTecnico={() => {
                setFirmaParaGuardar(null);
                cambiar('firmaTecnico', null);
              }}
              onCapturarSupervisor={() => setFirmaInternaObjetivo('supervisor')}
              onBorrarSupervisor={() => cambiar('firmaSupervisor', null)}
            />
            {confirmacion === 'firma' ? (
              <Text testID="confirmacion-firma-guardada" accessibilityLiveRegion="polite" style={styles.textoFirmaRegistrada}>
                Firma aplicada
              </Text>
            ) : null}
          </View>
        );
    }
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar style="light" />
      {/* Cabecera Principal */}
      <ScreenHeader
        testID="cabecera-formulario"
        titulo={formulario.clienteRazon || 'Servicio'}
        subtitulo={[formulario.proyectoNombre, formulario.servicioEtiqueta].filter(Boolean).join(' · ')}
        onVolver={handleVolver}
        derecha={<StatusBadge tono="neutro" texto="Borrador" />}
      />

      <BarraSincronizacion />

      <KeyboardAvoidingView style={styles.flex1} behavior="padding">
        <ProgresoPasos
          pasoActual={pasoActualNumero}
          pasos={resumenPasos}
          intentoFinalizar={intentoCierre}
          listaAbierta={listaPasosAbierta}
          tituloLista="Pasos del formulario"
          accionSecundaria={
            formulario.tipoServicio === 'DRT' && onAbrirPlanillaDrt ? (
              <Button
                testID="boton-abrir-planilla-drt"
                titulo="Abrir planilla de estaciones DRT"
                onPress={async () => {
                  setListaPasosAbierta(false);
                  await handleAbrirPlanillaDrt();
                }}
                variante="secundario"
              />
            ) : undefined
          }
          onAbrirLista={() => setListaPasosAbierta(true)}
          onCerrarLista={() => setListaPasosAbierta(false)}
          onIrAlPaso={irAlPaso}
        />

        {observacionSupervisor ? (
          <View testID="aviso-observacion-supervisor" style={styles.avisoObservacion}>
            <Pressable
              testID="boton-plegar-observacion"
              onPress={() => setObservacionAbierta((abierta) => !abierta)}
              accessibilityRole="button"
              accessibilityLabel={observacionAbierta ? 'Ocultar observación del supervisor' : 'Ver observación del supervisor'}
              accessibilityState={{ expanded: observacionAbierta }}
              style={({ pressed }) => [styles.botonPlegable, styles.cabeceraSeccion, pressed && styles.controlAtenuado]}
            >
              <Text style={[styles.tituloEnFila, styles.tituloObservacion]}>Observación del supervisor</Text>
              <Text style={styles.tituloObservacion}>{observacionAbierta ? 'Ocultar' : 'Ver'}</Text>
            </Pressable>
            {observacionAbierta ? (
              <View style={styles.contenidoObservacion}>
                <ScrollView style={styles.motivoObservacion} nestedScrollEnabled>
                  <Text style={styles.textoObservacion}>{observacionSupervisor}</Text>
                </ScrollView>
                <View style={styles.filaAtajos}>
                  {pasos.map((destino) => {
                    const atajo = ATAJOS_OBSERVACION[destino.clave];
                    if (!atajo?.palabras.test(observacionSupervisor)) return null;
                    return (
                      <AtajoCampo
                        key={destino.clave}
                        testID={`observacion-ir-${destino.clave}`}
                        titulo={atajo.titulo}
                        accessibilityLabel={`Ir a ${destino.titulo}`}
                        onPress={() => irAlPaso(destino.numero)}
                      />
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {pasoActivo.clave === 'drt_estaciones' ? (
          // El recorrido ocupa el alto que queda entre la barra de pasos y la barra Anterior/Siguiente, sin
          // ScrollView: los gestos del plano no compiten con el desplazamiento del formulario.
          <View testID="paso-recorrido" style={styles.flex1}>
            {/* Los avisos de datos faltantes no deben quitarle el espacio al plano: se desplazan en su propia caja. */}
            <ScrollView style={styles.avisosRecorrido}>
          {errorValidacion ? (
            <AlertBanner
              mensaje={errorValidacion}
              tipo="error"
              onCerrar={() => setErrorValidacion(null)}
              style={styles.alerta}
            />
          ) : null}

          {errorPasoActual ? (
            <View testID={`error-bloque-${pasoActivo.clave}`} style={styles.cajaErrorPaso}>
              <Text style={styles.textoErrorCampo}>{errorPasoActual}</Text>
            </View>
          ) : null}

          {faltantesDrtPasoActual.length > 0 ? (
            <View testID={`faltantes-paso-${pasoActivo.clave}`} style={styles.cajaErrorPaso}>
              {faltantesDrtPasoActual.map((f) => (
                <Text key={`${f.campo}-${f.mensaje}`} style={styles.textoErrorCampo}>
                  • {f.etiqueta}: {f.mensaje}
                </Text>
              ))}
            </View>
          ) : null}

            </ScrollView>
            {renderCuerpoPaso()}
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {errorValidacion ? (
              <AlertBanner
                mensaje={errorValidacion}
                tipo="error"
                onCerrar={() => setErrorValidacion(null)}
                style={styles.alerta}
              />
            ) : null}

            {errorPasoActual ? (
              <View testID={`error-bloque-${pasoActivo.clave}`} style={styles.cajaErrorPaso}>
                <Text style={styles.textoErrorCampo}>{errorPasoActual}</Text>
              </View>
            ) : null}

            {faltantesDrtPasoActual.length > 0 ? (
              <View testID={`faltantes-paso-${pasoActivo.clave}`} style={styles.cajaErrorPaso}>
                {faltantesDrtPasoActual.map((f) => (
                  <Text key={`${f.campo}-${f.mensaje}`} style={styles.textoErrorCampo}>
                    • {f.etiqueta}: {f.mensaje}
                  </Text>
                ))}
              </View>
            ) : null}

            {renderCuerpoPaso()}
          </ScrollView>
        )}

        {/* Barra de acciones fija inferior ergonómica de campo */}
        <BarraPasos
          pasoActual={pasoActualNumero}
          totalPasos={totalPasos}
          onAnterior={() => irAlPaso(pasoActualNumero - 1)}
          onSiguiente={() => irAlPaso(pasoActualNumero + 1)}
          onFinalizar={handleCerrarInspeccion}
          onGuardarBorrador={handleGuardarBorrador}
          testIdFinalizar="boton-cerrar-inspeccion"
          tituloFinalizar="Finalizar servicio"
          guardandoBorrador={guardandoBorrador}
          finalizando={finalizando}
          deshabilitado={finalizado}
          mensajeGuardado={confirmacion === 'borrador' ? 'Borrador guardado' : null}
          totalFaltantes={totalFaltantesEnVivo}
          etiquetaIrAFaltante={etiquetaIrAFaltante}
          onIrAlSiguienteFaltante={irAlSiguientePasoConError}
        />
      </KeyboardAvoidingView>

      <FirmaPadModal
        visible={modalFirmaVisible}
        firmanteNombre={formulario.firmanteNombre}
        firmanteCargo={formulario.firmanteCargo}
        onCancelar={() => setModalFirmaVisible(false)}
        onConfirmar={(firmaDataUri) => {
          void handleConfirmarFirma(firmaDataUri);
        }}
      />
      <FirmaPadModal
        visible={firmaInternaObjetivo !== null}
        titulo={
          firmaInternaObjetivo === 'supervisor' ? 'Firma del supervisor de campo' : 'Firma del técnico responsable'
        }
        firmanteNombre={
          (firmaInternaObjetivo === 'supervisor' ? supervisorDe(formulario) : tecnicoResponsableDe(formulario))?.nombre
        }
        firmanteCargo={
          (firmaInternaObjetivo === 'supervisor' ? supervisorDe(formulario) : tecnicoResponsableDe(formulario))?.cargo
        }
        onCancelar={() => setFirmaInternaObjetivo(null)}
        onConfirmar={handleConfirmarFirmaInterna}
      />
    </View>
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
  avisosRecorrido: {
    flexGrow: 0,
    maxHeight: 96,
  },
  alerta: {
    marginBottom: TOKENS.esp.sm,
  },
  pasoCuerpo: {
    gap: TOKENS.esp.xs,
  },
  detallesDiagnosticoOcultos: {
    display: 'none',
  },
  cabeceraSeccion: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
  },
  cabeceraRecorrido: {
    paddingHorizontal: TOKENS.esp.md,
    marginBottom: TOKENS.esp.xs,
  },
  tituloEnFila: {
    flex: 1,
  },
  subseccionInsumos: {
    gap: TOKENS.esp.sm,
    marginTop: TOKENS.esp.lg,
    paddingTop: TOKENS.esp.md,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
  },
  filaAtajos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
  },
  filaAtajosScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
    paddingVertical: 2,
  },
  atajoCampo: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
    flexShrink: 1,
  },
  atajoCampoSeleccionado: {
    borderColor: TOKENS.marca,
    borderWidth: 1.5,
    backgroundColor: TOKENS.verdeInk,
  },
  textoAtajoCampo: {
    ...fuente('700'),
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
  },
  textoAtajoCampoSeleccionado: {
    color: TOKENS.marca,
  },
  botonPlegable: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
  },
  controlAtenuado: {
    opacity: 0.65,
  },
  campoHoraTermino: {
    gap: TOKENS.esp.xs,
    marginBottom: TOKENS.esp.sm,
  },
  campoReloj: {
    flexGrow: 1,
    minWidth: 76,
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  valorReloj: {
    ...fuente('700'),
    color: TOKENS.ink,
    fontSize: TOKENS.fs.destacado,
  },
  avisoObservacion: {
    backgroundColor: TOKENS.amarilloInk,
    borderColor: TOKENS.amarillo,
    borderWidth: 1,
    borderRadius: TOKENS.radiusMd,
    marginHorizontal: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
  },
  tituloObservacion: {
    ...fuente('700'),
    color: TOKENS.amarillo,
    fontSize: TOKENS.fs.cuerpo,
  },
  contenidoObservacion: {
    gap: TOKENS.esp.sm,
    paddingBottom: TOKENS.esp.sm,
  },
  motivoObservacion: {
    flexGrow: 0,
    maxHeight: 96,
  },
  textoObservacion: {
    ...fuente('400'),
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
  },
  ayudaInsumo: {
    ...fuente('400'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    marginTop: TOKENS.esp.xs,
  },
  cajaErrorPaso: {
    backgroundColor: TOKENS.rojoInk,
    borderWidth: 1,
    borderColor: TOKENS.rojo,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  seccionDetalleServicio: {
    marginTop: TOKENS.esp.lg,
    paddingTop: TOKENS.esp.md,
    borderTopWidth: 1,
    borderTopColor: TOKENS.ruleStrong,
    gap: TOKENS.esp.md,
  },
  tituloSeccionDetalle: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  grupoConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.xs,
    backgroundColor: TOKENS.rojoInk,
  },
  textoAyudaCertificado: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
    marginTop: 4,
  },
  textoErrorInline: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 4,
  },
  marcoFirmaPreview: {
    width: '100%',
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: 8,
    alignItems: 'center',
    marginBottom: 8,
  },
  imagenFirmaPreview: {
    width: '100%',
    height: 120,
  },
  lineaGuiaFirma: {
    width: '90%',
    height: 1,
    backgroundColor: TOKENS.ruleStrong,
    marginTop: 4,
    marginBottom: 4,
  },
  pieFirmaPreview: {
    fontSize: TOKENS.fs.nota,
    ...fuente('700'),
    color: TOKENS.inkSoft,
  },
  filaAccionesFirma: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
  botonRehacerFirma: {
    flex: 1,
    minHeight: TOKENS.toque,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1.5,
    borderColor: TOKENS.marca,
    backgroundColor: TOKENS.panel,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  textoRehacerFirma: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.marca,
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
  filaNavegacion: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  botonBarra: {
    flex: 1,
    minHeight: TOKENS.toquePrincipal,
    height: TOKENS.toquePrincipal,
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
    ...fuente('800'),
    fontSize: TOKENS.fs.etiqueta,
    marginRight: 8,
  },
  bloqueTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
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
    ...fuente('700'),
  },
  valorFijo: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
    ...fuente('600'),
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
    ...fuente('700'),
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
    ...fuente('400'),
    color: TOKENS.ink,
  },
  inputConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 2,
  },
  inputArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  subtituloSeccion: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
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
    maxWidth: '100%',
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
    ...fuente('700'),
    color: TOKENS.verde,
    paddingRight: 10,
    flexShrink: 1,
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
    ...fuente('800'),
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
    ...fuente('700'),
    color: TOKENS.ink,
  },
  indicacionBloque: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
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
    borderRadius: 6,
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkboxEquipoMarcado: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  infoEquipo: {
    flex: 1,
  },
  nombreEquipo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  nombreEquipoSeleccionado: {
    color: TOKENS.marca,
  },
  codigoEquipo: {
    fontSize: TOKENS.fs.nota,
    ...fuente('400'),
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
    gap: TOKENS.esp.sm,
    marginBottom: 8,
  },
  nombreInsumo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  principioInsumo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
  },
  opcionesAplicacion: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
  },
  toggleInsumo: {
    minHeight: TOKENS.toque,
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ruleStrong,
  },
  toggleSinAplicacion: {
    flexGrow: 0,
    marginBottom: 8,
  },
  toggleInsumoActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  textoToggleInsumo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
  },
  textoToggleInsumoActivo: {
    color: TOKENS.marcaInk,
  },
  dosisRefTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
    marginTop: 4,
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
    ...fuente('700'),
    color: TOKENS.ink,
  },
  textoChipUnidadActivo: {
    color: TOKENS.sobreColor,
  },
  avisoDosisModificada: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.naranja,
    ...fuente('600'),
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
    ...fuente('700'),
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
    ...fuente('700'),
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
    ...fuente('400'),
    color: TOKENS.ink,
  },
  textoChipTextoActivo: {
    color: TOKENS.marca,
    ...fuente('700'),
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
  checkboxDisponibilidad: {
    marginRight: 8,
  },
  textoDisponibilidad: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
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
    ...fuente('800'),
    color: TOKENS.verde,
  },
  filaFirmaRegistrada: {
    marginBottom: 6,
  },
  textoFirmaRegistradaFlex: {
    flexShrink: 1,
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
    ...fuente('700'),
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
    ...fuente('400'),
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
  filaCantidadFija: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
  },
  inputCantidadFija: {
    flex: 1,
  },
  insigniaUnidadFija: {
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panel,
  },
  textoUnidadFija: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.inkSoft,
  },
  textoErrorCampo: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.rojo,
    ...fuente('700'),
    marginTop: 4,
  },
});
