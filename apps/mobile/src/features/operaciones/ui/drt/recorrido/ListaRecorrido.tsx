import React, { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ItemEstacionPlanilla } from '@gafer/contracts';
import { LEYENDA_ESTADO_VISITA } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../../../shared/ui';
import { estacionRevisada } from '../../../model/recorrido-estaciones';
import { ALTO_PRINCIPAL, TEXTO_CAMPO } from './PanelEstacion';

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
  numero: number;
  clave: Clave;
  seleccionada: boolean;
  onSeleccionar: (numero: number) => void;
}

const ChipEstacion = React.memo(function ChipEstacion({ numero, clave, seleccionada, onSeleccionar }: ChipProps) {
  const e = ESTILO[clave];
  const alTocar = useCallback(() => onSeleccionar(numero), [onSeleccionar, numero]);
  return (
    <Pressable
      testID={`tile-estacion-${numero}`}
      onPress={alTocar}
      accessibilityRole="button"
      accessibilityLabel={`Estación ${numero}, ${e.nombre}`}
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
    </Pressable>
  );
});

export interface ListaRecorridoProps {
  estaciones: readonly ItemEstacionPlanilla[];
  seleccionada: number | null;
  bloqueada: boolean;
  /** Se puede crear un plano nuevo desde aquí. */
  puedeCrearPlano: boolean;
  onSeleccionar: (numero: number) => void;
  onAgregar: () => void;
  onNuevoPlano: () => void;
}

/** Vista Lista: cuadrícula de chips por número, coloreados por estado, con el acceso a agregar y a fotografiar el plano. */
export const ListaRecorrido: React.FC<ListaRecorridoProps> = ({
  estaciones,
  seleccionada,
  bloqueada,
  puedeCrearPlano,
  onSeleccionar,
  onAgregar,
  onNuevoPlano,
}) => (
  <ScrollView testID="lista-recorrido" style={estilos.zona} contentContainerStyle={estilos.contenido}>
    <View style={estilos.acciones}>
      <Pressable
        testID="boton-agregar-estacion"
        disabled={bloqueada}
        onPress={onAgregar}
        accessibilityRole="button"
        accessibilityLabel="Agregar la siguiente estación"
        style={({ pressed }) => [estilos.accion, bloqueada ? estilos.inactivo : null, pressed ? estilos.presionado : null]}
      >
        <View style={estiloFilaIcono}>
          <Icono nombre="mas" color={TOKENS.marcaInk} />
          <Text style={estilos.accionTexto}>Agregar estación</Text>
        </View>
      </Pressable>
      {puedeCrearPlano && !bloqueada ? (
        <Pressable
          testID="boton-tomar-foto-plano"
          onPress={onNuevoPlano}
          accessibilityRole="button"
          accessibilityLabel="Tomar foto del plano para crear un plano"
          style={({ pressed }) => [estilos.accion, estilos.accionSecundaria, pressed ? estilos.presionado : null]}
        >
          <View style={estiloFilaIcono}>
            <Icono nombre="camara" color={TOKENS.ink} />
            <Text style={[estilos.accionTexto, estilos.accionSecundariaTexto]}>Tomar foto del plano</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
    <View testID="chips-estaciones" style={estilos.cuadricula}>
      {estaciones.map((est) => (
        <ChipEstacion key={est.numero} numero={est.numero} clave={claveDe(est)} seleccionada={seleccionada === est.numero} onSeleccionar={onSeleccionar} />
      ))}
    </View>
    {estaciones.length > 0 ? (
      <Text style={estilos.pie}>Gris con borde discontinuo: aún no revisada en esta visita.</Text>
    ) : null}
  </ScrollView>
);

const estilos = StyleSheet.create({
  zona: { flex: 1, backgroundColor: TOKENS.bg },
  contenido: { padding: TOKENS.esp.md, gap: TOKENS.esp.md },
  acciones: { flexDirection: 'row', flexWrap: 'wrap', gap: TOKENS.esp.sm },
  accion: {
    flexGrow: 1,
    minHeight: ALTO_PRINCIPAL,
    paddingHorizontal: TOKENS.esp.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.marca,
    borderWidth: 2,
    borderColor: TOKENS.marcaBorde,
  },
  accionTexto: { ...fuente('700'), fontSize: 17, color: TOKENS.marcaInk },
  accionSecundaria: { backgroundColor: TOKENS.panelRaised, borderColor: TOKENS.ink },
  accionSecundariaTexto: { color: TOKENS.ink },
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
  chipPendiente: { borderStyle: 'dashed', borderColor: '#6b7280' },
  chipSeleccionado: { borderWidth: 5, borderColor: TOKENS.ink },
  numero: { ...fuente('700'), fontSize: 20 },
  marca: { ...fuente('700'), fontSize: TEXTO_CAMPO },
  pie: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft },
  presionado: { opacity: 0.75 },
  inactivo: { opacity: 0.45 },
});
