import React, { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ItemEstacionPlanilla } from '@gafer/contracts';
import { LEYENDA_ESTADO_VISITA } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Icono } from '../../../../../shared/ui';
import { claveEstacion } from '../../../model/estaciones-drt';
import { estacionRevisada } from '../../../model/recorrido-estaciones';
import { TEXTO_CAMPO } from './PanelEstacion';

const LADO = 60;

type Clave = 'pendiente' | 'retirada' | 'SIN_ACTIVIDAD' | 'CON_CONSUMO' | 'SIN_ACCESO' | 'EXTRAVIADA';

/** Relleno por estado (misma paleta del plano). Gris y discontinuo = aún no revisada en esta visita. */
const ESTILO: Record<Clave, { fondo: string; texto: string; marca: string; nombre: string }> = {
  pendiente: { fondo: '#d6d2ca', texto: TOKENS.ink, marca: '', nombre: 'sin revisar' },
  retirada: { fondo: '#b9b2a8', texto: TOKENS.ink, marca: '−', nombre: 'retirada' },
  SIN_ACTIVIDAD: { fondo: LEYENDA_ESTADO_VISITA.SIN_ACTIVIDAD.color, texto: '#ffffff', marca: '✓', nombre: 'sin actividad' },
  CON_CONSUMO: { fondo: LEYENDA_ESTADO_VISITA.CON_ACTIVIDAD.color, texto: '#1c1c1c', marca: '▲', nombre: 'con actividad' },
  SIN_ACCESO: { fondo: LEYENDA_ESTADO_VISITA.SIN_INSPECCION.color, texto: '#1c1c1c', marca: '✕', nombre: 'sin acceso' },
  EXTRAVIADA: { fondo: '#1c1c1c', texto: '#ffffff', marca: '?', nombre: 'extraviada' },
};

const claveDe = (est: ItemEstacionPlanilla): Clave => {
  if (est.retirada) return 'retirada';
  if (!estacionRevisada(est)) return 'pendiente';
  return est.estado;
};

interface ChipProps {
  /** Clave de la estación (plano y número). */
  id: string;
  numero: number;
  clave: Clave;
  auraCritica?: 'ROJO' | 'NARANJA';
  seleccionada: boolean;
  onSeleccionar: (clave: string) => void;
}

const ChipEstacion = React.memo(function ChipEstacion({ id, numero, clave, auraCritica, seleccionada, onSeleccionar }: ChipProps) {
  const e = ESTILO[clave];
  const alTocar = useCallback(() => onSeleccionar(id), [onSeleccionar, id]);
  return (
    <Pressable
      testID={`tile-estacion-${numero}`}
      onPress={alTocar}
      accessibilityRole="button"
      accessibilityLabel={`Estación ${numero}, ${e.nombre}${auraCritica ? ', atención prioritaria' : ''}`}
      accessibilityState={{ selected: seleccionada }}
      style={({ pressed }) => [
        estilos.chip,
        { backgroundColor: e.fondo },
        clave === 'pendiente' ? estilos.chipPendiente : null,
        seleccionada ? estilos.chipSeleccionado : null,
        pressed ? estilos.presionado : null,
      ]}
    >
      <Text style={[estilos.numero, { color: e.texto }]}>{numero}</Text>
      {e.marca ? <Text style={[estilos.marca, { color: e.texto }]}>{e.marca}</Text> : null}
      {auraCritica ? (
        <View
          testID={`aura-critica-${numero}`}
          style={[estilos.auraCritica, auraCritica === 'ROJO' ? estilos.auraRoja : estilos.auraNaranja]}
        />
      ) : null}
    </Pressable>
  );
});

export interface ListaRecorridoProps {
  estaciones: readonly ItemEstacionPlanilla[];
  aurasCriticas?: Readonly<Record<string, 'ROJO' | 'NARANJA'>>;
  /** Estaciones sin plano asignado (solo si la sede tiene planos); van en una sección aparte. */
  sinPlano?: readonly ItemEstacionPlanilla[];
  /** Clave (plano y número) de la estación elegida. */
  seleccionada: string | null;
  bloqueada: boolean;
  /** Número que tendrá la estación nueva; null si ya no caben más. */
  siguienteNumero: number | null;
  /** "+ N" lleva al plano (la estación nace ubicada) en vez de crearla sin plano. */
  agregaEnPlano?: boolean;
  onSeleccionar: (clave: string) => void;
  onAgregar: () => void;
}

