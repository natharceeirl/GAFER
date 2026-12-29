import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type {
  EstadoEstacionPlanilla,
  EstadoFisicoEstacion,
  PorcentajeConsumo,
  TipoCeboDrt,
  TipoDispositivoElegible,
} from '@gafer/contracts';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Chip, Icono, estiloFilaIcono, type OpcionChip } from '../../../../../shared/ui';
import {
  claveEstacion,
  erroresPorCampoEstacion,
  esTrampa,
  PORCENTAJES_CON_CONSUMO,
  sinInspeccion,
  tipoDispositivoEnPlanilla,
} from '../../../model/estaciones-drt';
import type { EstacionMapa } from '../../../model/mapa-estaciones';
import { estacionRevisada, type EntradaHistorial } from '../../../model/recorrido-estaciones';
import { CampoDecimal } from '../CampoDecimal';
import { ejemploObservacion } from '../estaciones-ui';
import { SelectorLote } from '../../SelectorLote';
import { useEtiquetasFormulario } from '../../../model/etiquetas-formulario';
import type { AccionesEstacion, CeboVisitaEnTarjeta } from '../EstacionCard';
import { fechaHoy } from '../../../../../shared/ui/tiempo';

/** Texto mínimo de campo (sp) y alturas táctiles: 48 dp en lo secundario, 56 dp en lo principal. */
export const TEXTO_CAMPO = 16;
export const ALTO_TOQUE = TOKENS.toque;
export const ALTO_PRINCIPAL = 46;
const CEBO_APLICADO = 'Cebo de la visita aplicado';
const DURACION_CONFIRMACION_MS = 3000;

export interface PanelEstacionProps {
  est: EstacionMapa | null;
  /** Cuántas estaciones tiene el plano de la elegida (las sin plano cuentan entre ellas). */
  total: number;
  /** Claves (plano y número) de la estación anterior y la siguiente dentro de su plano. */
  vecinas: { anterior: string | null; siguiente: string | null };
  bloqueada: boolean;
  /** Instalación: no se evalúa consumo ni estado, solo el estado físico. */
  esPrimera: boolean;
  /** Al registrar consumo se propone reponer lo consumido (no en una Evaluación). */
  proponeReposicion?: boolean;
  /** Emergencia o Instalación: deja sin inspección, con su motivo, las estaciones pendientes. */
  onNoInspeccionarDemas?: () => void;
  faltantes: number;
  /** Lo que falta (solo después de intentar finalizar). */
  mensajes: readonly string[];
  opcionesCebo: readonly OpcionChip<TipoCeboDrt>[];
  acciones: AccionesEstacion;
  ceboVisita?: CeboVisitaEnTarjeta;
  /** Últimas inspecciones de la estación (del mapa de la visita anterior); vacío si no hay datos. */
  historial: readonly EntradaHistorial[];
  /** Fecha (DD/MM/AAAA) de la última reposición de cebo según el historial; `null`/ausente = sin dato. */
  ultimaReposicion?: string | null;
  /** Hay un plano abierto pero esta estación aún no tiene lugar en él. */
  sinUbicarEnPlano: boolean;
  /** Cuántas estaciones faltan por revisar en esta visita, sin contar la elegida. */
  pendientes: number;
  /** Cuántas faltan en otros planos (o sin plano): con ellas "Siguiente" salta al plano que las tiene. */
  pendientesOtros?: number;
  /** La estación elegida es una de las pendientes (si no queda otra, es "la última pendiente"). */
  actualPendiente: boolean;
  /** Texto cuando no hay ninguna estación (lista vacía). */
  textoVacio: string;
  /** Sin estación elegida: solo la franja con "Siguiente pendiente" (celular, plano a pantalla completa). */
  franja?: boolean;
  /** Celular, vista Plano: la ficha está ampliada. Con `onAlternarAmpliada` la cabecera muestra el botón. */
  ampliada?: boolean;
  onAlternarAmpliada?: () => void;
  /** Celular: suelta la estación y el panel vuelve a la franja. Sin él (tablet, panel fijo) no hay botón de cerrar. */
  onCerrar?: () => void;
  modoEditar?: boolean;
  onRetirar?: () => void;
  onSeleccionar: (clave: string) => void;
  onRegistrarEstado: (clave: string, estado: EstadoEstacionPlanilla) => void;
  onSiguientePendiente: () => void;
  /** Sin pendientes: el botón fijo avanza al paso siguiente del formulario en vez de quedar inerte. */
  onContinuar?: () => void;
}

const OPCIONES_PORCENTAJE = PORCENTAJES_CON_CONSUMO;

const OPCIONES_TIPO: OpcionChip<TipoDispositivoElegible>[] = TIPOS_DISPOSITIVO.map((tipo) => ({
  valor: tipo,
  etiqueta: LEYENDA_TIPO_DISPOSITIVO[tipo].texto,
}));

const redondear = (n: number) => Math.round(n * 100) / 100;

function etiquetaEstado(estado: EstadoEstacionPlanilla, trampa: boolean): string {
  if (estado === 'SIN_ACTIVIDAD') return trampa ? 'Sin captura' : 'Sin actividad';
  if (estado === 'CON_CONSUMO') return trampa ? 'Con captura' : 'Con consumo';
  return estado === 'SIN_ACCESO' ? 'Sin acceso' : 'Extraviada';
}

