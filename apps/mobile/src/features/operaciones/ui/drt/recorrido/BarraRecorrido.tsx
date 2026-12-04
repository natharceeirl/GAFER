import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TipoDispositivoElegible } from '@gafer/contracts';
import { LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import type { PlanoMapa } from '../../../model/mapa-murino.service';
import { ALTO_TOQUE, TEXTO_CAMPO } from './PanelEstacion';

export type ModoRecorrido = 'inspeccionar' | 'editar';
export type VistaRecorrido = 'plano' | 'lista';

interface OpcionSegmento<T extends string> {
  valor: T;
  etiqueta: string;
  testID: string;
  accesibilidad: string;
  deshabilitada?: boolean;
}

function Segmentado<T extends string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
  crece,
}: {
  opciones: readonly OpcionSegmento<T>[];
  valor: T;
  onCambio: (v: T) => void;
  etiqueta: string;
  crece?: boolean;
}) {
  return (
    <View style={[estilos.segmentado, crece ? estilos.segmentadoCrece : null]} accessibilityRole="tablist" accessibilityLabel={etiqueta}>
      {opciones.map((o) => {
        const elegido = o.valor === valor;
        return (
          <Pressable
            key={o.valor}
            testID={o.testID}
            disabled={o.deshabilitada}
            onPress={() => onCambio(o.valor)}
            accessibilityRole="tab"
            accessibilityLabel={o.accesibilidad}
            accessibilityState={{ selected: elegido, disabled: o.deshabilitada }}
            style={({ pressed }) => [
              estilos.segmento,
              elegido ? estilos.segmentoElegido : null,
              pressed ? estilos.presionado : null,
              o.deshabilitada ? estilos.inactivo : null,
            ]}
          >
            <Text style={[estilos.segmentoTexto, elegido ? estilos.segmentoTextoElegido : null]} numberOfLines={1}>
              {o.etiqueta}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface BarraRecorridoProps {
  planos: readonly PlanoMapa[];
  planoId: string | undefined;
  /** "12/30 revisadas" ya compuesto (total de la visita y, con varios planos, el del plano abierto). */
  textoAvance: string;
  modo: ModoRecorrido;
  vista: VistaRecorrido;
  /** Hay un plano con el que se puede ver el mapa. */
  hayPlano: boolean;
  bloqueada: boolean;
  /** Pantalla estrecha: etiquetas cortas. */
  compacta: boolean;
  tipoNuevo: TipoDispositivoElegible;
  /** Se puede crear un plano nuevo (hay conexión con el mapa del proyecto). */
  puedeCrearPlano: boolean;
  onPlano: (id: string) => void;
  onModo: (m: ModoRecorrido) => void;
  onVista: (v: VistaRecorrido) => void;
  onTipoNuevo: (t: TipoDispositivoElegible) => void;
  onLeyenda: () => void;
  onNuevoPlano: () => void;
}

/** Barra superior del recorrido: avance, modo (inspeccionar o editar), vista (plano o lista), leyenda y planos. */
export const BarraRecorrido: React.FC<BarraRecorridoProps> = ({
  planos,
  planoId,
  textoAvance,
  modo,
  vista,
  hayPlano,
  bloqueada,
  compacta,
  tipoNuevo,
  puedeCrearPlano,
  onPlano,
  onModo,
  onVista,
  onTipoNuevo,
  onLeyenda,
  onNuevoPlano,
}) => {
  const editando = modo === 'editar' && vista === 'plano' && !bloqueada;
  return (
    <View testID="barra-recorrido" style={estilos.barra}>
      <View style={estilos.fila}>
        <Text testID="recorrido-avance" style={estilos.avance} accessibilityLabel={`Avance del recorrido: ${textoAvance}`}>
          {textoAvance}
        </Text>
        <Pressable
          testID="boton-leyenda"
          onPress={onLeyenda}
          accessibilityRole="button"
          accessibilityLabel="Abrir la leyenda del mapa"
          style={({ pressed }) => [estilos.boton, pressed ? estilos.presionado : null]}
        >
          <Text style={estilos.botonTexto}>Leyenda</Text>
        </Pressable>
      </View>

      <View style={estilos.fila}>
        <Segmentado<ModoRecorrido>
          etiqueta="Modo del recorrido"
          valor={modo}
          onCambio={onModo}
          crece
          opciones={[
            { valor: 'inspeccionar', etiqueta: 'Inspeccionar', testID: 'modo-inspeccionar', accesibilidad: 'Modo inspeccionar: no se mueve nada' },
            {
              valor: 'editar',
              etiqueta: compacta ? '✎ Editar' : '✎ Editar plano',
              testID: 'modo-editar',
              accesibilidad: 'Modo editar plano: crear, mover y retirar estaciones',
              deshabilitada: bloqueada || vista !== 'plano',
            },
          ]}
        />
        <Segmentado<VistaRecorrido>
          etiqueta="Vista de las estaciones"
          valor={vista}
          onCambio={onVista}
          opciones={[
            { valor: 'plano', etiqueta: 'Plano', testID: 'vista-estaciones-plano', accesibilidad: 'Ver el plano', deshabilitada: !hayPlano },
            { valor: 'lista', etiqueta: 'Lista', testID: 'vista-estaciones-lista', accesibilidad: 'Ver la lista de estaciones' },
          ]}
        />
      </View>

      {planos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filaPlanos} accessibilityLabel="Plano del local">
          {planos.map((p) => {
            const elegido = p.id === planoId;
            return (
              <Pressable
                key={p.id}
                testID={`mapa-plano-${p.id}`}
                onPress={() => onPlano(p.id)}
                accessibilityRole="radio"
                accessibilityLabel={`Plano ${p.nombre}${p.pendiente ? ', pendiente de subir' : ''}`}
                accessibilityState={{ selected: elegido, checked: elegido }}
                style={({ pressed }) => [estilos.chipPlano, elegido ? estilos.chipPlanoElegido : null, pressed ? estilos.presionado : null]}
              >
                <Text style={[estilos.chipPlanoTexto, elegido ? estilos.chipPlanoTextoElegido : null]}>
                  {elegido ? '✓ ' : ''}
                  {p.pendiente ? `${p.nombre} (pendiente)` : p.nombre}
                </Text>
              </Pressable>
            );
          })}
          {puedeCrearPlano && !bloqueada ? (
            <Pressable
              testID="mapa-nuevo-plano"
              onPress={onNuevoPlano}
              accessibilityRole="button"
              accessibilityLabel="Tomar foto de un plano nuevo"
              style={({ pressed }) => [estilos.chipPlano, pressed ? estilos.presionado : null]}
            >
              <Text style={estilos.chipPlanoTexto}>＋ Plano</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}

      {editando ? (
        <View style={estilos.filaTipo}>
          <Text style={estilos.etiquetaTipo}>Nuevas:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filaPlanos}>
            {TIPOS_DISPOSITIVO.map((t) => {
              const elegido = t === tipoNuevo;
              return (
                <Pressable
                  key={t}
                  testID={`tipo-nuevo-${t}`}
                  onPress={() => onTipoNuevo(t)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Tipo de las estaciones nuevas: ${LEYENDA_TIPO_DISPOSITIVO[t].texto}`}
                  accessibilityState={{ selected: elegido, checked: elegido }}
                  style={({ pressed }) => [estilos.chipPlano, elegido ? estilos.chipPlanoElegido : null, pressed ? estilos.presionado : null]}
                >
                  <Text style={[estilos.chipPlanoTexto, elegido ? estilos.chipPlanoTextoElegido : null]}>
                    {elegido ? '✓ ' : ''}
                    {LEYENDA_TIPO_DISPOSITIVO[t].texto}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
};

const estilos = StyleSheet.create({
  barra: {
    gap: TOKENS.esp.sm,
    padding: TOKENS.esp.sm,
    backgroundColor: TOKENS.panel,
    borderBottomWidth: 2,
    borderColor: TOKENS.ink,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm },
  avance: { flex: 1, ...fuente('700'), fontSize: 18, color: TOKENS.ink },
  boton: {
    minHeight: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  botonTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  segmentado: {
    flexDirection: 'row',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    overflow: 'hidden',
    backgroundColor: TOKENS.panelRaised,
    // Reparto fijo 3:2 entre modo y vista: con anchos automáticos, en Android la vista se llevaba toda la fila
    // y el selector de modo quedaba en 11 px (visto en el emulador).
    flex: 2,
  },
  segmentadoCrece: { flex: 3 },
  segmento: { flex: 1, minHeight: ALTO_TOQUE, paddingHorizontal: TOKENS.esp.md, alignItems: 'center', justifyContent: 'center' },
  segmentoElegido: { backgroundColor: TOKENS.ink },
  segmentoTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  segmentoTextoElegido: { color: TOKENS.sobreColor },
  filaPlanos: { gap: TOKENS.esp.sm, alignItems: 'center' },
  chipPlano: {
    minHeight: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  chipPlanoElegido: { backgroundColor: TOKENS.marca, borderColor: TOKENS.marcaBorde },
  chipPlanoTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  chipPlanoTextoElegido: { color: TOKENS.sobreColor },
  filaTipo: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm },
  etiquetaTipo: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  presionado: { opacity: 0.75 },
  inactivo: { opacity: 0.4 },
});