/** Vista Lista: cuadrícula de chips por número, coloreados por estado, terminada en la baldosa "+ N" que crea la siguiente estación. */
export const ListaRecorrido: React.FC<ListaRecorridoProps> = ({
  estaciones,
  aurasCriticas,
  sinPlano = [],
  seleccionada,
  bloqueada,
  siguienteNumero,
  agregaEnPlano = false,
  onSeleccionar,
  onAgregar,
}) => (
  <ScrollView testID="lista-recorrido" style={estilos.zona} contentContainerStyle={estilos.contenido}>
    <View testID="chips-estaciones" style={estilos.cuadricula}>
      {estaciones.map((est) => (
        <ChipEstacion
          key={claveEstacion(est)}
          id={claveEstacion(est)}
          numero={est.numero}
          clave={claveDe(est)}
          auraCritica={aurasCriticas?.[String(est.numero)]}
          seleccionada={seleccionada === claveEstacion(est)}
          onSeleccionar={onSeleccionar}
        />
      ))}
      {!bloqueada && siguienteNumero !== null ? (
        <Pressable
          testID="boton-agregar-estacion"
          onPress={onAgregar}
          accessibilityRole="button"
          accessibilityLabel={agregaEnPlano ? `Agregar la estación ${siguienteNumero} en el plano` : `Agregar la estación ${siguienteNumero}`}
          style={({ pressed }) => [estilos.chip, estilos.chipAgregar, pressed ? estilos.presionado : null]}
        >
          <Icono nombre="mas" color={TOKENS.marcaInk} />
          <Text style={[estilos.numero, { color: TOKENS.marcaInk }]}>{siguienteNumero}</Text>
        </Pressable>
      ) : null}
    </View>
    {sinPlano.length > 0 ? (
      <View testID="seccion-sin-plano" style={estilos.seccion}>
        <Text style={estilos.tituloSeccion}>Sin plano asignado ({sinPlano.length})</Text>
        <Text style={estilos.pie}>Elija una y use Editar plano para ubicarla</Text>
        <View testID="chips-sin-plano" style={estilos.cuadricula}>
          {sinPlano.map((est) => (
            <ChipEstacion key={claveEstacion(est)} id={claveEstacion(est)} numero={est.numero} clave={claveDe(est)} seleccionada={seleccionada === claveEstacion(est)} onSeleccionar={onSeleccionar} />
          ))}
        </View>
      </View>
    ) : null}
    {estaciones.length + sinPlano.length > 0 ? (
      <Text style={estilos.pie}>Gris con borde discontinuo: aún no revisada en esta visita.</Text>
    ) : null}
  </ScrollView>
);

const estilos = StyleSheet.create({
  zona: { flex: 1, backgroundColor: TOKENS.bg },
  contenido: { padding: TOKENS.esp.md, gap: TOKENS.esp.md },
  cuadricula: { flexDirection: 'row', flexWrap: 'wrap', gap: TOKENS.esp.sm },
  chip: {
    width: LADO,
    height: LADO,
    borderRadius: TOKENS.radius,
    borderWidth: 2,
    borderColor: TOKENS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAgregar: { backgroundColor: TOKENS.marca, borderColor: TOKENS.marcaBorde },
  chipPendiente: { borderStyle: 'dashed', borderColor: '#6b7280' },
  chipSeleccionado: { borderWidth: 5, borderColor: TOKENS.ink },
  auraCritica: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: TOKENS.sobreColor,
  },
  auraRoja: { backgroundColor: TOKENS.rojo },
  auraNaranja: { backgroundColor: TOKENS.naranja },
  numero: { ...fuente('700'), fontSize: 20 },
  marca: { ...fuente('700'), fontSize: TEXTO_CAMPO },
  seccion: { gap: TOKENS.esp.sm },
  tituloSeccion: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  pie: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft },
  presionado: { opacity: 0.75 },
  inactivo: { opacity: 0.45 },
});