const RELLENOS_OPCION = {
  marca: undefined,
  dano: TOKENS.naranja,
  SIN_ACTIVIDAD: TOKENS.verde,
  CON_CONSUMO: TOKENS.rojo,
  SIN_ACCESO: TOKENS.amarilloRelleno,
  EXTRAVIADA: TOKENS.ink,
} as const;
const puntosHistorial = StyleSheet.create(
  Object.fromEntries(Object.entries(LEYENDA_ESTADO_VISITA).map(([estado, { color }]) => [estado, { color }])),
);
const ESTADOS: readonly EstadoEstacionPlanilla[] = ['SIN_ACTIVIDAD', 'CON_CONSUMO', 'SIN_ACCESO', 'EXTRAVIADA'];

interface OpcionProps {
  testID?: string;
  etiqueta: string;
  seleccionada: boolean;
  onPress: () => void;
  deshabilitada?: boolean;
  /** Color de relleno al seleccionar (por defecto el verde de marca). */
  tono?: keyof typeof RELLENOS_OPCION;
  accesibilidad?: string;
  crece?: boolean;
  /** Dos opciones por fila (cuadrícula 2x2 con cuatro): el texto cabe sin partir palabras en celulares angostos. */
  enDosColumnas?: boolean;
  /** Mantiene la etiqueta en una sola línea (p. ej. porcentajes de consumo). */
  unaLinea?: boolean;
}

/** Opción grande de una fila (estado, porcentaje, estado físico): relleno y marca de verificación al elegirla, no solo color. */
const Opcion: React.FC<OpcionProps> = ({
  testID,
  etiqueta,
  seleccionada,
  onPress,
  deshabilitada = false,
  tono = 'marca',
  accesibilidad,
  crece = true,
  enDosColumnas = false,
  unaLinea = false,
}) => (
  <Chip
    testID={testID}
    etiqueta={etiqueta}
    seleccionado={seleccionada}
    deshabilitado={deshabilitada}
    onPress={onPress}
    accesibleEtiqueta={accesibilidad}
    relleno={RELLENOS_OPCION[tono]}
    tintaRelleno={tono === 'SIN_ACCESO' ? TOKENS.ink : undefined}
    lineas={unaLinea ? 1 : 2}
    style={crece ? (enDosColumnas ? estilos.opcionDosColumnas : estilos.opcionCrece) : null}
  />
);

const Etiqueta: React.FC<{ texto: string }> = ({ texto }) => <Text style={estilos.etiqueta}>{texto}</Text>;

function CeboVisitaPanel({ ceboVisita, clave, numero, bloqueada }: {
  ceboVisita: CeboVisitaEnTarjeta;
  clave: string;
  numero: number;
  bloqueada: boolean;
}) {
  const [confirmado, setConfirmado] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  const aplicarCebo = () => {
    ceboVisita.onUsarVisita(clave);
    setConfirmado(true);
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(CEBO_APLICADO, { queue: true });
    }
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setConfirmado(false), DURACION_CONFIRMACION_MS);
  };

  return (
    <View testID={ceboVisita.propio ? undefined : `cebo-visita-estacion-${numero}`}>
      <Text style={estilos.pista}>Cebo de la visita · {ceboVisita.resumen}</Text>
      {ceboVisita.propio && !bloqueada ? (
        <Pressable
          testID={`boton-usar-cebo-visita-${numero}`}
          accessibilityRole="button"
          accessibilityHint="Copia la formulación, los gramos, el lote y el vencimiento de la visita"
          style={({ pressed }) => [estilos.botonSecundario, estilos.aplicarCebo, pressed ? estilos.presionado : null]}
          onPress={aplicarCebo}
        >
          <Text style={estilos.botonSecundarioTexto}>Usar cebo de la visita</Text>
        </Pressable>
      ) : null}
      <Text accessibilityLiveRegion="polite" style={confirmado ? estilos.confirmacion : estilos.confirmacionOculta}>
        {confirmado ? CEBO_APLICADO : null}
      </Text>
    </View>
  );
}

/** Campo de la ficha al que se refiere un mensaje de la validación de la planilla (undefined si no es de un campo). */
function campoDeMensaje(m: string): string | undefined {
  if (/observaciones/i.test(m)) return 'observaciones';
  if (/estado físico/i.test(m)) return 'estadoFisico';
  if (/porcentaje/i.test(m)) return 'porcentajeConsumo';
  if (/confirmar consumo|marcar que hubo captura/i.test(m)) return 'estado';
  if (/tipo de cebo/i.test(m)) return 'tipoCebo';
  if (/gramos/i.test(m)) return 'cantidadGramos';
  if (/lote/i.test(m)) return 'lote';
  if (/vencimiento/i.test(m)) return 'vencimiento';
  return undefined;
}

function etiquetaObservacion(est: EstacionMapa): string {
  if (est.estadoFisico === 'MALAS_CONDICIONES') return 'Detalle del daño físico (obligatorio)';
  if (est.estado === 'SIN_ACCESO') return 'Motivo de falta de acceso (obligatorio)';
  if (est.estado === 'EXTRAVIADA') return 'Detalle del extravío (obligatorio)';
  return 'Observaciones';
}

