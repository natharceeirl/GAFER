import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TipoDispositivoElegible } from '@gafer/contracts';
import { LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono, type NombreIcono } from '../../../../../shared/ui';
import type { PlanoMapa } from '../../../model/mapa-murino.service';
import { ALTO_TOQUE, TEXTO_CAMPO } from './PanelEstacion';

export type ModoRecorrido = 'inspeccionar' | 'editar';
export type VistaRecorrido = 'plano' | 'lista';

interface OpcionSegmento<T extends string> {
  valor: T;
  etiqueta: string;
  /** Ícono decorativo antes de la etiqueta. */
  icono?: NombreIcono;
  testID: string;
  accesibilidad: string;
  deshabilitada?: boolean;
}

/** Chip de plano o de tipo: la opción elegida lleva una marca de verificación además del relleno. */
function EtiquetaChip({ elegido, texto }: { elegido: boolean; texto: string }) {
  return (
    <View style={estiloFilaIcono}>
      {elegido ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.sobreColor} /> : null}
      <Text style={[estilos.chipPlanoTexto, elegido ? estilos.chipPlanoTextoElegido : null]}>{texto}</Text>
    </View>
  );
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
            <View style={estiloFilaIcono}>
              {o.icono ? <Icono nombre={o.icono} tamano="sm" color={elegido ? TOKENS.sobreColor : TOKENS.ink} /> : null}
              <Text
                style={[estilos.segmentoTexto, elegido ? estilos.segmentoTextoElegido : null]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {o.etiqueta}
              </Text>
            </View>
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
  /** Celular con estación elegida en Inspeccionar: una sola fila (avance · plano · editar · leyenda). */
  colapsada?: boolean;
  /** "12/30 revisadas" sin el avance por plano (cabe en la fila colapsada). */
  textoAvanceCorto?: string;
  /** Si existe, tocar el avance abre o cierra la barra completa (solo cuando la barra puede colapsar). */
  onAlternarColapso?: () => void;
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
  colapsada = false,
  textoAvanceCorto,
  onAlternarColapso,
  onPlano,
  onModo,
  onVista,
  onTipoNuevo,
  onLeyenda,
  onNuevoPlano,
}) => {
  const botonNuevoPlano =
    puedeCrearPlano && !bloqueada ? (
      <Pressable
        testID="mapa-nuevo-plano"
        onPress={onNuevoPlano}
        accessibilityRole="button"
        accessibilityLabel="Tomar foto de un plano nuevo"
        style={({ pressed }) => [estilos.chipPlano, pressed ? estilos.presionado : null]}
      >
        <View style={estiloFilaIcono}>
          <Icono nombre="mas" tamano="sm" />
          <Text style={estilos.chipPlanoTexto}>Plano</Text>
        </View>
      </Pressable>
    ) : null;
  const editando = modo === 'editar' && vista === 'plano' && !bloqueada;
  const [selectorPlanos, setSelectorPlanos] = useState(false);

  if (colapsada) {
    const activo = planos.find((p) => p.id === planoId);
    const nombreActivo = activo ? (activo.pendiente ? `${activo.nombre} (pendiente)` : activo.nombre) : '';
    const varios = planos.length > 1;
    return (
      <View testID="barra-recorrido" style={estilos.barra}>
        <View testID="barra-recorrido-colapsada" style={[estilos.fila, estilos.filaColapsada]}>
          <Pressable
            testID="recorrido-avance-toque"
            onPress={onAlternarColapso}
            accessibilityRole="button"
            accessibilityLabel={`Avance del recorrido: ${textoAvanceCorto ?? textoAvance}. Tocar para ver modo, vista y planos`}
            style={({ pressed }) => [estilos.avanceToque, pressed ? estilos.presionado : null]}
          >
            <Text testID="recorrido-avance" style={estilos.avance} numberOfLines={1}>
              {textoAvanceCorto ?? textoAvance}
            </Text>
          </Pressable>
          {nombreActivo ? (
            <Pressable
              testID="recorrido-plano-activo"
              disabled={!varios}
              onPress={() => setSelectorPlanos((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={varios ? `Plano activo ${nombreActivo}. Tocar para cambiar de plano` : `Plano ${nombreActivo}`}
              accessibilityState={{ expanded: varios ? selectorPlanos : undefined }}
              style={({ pressed }) => [estilos.chipPlano, estilos.chipPlanoActivo, pressed ? estilos.presionado : null]}
            >
              <View style={estiloFilaIcono}>
                <Text style={[estilos.chipPlanoTexto, estilos.textoFlexible]} numberOfLines={1}>
                  {nombreActivo}
                </Text>
                {varios ? <Icono nombre="desplegar" tamano="sm" /> : null}
              </View>
            </Pressable>
          ) : (
            <View style={estilos.relleno} />
          )}
          <Pressable
            testID="boton-editar-rapido"
            disabled={bloqueada || vista !== 'plano'}
            onPress={() => onModo('editar')}
            accessibilityRole="button"
            accessibilityLabel="Cambiar a modo editar plano"
            style={({ pressed }) => [estilos.botonIcono, bloqueada ? estilos.inactivo : null, pressed ? estilos.presionado : null]}
          >
            <Icono nombre="editar" tamano="lg" />
          </Pressable>
          <Pressable
            testID="boton-leyenda"
            onPress={onLeyenda}
            accessibilityRole="button"
            accessibilityLabel="Abrir la leyenda del mapa"
            style={({ pressed }) => [estilos.botonIcono, pressed ? estilos.presionado : null]}
          >
            <Icono nombre="info" tamano="lg" />
          </Pressable>
        </View>
        {varios && selectorPlanos ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filaPlanos} accessibilityLabel="Plano del local">
            {planos.map((p) => {
              const elegido = p.id === planoId;
              return (
                <Pressable
                  key={p.id}
                  testID={`mapa-plano-${p.id}`}
                  onPress={() => {
                    setSelectorPlanos(false);
                    onPlano(p.id);
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={`Plano ${p.nombre}${p.pendiente ? ', pendiente de subir' : ''}`}
                  accessibilityState={{ selected: elegido, checked: elegido }}
                  style={({ pressed }) => [estilos.chipPlano, elegido ? estilos.chipPlanoElegido : null, pressed ? estilos.presionado : null]}
                >
                  <EtiquetaChip elegido={elegido} texto={p.pendiente ? `${p.nombre} (pendiente)` : p.nombre} />
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    );
  }

  const avanceTexto = (
    <Text testID="recorrido-avance" style={estilos.avance} numberOfLines={1} accessibilityLabel={`Avance del recorrido: ${textoAvance}`}>
      {textoAvance}
    </Text>
  );
  return (
    <View testID="barra-recorrido" style={estilos.barra}>
      <View style={estilos.fila}>
        <View style={estilos.relleno}>
          {onAlternarColapso ? (
            <Pressable
              testID="recorrido-avance-toque"
              onPress={onAlternarColapso}
              accessibilityRole="button"
              accessibilityLabel={`Avance del recorrido: ${textoAvance}. Tocar para compactar la barra`}
              style={({ pressed }) => [estilos.avanceToqueLibre, pressed ? estilos.presionado : null]}
            >
              {avanceTexto}
            </Pressable>
          ) : (
            avanceTexto
          )}
        </View>
        {/* Con un solo plano no hay fila de planos: "+ Plano" vive aquí. */}
        {planos.length === 1 ? botonNuevoPlano : null}
        <Pressable
          testID="boton-leyenda"
          onPress={onLeyenda}
          accessibilityRole="button"
          accessibilityLabel="Abrir la leyenda del mapa"
          style={({ pressed }) => [estilos.botonIcono, pressed ? estilos.presionado : null]}
        >
          <Icono nombre="info" tamano="lg" />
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
              etiqueta: compacta ? 'Editar' : 'Editar plano',
              icono: 'editar',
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

      {planos.length > 1 ? (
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
                <EtiquetaChip elegido={elegido} texto={p.pendiente ? `${p.nombre} (pendiente)` : p.nombre} />
              </Pressable>
            );
          })}
          {botonNuevoPlano}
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
                  <EtiquetaChip elegido={elegido} texto={LEYENDA_TIPO_DISPOSITIVO[t].texto} />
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
    gap: TOKENS.esp.xs,
    padding: TOKENS.esp.xs,
    backgroundColor: TOKENS.panel,
    borderBottomWidth: 2,
    borderColor: TOKENS.ink,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm },
  filaColapsada: { height: 56 },
  avance: { ...fuente('700'), fontSize: 18, color: TOKENS.ink },
  avanceToque: { flexShrink: 0, minHeight: ALTO_TOQUE, justifyContent: 'center', maxWidth: '38%' },
  relleno: { flex: 1 },
  avanceToqueLibre: { minHeight: ALTO_TOQUE, justifyContent: 'center', alignSelf: 'flex-start' },
  chipPlanoActivo: { flex: 1, minHeight: ALTO_TOQUE },
  botonIcono: {
    width: ALTO_TOQUE,
    height: ALTO_TOQUE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  textoFlexible: { flexShrink: 1 },
  segmentado: {
    flexDirection: 'row',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    overflow: 'hidden',
    backgroundColor: TOKENS.panelRaised,
    // Reparto fijo 5:3 entre modo y vista: con anchos automáticos, en Android la vista se llevaba toda la fila
    // y el selector de modo quedaba en 11 px (visto en el emulador).
    flex: 3,
  },
  segmentadoCrece: { flex: 5 },
  segmento: { flex: 1, minHeight: ALTO_TOQUE, paddingHorizontal: TOKENS.esp.xs, alignItems: 'center', justifyContent: 'center' },
  segmentoElegido: { backgroundColor: TOKENS.ink },
  segmentoTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  segmentoTextoElegido: { color: TOKENS.sobreColor },
  filaPlanos: { gap: TOKENS.esp.sm, alignItems: 'center' },
  chipPlano: {
    minHeight: 40,
    paddingHorizontal: TOKENS.esp.md,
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