/**
 * Panel de la estación seleccionada del recorrido: lo habitual (estado, consumo, repuesto, estado físico) a un
 * toque; lo demás, plegado en "Más". El botón "Siguiente pendiente" queda fijo abajo, fuera del desplazamiento.
 */
export const PanelEstacion = React.memo(function PanelEstacion({
  est,
  total,
  vecinas,
  bloqueada,
  esPrimera,
  proponeReposicion = true,
  onNoInspeccionarDemas,
  faltantes,
  mensajes,
  opcionesCebo,
  acciones,
  ceboVisita,
  historial,
  ultimaReposicion,
  sinUbicarEnPlano,
  pendientes,
  pendientesOtros = 0,
  actualPendiente,
  textoVacio,
  franja = false,
  ampliada = false,
  onAlternarAmpliada,
  onCerrar,
  modoEditar,
  onRetirar,
  onSeleccionar,
  onRegistrarEstado,
  onSiguientePendiente,
  onContinuar,
}: PanelEstacionProps) {
  // §5.1: causas de malas condiciones (agua, polvo, calor...), del catálogo editable en Mantenimiento.
  const causas = useEtiquetasFormulario((s) => s.causasMalasCondiciones);
  // "Más" se abre por estación: al pasar a otra vuelve plegado y el panel se mantiene corto.
  const [masPara, setMasPara] = useState<string | null>(null);
  const masAbierto = est !== null && masPara === claveEstacion(est);
  const accionDetalles = masAbierto ? 'Ocultar detalles' : 'Más detalles';

  const errores = useMemo(
    () => (est && mensajes.length > 0 ? erroresPorCampoEstacion(est, esPrimera) : {}),
    [est, mensajes.length, esPrimera],
  );

  const sinPendientes = pendientes === 0 && pendientesOtros === 0;
  const continuar = sinPendientes && !actualPendiente && onContinuar !== undefined;
  // Sin nada que hacer (última pendiente o todas revisadas sin paso siguiente) el pie no se muestra.
  const pie =
    sinPendientes && !continuar ? null : (
      <View style={[estilos.pie, continuar ? estilos.pieContinuar : null]}>
        {onNoInspeccionarDemas && !sinPendientes ? (
          <Pressable
            testID="boton-no-inspeccionar-demas"
            onPress={onNoInspeccionarDemas}
            accessibilityRole="button"
            accessibilityLabel="Dejar sin inspección las estaciones pendientes"
            style={({ pressed }) => [estilos.botonNoInspeccionar, pressed ? estilos.presionado : null]}
          >
            <Text style={estilos.botonNoInspeccionarTexto}>No revisar las demás</Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="boton-siguiente-pendiente"
          onPress={continuar ? onContinuar : onSiguientePendiente}
          accessibilityRole="button"
          accessibilityLabel={
            pendientes > 0
              ? `Ir a la siguiente estación pendiente. Faltan ${pendientes} por revisar`
              : pendientesOtros > 0
                ? `Este plano está al día. Ir al siguiente plano con estaciones pendientes. Faltan ${pendientesOtros}`
                : 'Todas las estaciones están revisadas. Continuar al paso Insumos'
          }
          style={({ pressed }) => [estilos.botonSiguiente, pressed ? estilos.presionado : null]}
        >
          <View style={estiloFilaIcono}>
            <Text style={[estilos.botonSiguienteTexto, continuar ? estilos.botonSiguienteTextoContinuar : null]}>
              {pendientes > 0 ? `Faltan ${pendientes} · Siguiente` : pendientesOtros > 0 ? `Plano al día · Faltan ${pendientesOtros} en otro` : 'Continuar a Insumos'}
            </Text>
            <Icono nombre="siguiente" color={continuar ? TOKENS.marcaInk : TOKENS.ink} />
          </View>
        </Pressable>
      </View>
    );

  if (!est && franja) {
    if (!pie) return null;
    return (
      <View testID="panel-estacion-vacio" style={estilos.franja}>
        {pie}
      </View>
    );
  }

  if (!est) {
    return (
      <View testID="panel-estacion-vacio" style={estilos.panel}>
        <View style={estilos.cuerpoVacio}>
          <Text style={estilos.textoVacio}>{textoVacio}</Text>
        </View>
      </View>
    );
  }

  const n = est.numero;
  const clave = claveEstacion(est);
  const tipoDispositivo = tipoDispositivoEnPlanilla(est);
  const trampa = esTrampa(est);
  const consumo = est.estado === 'CON_CONSUMO' && !trampa;
  const reposicionPorMalEstado = !esPrimera && !trampa && est.estadoFisico === 'MALAS_CONDICIONES' && !consumo;
  const mostrarStepperRepuesto = consumo || reposicionPorMalEstado;
  const mostrarEdicion = modoEditar && !bloqueada;
  const revisada = estacionRevisada(est);
  const tituloTipo = LEYENDA_TIPO_DISPOSITIVO[tipoDispositivo ?? 'TRAMPA_SIN_ESPECIFICAR'].texto;
  const observacionObligatoria =
    est.estadoFisico === 'MALAS_CONDICIONES' || est.estado === 'SIN_ACCESO' || est.estado === 'EXTRAVIADA';
  // Los mensajes con campo visible ya se muestran junto a él: arriba quedan solo los que no tienen dónde verse.
  const campoVisible: Record<string, boolean> = {
    estado: !esPrimera,
    porcentajeConsumo: consumo,
    estadoFisico: !sinInspeccion(est),
    observaciones: observacionObligatoria || masAbierto,
    tipoCebo: masAbierto,
    cantidadGramos: masAbierto && !trampa,
    lote: masAbierto && !trampa,
    vencimiento: masAbierto && !trampa,
  };
  const mensajesSinCampo = mensajes.filter((m) => {
    const campo = campoDeMensaje(m);
    return !(campo && campoVisible[campo] && errores[campo]);
  });
  const estiloInput = bloqueada ? INPUT_BLOQUEADO : estilos.input;

  const base = est.cantidadGramos ?? 0;
  const pasoRepuesto = base > 0 ? redondear(base * 0.25) : 5;
  const repuesto = est.cantidadReposicion ?? est.repuestoGramos ?? 0;
  // Lo repuesto se ajustó a mano si no es 0 ni lo que correspondía al porcentaje anterior.
  const repuestoManual = repuesto !== 0 && repuesto !== redondear((base * (est.porcentajeConsumo ?? 0)) / 100);
  const elegirPorcentaje = (p: PorcentajeConsumo) => {
    acciones.cambiarPorcentaje(clave, p);
    // Lo normal es reponer lo consumido; un ajuste manual previo no se pisa.
    if (proponeReposicion) acciones.cambiarRepuesto(clave, repuestoManual ? repuesto : redondear((base * p) / 100));
  };
  const moverRepuesto = (delta: number) => acciones.cambiarRepuesto(clave, Math.max(0, redondear(repuesto + delta)));

  const stepperRepuesto = mostrarStepperRepuesto ? (
    <View style={estilos.filaStepper}>
      {consumo ? <Text style={estilos.etiquetaStepper}>Repuso</Text> : null}
      <Pressable
        testID={`repuesto-menos-${n}`}
        disabled={bloqueada || repuesto <= 0}
        onPress={() => moverRepuesto(-pasoRepuesto)}
        accessibilityRole="button"
        accessibilityLabel="Disminuir lo repuesto"
        accessibilityState={{ disabled: bloqueada || repuesto <= 0 }}
        style={({ pressed }) => [estilos.stepperBoton, pressed ? estilos.presionado : null, bloqueada || repuesto <= 0 ? estilos.inactivo : null]}
      >
        <Icono nombre="menos" tamano="lg" />
      </Pressable>
      <Text testID={`repuesto-valor-${n}`} style={estilos.stepperValor} accessibilityLabel={`Repuso ${repuesto} gramos`}>
        {repuesto} g
      </Text>
      <Pressable
        testID={`repuesto-mas-${n}`}
        disabled={bloqueada}
        onPress={() => moverRepuesto(pasoRepuesto)}
        accessibilityRole="button"
        accessibilityLabel="Aumentar lo repuesto"
        accessibilityState={{ disabled: bloqueada }}
        style={({ pressed }) => [estilos.stepperBoton, pressed ? estilos.presionado : null, bloqueada ? estilos.inactivo : null]}
      >
        <Icono nombre="mas" tamano="lg" />
      </Pressable>
    </View>
  ) : null;

  const selectorTipo = mostrarEdicion || masAbierto ? (
    <View>
      <Etiqueta texto="Tipo de esta estación" />
      <View style={estilos.fila} accessibilityRole="radiogroup" accessibilityLabel="Tipo de esta estación">
        {OPCIONES_TIPO.map((o) => (
          <Opcion
            key={o.valor}
            testID={`chip-estacion-dispositivo-${n}-${o.valor}`}
            etiqueta={o.etiqueta}
            seleccionada={tipoDispositivo === o.valor}
            deshabilitada={bloqueada}
            crece={false}
            onPress={() => acciones.cambiarTipoDispositivo(clave, o.valor)}
          />
        ))}
      </View>
      {tipoDispositivo === undefined ? (
        <Text testID={`pista-dispositivo-sin-especificar-${n}`} style={estilos.pista}>
          Registrada como trampa sin especificar: elija el tipo de trampa.
        </Text>
      ) : null}
    </View>
  ) : null;

  const campoObservacion = (
    <View>
      <Etiqueta texto={etiquetaObservacion(est)} />
      <TextInput
        testID={`input-observacion-estacion-${n}`}
        style={estiloInput}
        editable={!bloqueada}
        value={est.observaciones || ''}
        accessibilityLabel={etiquetaObservacion(est)}
        placeholder={ejemploObservacion(est)}
        placeholderTextColor={TOKENS.placeholder}
        onChangeText={(t) => acciones.cambiarNota(clave, t)}
      />
      {errores.observaciones ? <Text style={estilos.error}>{errores.observaciones}</Text> : null}
    </View>
  );

  return (
    <View testID={`estacion-card-${n}`} style={estilos.panel}>
      <ScrollView style={estilos.scroll} contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <View style={estilos.cabecera}>
          <Pressable
            testID="boton-estacion-anterior"
            disabled={vecinas.anterior === null}
            onPress={() => (vecinas.anterior !== null ? onSeleccionar(vecinas.anterior) : undefined)}
            accessibilityRole="button"
            accessibilityLabel="Estación anterior"
            accessibilityState={{ disabled: vecinas.anterior === null }}
            hitSlop={6}
            style={({ pressed }) => [
              estilos.flecha,
              pressed ? estilos.presionado : null,
              vecinas.anterior === null ? estilos.inactivo : null,
            ]}
          >
            <Icono nombre="anterior" tamano="md" />
          </Pressable>
          <View style={estilos.tituloCaja}>
            <Text style={estilos.titulo} accessibilityRole="header" numberOfLines={2} ellipsizeMode="tail">
              Estación {n} · {tituloTipo}
            </Text>
            <Text
              testID={`estacion-estado-${n}`}
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[estilos.subtitulo, faltantes > 0 ? estilos.subtituloFalta : null]}
            >
              {faltantes === 0 ? `Completa · ${n} de ${total}` : faltantes === 1 ? `Falta 1 dato · ${n} de ${total}` : `Faltan ${faltantes > 99 ? '99+' : faltantes} datos · ${n} de ${total}`}
            </Text>
          </View>
          <Pressable
            testID="boton-estacion-siguiente"
            disabled={vecinas.siguiente === null}
            onPress={() => (vecinas.siguiente !== null ? onSeleccionar(vecinas.siguiente) : undefined)}
            accessibilityRole="button"
            accessibilityLabel="Estación siguiente"
            accessibilityState={{ disabled: vecinas.siguiente === null }}
            hitSlop={6}
            style={({ pressed }) => [
              estilos.flecha,
              pressed ? estilos.presionado : null,
              vecinas.siguiente === null ? estilos.inactivo : null,
            ]}
          >
            <Icono nombre="siguiente" tamano="md" />
          </Pressable>
          {onAlternarAmpliada ? (
            <Pressable
              testID="boton-ampliar-ficha"
              onPress={onAlternarAmpliada}
              accessibilityRole="button"
              accessibilityLabel={ampliada ? 'Reducir ficha' : 'Ampliar ficha'}
              accessibilityState={{ expanded: ampliada }}
              hitSlop={6}
              style={({ pressed }) => [estilos.flecha, pressed ? estilos.presionado : null]}
            >
              <Icono nombre={ampliada ? 'desplegar' : 'plegar'} tamano="md" />
            </Pressable>
          ) : null}
          {onCerrar ? (
            <Pressable
              testID="boton-cerrar-ficha"
              onPress={onCerrar}
              accessibilityRole="button"
              accessibilityLabel="Cerrar ficha"
              hitSlop={6}
              style={({ pressed }) => [estilos.cerrar, pressed ? estilos.presionado : null]}
            >
              <Icono nombre="cerrar" tamano="md" />
            </Pressable>
          ) : null}
        </View>

        {mensajesSinCampo.map((m) => (
          <Text key={`falta-${n}-${m}`} style={estilos.error}>
            • {m}
          </Text>
        ))}

        {faltantes > 0 && !trampa && !est.retirada && !bloqueada && ceboVisita?.falta && !ceboVisita.propio ? (
          <Pressable
            testID={`completar-cebo-visita-${n}`}
            onPress={ceboVisita.onCompletar}
            accessibilityRole="button"
            accessibilityHint="Abre el paso Datos y cebo"
            style={({ pressed }) => [estilos.botonSecundario, pressed ? estilos.presionado : null]}
          >
            <Text style={estilos.botonSecundarioTexto}>Falta {ceboVisita.falta} del cebo de la visita. Completar</Text>
          </Pressable>
        ) : null}

        {est.retirada ? (
          <Text testID={`aviso-retirada-${n}`} style={estilos.aviso}>
            Estación retirada en esta visita.
          </Text>
        ) : null}
        {est.retirada && !bloqueada ? (
          <Pressable
            testID={`deshacer-retiro-${n}`}
            onPress={() => acciones.cambiarDato(clave, 'retirada', false)}
            accessibilityRole="button"
            accessibilityLabel="Deshacer retiro de la estación"
            style={({ pressed }) => [estilos.botonSecundario, pressed ? estilos.presionado : null]}
          >
            <Text style={estilos.botonSecundarioTexto}>Deshacer retiro</Text>
          </Pressable>
        ) : null}
        {sinUbicarEnPlano ? (
          <Text testID={`aviso-sin-ubicar-${n}`} style={estilos.aviso}>
            Esta estación aún no tiene lugar en el plano. Use «Editar plano» y toque el plano para ubicarla.
          </Text>
        ) : null}

        {historial.length > 0 ? (
          <Text
            testID={`historial-estacion-${n}`}
            style={estilos.historialItem}
            numberOfLines={1}
            accessibilityLabel="Últimas inspecciones de la estación"
          >
            Últimas:{' '}
            {historial.map((h, i) => (
              <Text key={`${h.fecha}-${i}`}>
                {i > 0 ? ' · ' : ''}
                {h.fecha} <Text style={puntosHistorial[h.estado]}>●</Text> {h.texto}
              </Text>
            ))}
          </Text>
        ) : null}

        {ultimaReposicion ? (
          <Text testID={`ultima-reposicion-${n}`} style={estilos.historialItem} numberOfLines={1}>
            Última reposición: {ultimaReposicion}
          </Text>
        ) : null}

        {mostrarEdicion ? (
          <View testID="panel-editar-estacion" style={estilos.bloque}>
            {selectorTipo}
            <Pressable
              testID={`boton-retirar-estacion-${n}`}
              onPress={onRetirar}
              disabled={!onRetirar}
              accessibilityRole="button"
              accessibilityState={{ disabled: !onRetirar }}
              style={({ pressed }) => [
                estilos.botonSecundario,
                estilos.botonRetirar,
                !onRetirar ? estilos.inactivo : null,
                pressed ? estilos.presionado : null,
              ]}
            >
              <View style={estiloFilaIcono}>
                <Icono nombre="eliminar" color={TOKENS.rojo} />
                <Text style={[estilos.botonSecundarioTexto, estilos.textoRetirar]}>Retirar estación</Text>
              </View>
            </Pressable>
          </View>
        ) : null}

        {!esPrimera ? (
          <View style={estilos.bloque}>
            <View style={estilos.fila} accessibilityRole="radiogroup" accessibilityLabel="Estado de la estación">
              {ESTADOS.map((estado) => (
                <Opcion
                  key={estado}
                  testID={`chip-estado-estacion-${estado}`}
                  etiqueta={etiquetaEstado(estado, trampa)}
                  seleccionada={revisada && est.estado === estado}
                  tono={estado}
                  enDosColumnas
                  deshabilitada={bloqueada}
                  onPress={() => onRegistrarEstado(clave, estado)}
                />
              ))}
            </View>
            {errores.estado ? <Text style={estilos.error}>{errores.estado}</Text> : null}
          </View>
        ) : (
          <Text style={estilos.aviso}>
            {trampa
              ? 'Instalación: trampa colocada. No se evalúa captura.'
              : 'Instalación: cebo instalado al 100 %. No se evalúa consumo.'}
          </Text>
        )}

        {consumo ? (
          <View style={estilos.bloque}>
            <Etiqueta texto="Consumo" />
            <View style={estilos.fila} accessibilityRole="radiogroup" accessibilityLabel="Porcentaje de consumo">
              {OPCIONES_PORCENTAJE.map((p) => (
                <Opcion
                  key={p}
                  testID={`chip-porcentaje-estacion-${n}-${p}`}
                  etiqueta={`${p}%`}
                  unaLinea
                  seleccionada={est.porcentajeConsumo === p}
                  deshabilitada={bloqueada}
                  onPress={() => elegirPorcentaje(p as PorcentajeConsumo)}
                />
              ))}
            </View>
            {errores.porcentajeConsumo ? <Text style={estilos.error}>{errores.porcentajeConsumo}</Text> : null}
            {stepperRepuesto}
          </View>
        ) : null}

        {/* Sin acceso o extraviada: nadie vio la estación, no hay estado físico que anotar. */}
        {sinInspeccion(est) ? null : <View style={estilos.bloque}>
          <View style={estilos.filaFisico}>
            <Text style={estilos.etiquetaFisico}>Estado físico</Text>
            <View style={estilos.chipsFisico} accessibilityRole="radiogroup" accessibilityLabel="Estado físico de la estación">
              {(['BUENAS_CONDICIONES', 'MALAS_CONDICIONES'] as const satisfies readonly EstadoFisicoEstacion[]).map((ef) => (
                <Opcion
                  key={ef}
                  testID={`chip-estado-fisico-estacion-${n}-${ef}`}
                  etiqueta={ef === 'BUENAS_CONDICIONES' ? 'Bueno' : 'Malo'}
                  accesibilidad={ef === 'BUENAS_CONDICIONES' ? 'Estado físico bueno' : 'Estado físico malo'}
                  seleccionada={est.estadoFisico === ef}
                  tono={ef === 'MALAS_CONDICIONES' ? 'dano' : 'marca'}
                  deshabilitada={bloqueada}
                  onPress={() => acciones.cambiarEstadoFisico(clave, ef)}
                />
              ))}
            </View>
          </View>
          {errores.estadoFisico ? <Text style={estilos.error}>{errores.estadoFisico}</Text> : null}
          {est.estadoFisico === 'MALAS_CONDICIONES' && (causas.length > 0 || est.causaEstadoFisico) ? (
            <View style={estilos.filaFisico}>
              <Text style={estilos.etiquetaFisico}>Causa</Text>
              <View style={estilos.chipsFisico} accessibilityRole="radiogroup" accessibilityLabel="Causa de las malas condiciones">
                {[...causas, ...(est.causaEstadoFisico && !causas.includes(est.causaEstadoFisico) ? [est.causaEstadoFisico] : [])].map((causa) => (
                  <Opcion
                    key={causa}
                    testID={`chip-causa-estacion-${n}-${causa}`}
                    etiqueta={causa}
                    accesibilidad={`Causa: ${causa}`}
                    seleccionada={est.causaEstadoFisico === causa}
                    deshabilitada={bloqueada}
                    onPress={() => acciones.cambiarDato(clave, 'causaEstadoFisico', est.causaEstadoFisico === causa ? undefined : causa)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {reposicionPorMalEstado ? (
            <View style={estilos.ceboVisita}>
              <Etiqueta texto="Cambio de cebo por mal estado (g)" />
              <View style={estilos.filaReposicion}>
                {stepperRepuesto}
                {base > 0 && !bloqueada ? (
                  <Pressable
                    testID={`boton-reponer-base-${n}`}
                    onPress={() => acciones.cambiarRepuesto(clave, base)}
                    accessibilityRole="button"
                    style={({ pressed }) => [estilos.botonSecundario, pressed ? estilos.presionado : null]}
                  >
                    <Text style={estilos.botonSecundarioTexto}>{`Reponer ${base} g`}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>}

        {observacionObligatoria ? campoObservacion : null}

        {!trampa && ceboVisita ? (
          <CeboVisitaPanel key={clave} ceboVisita={ceboVisita} clave={clave} numero={n} bloqueada={bloqueada} />
        ) : null}

        <Pressable
          testID={`boton-mas-estacion`}
          onPress={() => setMasPara(masAbierto ? null : clave)}
          accessibilityRole="button"
          accessibilityLabel={`${accionDetalles} de la estación`}
          accessibilityState={{ expanded: masAbierto }}
          style={({ pressed }) => [estilos.botonMas, pressed ? estilos.presionado : null]}
        >
          <View style={estiloFilaIcono}>
            <Icono nombre={masAbierto ? 'desplegar' : 'siguiente'} />
            <Text style={estilos.botonMasTexto}>{accionDetalles}</Text>
          </View>
        </Pressable>

        {masAbierto ? (
          <View testID={`mas-estacion-${n}`} style={estilos.mas}>
            {observacionObligatoria ? null : campoObservacion}

            {mostrarEdicion ? null : selectorTipo}

            {!trampa && ceboVisita && !ceboVisita.propio ? (
              <View style={estilos.ceboVisita}>
                {errores.tipoCebo || errores.cantidadGramos || errores.lote || errores.vencimiento ? (
                  <Text style={estilos.error}>Complete el cebo en el Paso 1 (Datos y cebo).</Text>
                ) : null}
                <Pressable
                  testID={`boton-cambiar-cebo-${n}`}
                  disabled={bloqueada}
                  accessibilityRole="button"
                  accessibilityLabel={`Cambiar cebo de la estación ${n}`}
                  style={({ pressed }) => [estilos.botonSecundario, bloqueada ? estilos.inactivo : null, pressed ? estilos.presionado : null]}
                  onPress={() => ceboVisita.onMarcarPropio(clave)}
                >
                  <Text style={estilos.botonSecundarioTexto}>Cambiar cebo de la estación</Text>
                </Pressable>
              </View>
            ) : (
              <View style={estilos.ceboVisita}>
                <Etiqueta texto={trampa ? 'Atrayente (opcional)' : 'Formulación de cebo'} />
                <View style={estilos.fila} accessibilityRole="radiogroup" accessibilityLabel={trampa ? 'Atrayente de la trampa' : 'Formulación de cebo'}>
                  {opcionesCebo.map((o) => (
                    <Opcion
                      key={o.valor}
                      testID={`chip-cebo-estacion-${n}-${o.valor}`}
                      etiqueta={o.etiqueta}
                      seleccionada={est.tipoCebo === o.valor}
                      deshabilitada={bloqueada}
                      crece={false}
                      // En una trampa el atrayente es opcional: elegir de nuevo el mismo lo quita.
                      onPress={() => acciones.cambiarDato(clave, 'tipoCebo', trampa && est.tipoCebo === o.valor ? undefined : o.valor)}
                    />
                  ))}
                </View>
                {errores.tipoCebo ? <Text style={estilos.error}>{errores.tipoCebo}</Text> : null}
                {trampa ? null : (
                  <View>
                    <Etiqueta texto="Gramos base" />
                    <CampoDecimal
                      testID={`input-gramos-base-estacion-${n}`}
                      style={estiloInput}
                      editable={!bloqueada}
                      valor={est.cantidadGramos}
                      vacioComo={0}
                      accessibilityLabel="Gramos base del cebo"
                      placeholder="Ej. 20"
                      placeholderTextColor={TOKENS.placeholder}
                      onCambio={(g) => acciones.cambiarGramosBase(clave, g ?? 0)}
                    />
                    {errores.cantidadGramos ? <Text style={estilos.error}>{errores.cantidadGramos}</Text> : null}
                    <SelectorLote
                      titulo="Lote del cebo"
                      lote={est.lote ?? ''}
                      vencimiento={est.vencimiento}
                      inventario={ceboVisita?.lotes}
                      actualizadoEn={ceboVisita?.lotesActualizadosEn}
                      hoy={ceboVisita?.fechaServicio ?? fechaHoy()}
                      bloqueada={bloqueada}
                      errorLote={errores.lote}
                      errorVencimiento={errores.vencimiento}
                      onCambiar={({ lote, vencimiento }) => {
                        if (lote !== (est.lote ?? '')) acciones.cambiarDato(clave, 'lote', lote);
                        if (vencimiento !== est.vencimiento) acciones.cambiarDato(clave, 'vencimiento', vencimiento);
                      }}
                      testIDs={{
                        grupo: `lotes-estacion-${n}`,
                        opcion: `lote-chip-estacion-${n}`,
                        entrada: `input-lote-estacion-${n}`,
                        vencimiento: `selector-vencimiento-${n}`,
                        aviso: `aviso-lote-estacion-${n}`,
                      }}
                    />
                  </View>
                )}
              </View>
            )}

            {consumo ? (
              <View>
                <Etiqueta texto="Consumo (gramos)" />
                <CampoDecimal
                  testID={`input-consumo-estacion-${n}`}
                  style={estiloInput}
                  editable={!bloqueada}
                  valor={est.consumoGramos}
                  vacioComo={0}
                  accessibilityLabel="Consumo en gramos"
                  placeholder="Ej. 10"
                  placeholderTextColor={TOKENS.placeholder}
                  onCambio={(g) => acciones.cambiarConsumo(clave, g ?? 0)}
                />
                <Text style={estilos.pista}>
                  Consumo: {est.consumoGramos ?? 0} g ({est.porcentajeConsumo ?? 0} %) · Reposición: {repuesto} g
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      {pie}
    </View>
  );
});

const estilos = StyleSheet.create({
  panel: { flex: 1, backgroundColor: TOKENS.panelRaised, borderTopWidth: 2, borderColor: TOKENS.ink },
  franja: { backgroundColor: TOKENS.panelRaised },
  scroll: { flex: 1 },
  contenido: { padding: TOKENS.esp.sm, gap: TOKENS.esp.sm },
  cuerpoVacio: { flex: 1, padding: TOKENS.esp.lg, justifyContent: 'center' },
  textoVacio: { ...fuente('700'), fontSize: TOKENS.fs.destacado, color: TOKENS.ink, textAlign: 'center' },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flecha: {
    width: TOKENS.toque,
    height: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radiusMd,
    backgroundColor: TOKENS.panel,
  },
  cerrar: {
    width: TOKENS.toque,
    height: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radiusMd,
    backgroundColor: TOKENS.panel,
  },
  tituloCaja: { flex: 1, minWidth: 0 },
  titulo: { ...fuente('700'), fontSize: 17, color: TOKENS.ink },
  subtitulo: { ...fuente('400'), fontSize: 13, color: TOKENS.inkSoft },
  subtituloFalta: { color: TOKENS.rojo, ...fuente('700') },
  bloque: { gap: 6 },
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink, marginBottom: TOKENS.esp.xs },
  opcionCrece: { flexGrow: 1, flexBasis: '22%', minWidth: 0, paddingHorizontal: 6, alignItems: 'center' },
  opcionDosColumnas: { flexGrow: 1, flexBasis: '45%', alignItems: 'center' },
  presionado: { opacity: 0.75 },
  inactivo: { opacity: 0.45 },
  filaStepper: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.md },
  filaReposicion: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: TOKENS.esp.sm },
  etiquetaStepper: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink, minWidth: 64 },
  stepperBoton: {
    width: ALTO_PRINCIPAL,
    height: ALTO_PRINCIPAL,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panel,
  },
  stepperValor: { ...fuente('700'), fontSize: 20, color: TOKENS.ink, minWidth: 72, textAlign: 'center' },
  error: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.rojo },
  aviso: {
    ...fuente('700'),
    fontSize: TEXTO_CAMPO,
    color: TOKENS.inkSoft,
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
  },
  pista: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft, marginTop: TOKENS.esp.xs },
  historialItem: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  botonMas: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panel,
  },
  botonMasTexto: { ...fuente('700'), fontSize: 17, color: TOKENS.ink },
  botonMasPista: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft },
  mas: { gap: TOKENS.esp.md },
  input: {
    ...fuente('400'),
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    minHeight: TOKENS.toque,
    fontSize: TEXTO_CAMPO,
    color: TOKENS.ink,
  },
  inputBloqueado: { backgroundColor: TOKENS.panel, color: TOKENS.inkFaint },
  ceboVisita: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    gap: TOKENS.esp.sm,
  },
  botonSecundario: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    borderColor: TOKENS.info,
    backgroundColor: TOKENS.infoInk,
  },
  botonSecundarioTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.info, textAlign: 'center' },
  botonRetirar: { alignSelf: 'flex-start', borderColor: TOKENS.rojo, backgroundColor: TOKENS.rojoInk },
  textoRetirar: { color: TOKENS.rojo },
  aplicarCebo: { marginTop: TOKENS.esp.sm },
  confirmacion: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.verde, marginTop: TOKENS.esp.xs },
  confirmacionOculta: { height: 0 },
  pie: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panel,
  },
  pieContinuar: { backgroundColor: TOKENS.marca, borderColor: TOKENS.marcaBorde },
  botonNoInspeccionar: { minHeight: TOKENS.toque, flexShrink: 1, marginRight: 'auto', justifyContent: 'center', paddingHorizontal: TOKENS.esp.md },
  botonNoInspeccionarTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.info },
  botonSiguiente: { minHeight: TOKENS.toque, minWidth: TOKENS.toque, flexShrink: 1, justifyContent: 'center', paddingHorizontal: TOKENS.esp.lg },
  botonSiguienteTexto: { ...fuente('700'), flexShrink: 1, fontSize: 17, color: TOKENS.ink },
  botonSiguienteTextoContinuar: { color: TOKENS.marcaInk },
  filaFisico: { flexDirection: 'row', alignItems: 'center', minHeight: ALTO_TOQUE, gap: TOKENS.esp.sm },
  etiquetaFisico: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  chipsFisico: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: TOKENS.esp.sm },
});

const INPUT_BLOQUEADO = [estilos.input, estilos.inputBloqueado];
