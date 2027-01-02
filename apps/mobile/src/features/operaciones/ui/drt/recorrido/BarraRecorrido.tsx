import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TipoDispositivoElegible } from '@gafer/contracts';
import { LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono, type NombreIcono } from '../../../../../shared/ui';
import type { PlanoMapa } from '../../../model/mapa-murino.service';
import { ALTO_TOQUE, TEXTO_CAMPO } from './PanelEstacion';

export type ModoRecorrido = 'inspeccionar' | 'editar';
export type VistaRecorrido = 'plano' | 'lista';

export interface AvancePlano {
  revisadas: number;
  total: number;
}

export interface BarraRecorridoProps {
  planos: readonly PlanoMapa[];
  planoId: string | undefined;
  /** Avance de la visita completa: "12/30". */
  avanceTotal: AvancePlano;
  /** Avance de cada plano (por id); un plano sin estaciones no aparece. */
  avancePlanos: Readonly<Record<string, AvancePlano | undefined>>;
  modo: ModoRecorrido;
  vista: VistaRecorrido;
  /** Hay un plano con el que se puede ver el mapa. */
  hayPlano: boolean;
  bloqueada: boolean;
  /** Pantalla estrecha: texto abreviado y botones solo con ícono. */
  compacta: boolean;
  /** Celular girado: en Editar, el tipo de las estaciones nuevas va en la misma fila para no quitarle alto al plano. */
  baja?: boolean;
  tipoNuevo: TipoDispositivoElegible;
  mostrarTipoNuevo: boolean;
  /** Acciones que se pueden deshacer en esta sesión de Editar (0: el botón no aparece). */
  pendientesDeshacer?: number;
  /** Revierte la acción más reciente de la sesión de Editar. */
  onDeshacer?: () => void;
  /** Acciones deshechas que se pueden volver a hacer (0: el botón no aparece). */
  pendientesRehacer?: number;
  /** Vuelve a aplicar la última acción deshecha. */
  onRehacer?: () => void;
  /** Se puede crear un plano nuevo (hay conexión con el mapa del proyecto). */
  puedeCrearPlano: boolean;
  onPlano: (id: string) => void;
  onModo: (m: ModoRecorrido) => void;
  onVista: (v: VistaRecorrido) => void;
  onTipoNuevo: (t: TipoDispositivoElegible) => void;
  onLeyenda: () => void;
  onNuevoPlano: () => void;
}

const textoAvance = (a: AvancePlano | undefined) => (a ? `${a.revisadas}/${a.total}` : '');
const nombreDe = (p: PlanoMapa) => (p.pendiente ? `${p.nombre} (pendiente)` : p.nombre);

/** Botón cuadrado de 48 dp con un ícono (y, en tablet, su texto). */
function BotonIcono({
  testID,
  icono,
  etiqueta,
  texto,
  onPress,
  deshabilitado,
  destacado,
}: {
  testID: string;
  icono: NombreIcono;
  etiqueta: string;
  /** Solo en tablet: texto junto al ícono. */
  texto?: string;
  onPress: () => void;
  deshabilitado?: boolean;
  destacado?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      disabled={deshabilitado}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: deshabilitado }}
      style={({ pressed }) => [
        estilos.botonIcono,
        texto ? estilos.botonConTexto : null,
        destacado ? estilos.botonEditar : null,
        deshabilitado ? estilos.inactivo : null,
        pressed ? estilos.presionado : null,
      ]}
    >
      <View style={estiloFilaIcono}>
        <Icono nombre={icono} tamano="lg" />
        {texto ? <Text style={estilos.chipPlanoTexto}>{texto}</Text> : null}
      </View>
    </Pressable>
  );
}

/**
 * Barra superior del recorrido, una sola fila de 48 dp: [Planta ▾ 2/3] 12/30 revisadas [vista] [editar] [leyenda].
 * En Editar la fila cambia de color: "Editando plano · nombre [Listo]" y debajo el tipo de las estaciones nuevas.
 */
export const BarraRecorrido: React.FC<BarraRecorridoProps> = ({
  planos,
  planoId,
  avanceTotal,
  avancePlanos,
  modo,
  vista,
  hayPlano,
  bloqueada,
  compacta,
  baja = false,
  tipoNuevo,
  mostrarTipoNuevo,
  pendientesDeshacer = 0,
  onDeshacer,
  pendientesRehacer = 0,
  onRehacer,
  puedeCrearPlano,
  onPlano,
  onModo,
  onVista,
  onTipoNuevo,
  onLeyenda,
  onNuevoPlano,
}) => {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const activo = planos.find((p) => p.id === planoId);
  const puedeAgregar = puedeCrearPlano && !bloqueada;
  const totalTexto = textoAvance(avanceTotal);
  const avanceLargo = `${totalTexto} revisadas`;

  if (modo === 'editar') {
    const tiposNuevos = (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={baja ? estilos.tiposEnFila : undefined} contentContainerStyle={estilos.filaPlanos} accessibilityLabel="Tipo de estación nueva">
        {TIPOS_DISPOSITIVO.map((t) => {
          const elegido = t === tipoNuevo;
          const leyenda = LEYENDA_TIPO_DISPOSITIVO[t];
          return (
            <Pressable
              key={t}
              testID={`tipo-nuevo-${t}`}
              onPress={() => onTipoNuevo(t)}
              accessibilityRole="radio"
              accessibilityLabel={`Tipo de estación nueva: ${leyenda.texto}`}
              accessibilityState={{ selected: elegido, checked: elegido }}
              style={({ pressed }) => [estilos.chipTipo, elegido ? estilos.chipTipoElegido : null, pressed ? estilos.presionado : null]}
            >
              <View style={estiloFilaIcono}>
                <Icono nombre="triangulo" tamano="sm" color={leyenda.color} />
                <Text style={estilos.chipPlanoTexto}>{leyenda.texto}</Text>
                {elegido ? <Icono nombre="confirmar" tamano="sm" /> : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    );
    return (
      <View testID="barra-recorrido" style={estilos.barra}>
        <View testID="barra-editando" style={[estilos.fila, estilos.filaEditando]}>
          <Text style={[estilos.textoEditando, baja && mostrarTipoNuevo ? estilos.nombreEnFila : estilos.nombreEditando]} numberOfLines={1} ellipsizeMode="tail">
            {activo ? `Editando plano · ${activo.nombre}` : 'Editando plano'}
          </Text>
          {baja && mostrarTipoNuevo ? tiposNuevos : null}
          {pendientesDeshacer > 0 && onDeshacer ? (
            <Pressable
              testID="editar-deshacer"
              onPress={onDeshacer}
              accessibilityRole="button"
              accessibilityLabel={`Deshacer el último cambio del plano, ${pendientesDeshacer} en total`}
              style={({ pressed }) => [estilos.botonDeshacerFranja, pressed ? estilos.presionado : null]}
            >
              <Icono nombre="deshacer" tamano="md" />
              <Text style={estilos.contadorFranja} numberOfLines={1}>{pendientesDeshacer}</Text>
            </Pressable>
          ) : null}
          {pendientesRehacer > 0 && onRehacer ? (
            <Pressable
              testID="editar-rehacer"
              onPress={onRehacer}
              accessibilityRole="button"
              accessibilityLabel={`Rehacer el último cambio deshecho, ${pendientesRehacer} en total`}
              style={({ pressed }) => [estilos.botonDeshacerFranja, pressed ? estilos.presionado : null]}
            >
              <Icono nombre="rehacer" tamano="md" />
              <Text style={estilos.contadorFranja} numberOfLines={1}>{pendientesRehacer}</Text>
            </Pressable>
          ) : null}
          <Pressable
            testID="modo-listo"
            onPress={() => onModo('inspeccionar')}
            accessibilityRole="button"
            accessibilityLabel="Listo: volver a inspeccionar"
            style={({ pressed }) => [estilos.botonListo, pressed ? estilos.presionado : null]}
          >
            <View style={estiloFilaIcono}>
              <Text style={estilos.textoListo}>Listo</Text>
              <Icono nombre="confirmar" tamano="md" color={TOKENS.sobreColor} />
            </View>
          </Pressable>
        </View>
        {mostrarTipoNuevo && !baja ? (
          <View>
            <Text testID="titulo-nueva-estacion" style={estilos.tituloNueva} accessibilityRole="header">
              Tocar el plano crea:
            </Text>
            <Text style={estilos.pistaNueva}>Elija el tipo y toque un espacio libre del plano.</Text>
            {tiposNuevos}
          </View>
        ) : null}
      </View>
    );
  }

  const planoTexto = activo ? nombreDe(activo) : 'Agregar plano';
  // El avance del plano solo se muestra si aporta algo: igual al total (un solo plano, o todas las estaciones en este)
  // repetiría el número que ya está al lado.
  const avanceActivo = activo ? avancePlanos[activo.id] : undefined;
  const repiteTotal = avanceActivo !== undefined && avanceActivo.revisadas === avanceTotal.revisadas && avanceActivo.total === avanceTotal.total;
  const planoAvance = repiteTotal ? '' : textoAvance(avanceActivo);
  // Sin planos, el botón solo sirve para agregar uno; sin permiso para agregar y sin planos no hay botón.
  const hayBotonPlano = planos.length > 0 || puedeAgregar;
  return (
    <View testID="barra-recorrido" style={estilos.barra}>
      <View style={estilos.fila}>
        {hayBotonPlano ? (
          <Pressable
            testID="recorrido-plano-activo"
            onPress={() => (planos.length > 0 ? setMenuAbierto(true) : onNuevoPlano())}
            accessibilityRole="button"
            accessibilityLabel={activo ? `Plano ${planoTexto}${planoAvance ? `, ${planoAvance} revisadas` : ''}. Tocar para cambiar de plano o agregar uno` : 'Agregar plano'}
            accessibilityState={{ expanded: planos.length > 0 ? menuAbierto : undefined }}
            style={({ pressed }) => [estilos.botonPlano, pressed ? estilos.presionado : null]}
          >
            <View style={estiloFilaIcono}>
              <Text style={[estilos.chipPlanoTexto, estilos.textoFlexible]} numberOfLines={1}>
                {planoTexto}
              </Text>
              {planoAvance ? <Text style={estilos.avancePlano}>{planoAvance}</Text> : null}
              <Icono nombre={planos.length > 0 ? 'desplegar' : 'mas'} tamano="sm" />
            </View>
          </Pressable>
        ) : null}
        <Text
          testID="recorrido-avance"
          style={[estilos.avance, hayBotonPlano ? null : estilos.relleno]}
          numberOfLines={1}
          accessibilityLabel={`Avance del recorrido: ${avanceLargo}`}
        >
          {compacta ? totalTexto : avanceLargo}
        </Text>
        <View style={estilos.relleno} />
        {hayPlano ? (
          <BotonIcono
            testID="boton-vista"
            icono={vista === 'plano' ? 'lista' : 'mapa'}
            etiqueta={vista === 'plano' ? 'Ver como lista' : 'Ver plano'}
            texto={compacta ? undefined : vista === 'plano' ? 'Lista' : 'Plano'}
            onPress={() => onVista(vista === 'plano' ? 'lista' : 'plano')}
          />
        ) : null}
        <BotonIcono
          testID="boton-editar"
          icono="editar"
          etiqueta="Editar plano"
          texto={compacta ? undefined : 'Editar plano'}
          destacado
          deshabilitado={bloqueada || vista !== 'plano'}
          onPress={() => onModo('editar')}
        />
        <BotonIcono testID="boton-leyenda" icono="info" etiqueta="Abrir la leyenda del mapa" onPress={onLeyenda} />
      </View>

      {menuAbierto ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setMenuAbierto(false)}>
          <Pressable testID="menu-planos-fondo" style={estilos.fondoMenu} onPress={() => setMenuAbierto(false)} accessibilityLabel="Cerrar la lista de planos">
            <View style={estilos.menu} accessibilityViewIsModal>
              <Text style={estilos.tituloMenu} accessibilityRole="header">
                Planos del local
              </Text>
              <ScrollView style={estilos.menuLista}>
                {planos.map((p) => {
                  const elegido = p.id === planoId;
                  const av = textoAvance(avancePlanos[p.id]);
                  return (
                    <Pressable
                      key={p.id}
                      testID={`mapa-plano-${p.id}`}
                      onPress={() => {
                        setMenuAbierto(false);
                        onPlano(p.id);
                      }}
                      accessibilityRole="radio"
                      accessibilityLabel={`Plano ${p.nombre}${av ? `, ${av} revisadas` : ''}${p.pendiente ? ', pendiente de subir' : ''}`}
                      accessibilityState={{ selected: elegido, checked: elegido }}
                      style={({ pressed }) => [estilos.itemMenu, elegido ? estilos.itemMenuElegido : null, pressed ? estilos.presionado : null]}
                    >
                      <View style={estilos.checkMenu}>{elegido ? <Icono nombre="confirmar" tamano="md" /> : null}</View>
                      <Text style={[estilos.chipPlanoTexto, estilos.textoFlexible]}>{nombreDe(p)}</Text>
                      {av ? <Text style={estilos.avancePlano}>{av}</Text> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
              {puedeAgregar ? (
                <Pressable
                  testID="mapa-nuevo-plano"
                  onPress={() => {
                    setMenuAbierto(false);
                    onNuevoPlano();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Agregar plano: tomar foto de un plano nuevo"
                  style={({ pressed }) => [estilos.itemMenu, estilos.itemAgregar, pressed ? estilos.presionado : null]}
                >
                  <Icono nombre="mas" tamano="md" />
                  <Text style={estilos.chipPlanoTexto}>Agregar plano</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Modal>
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
  fila: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm, height: ALTO_TOQUE },
  filaEditando: { backgroundColor: TOKENS.amarilloRelleno, borderRadius: TOKENS.radius, paddingLeft: TOKENS.esp.md, overflow: 'hidden', gap: TOKENS.esp.xs },
  textoEditando: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  tituloNueva: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink, paddingHorizontal: TOKENS.esp.sm },
  pistaNueva: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft, paddingHorizontal: TOKENS.esp.sm },
  // El nombre del plano cede el sitio a los botones (elipsis); los botones nunca se encogen ni salen de la franja.
  nombreEditando: { flex: 1, flexShrink: 1, minWidth: 0 },
  nombreEnFila: { flexShrink: 0, maxWidth: '30%' },
  tiposEnFila: { flex: 1 },
  botonDeshacerFranja: {
    flexShrink: 0,
    height: ALTO_TOQUE,
    minWidth: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  contadorFranja: { ...fuente('700'), fontSize: 12, color: TOKENS.ink },
  botonListo: {
    flexShrink: 0,
    height: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.ink,
  },
  textoListo: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.sobreColor },
  avance: { ...fuente('600'), fontSize: TEXTO_CAMPO, color: TOKENS.ink, flexShrink: 0 },
  relleno: { flex: 1 },
  botonPlano: {
    flexShrink: 1,
    minWidth: 96,
    maxWidth: '55%',
    height: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  avancePlano: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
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
  botonConTexto: { width: undefined, paddingHorizontal: TOKENS.esp.md },
  botonEditar: { borderColor: TOKENS.amarillo, backgroundColor: TOKENS.amarilloInk },
  textoFlexible: { flexShrink: 1 },
  filaPlanos: { gap: TOKENS.esp.sm, alignItems: 'center' },
  chipTipo: {
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  chipTipoElegido: { borderWidth: 2.5, borderColor: TOKENS.ink },
  chipPlanoTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  fondoMenu: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.45)', justifyContent: 'flex-start', paddingTop: 96, paddingHorizontal: TOKENS.esp.md },
  menu: {
    maxHeight: '70%',
    backgroundColor: TOKENS.panel,
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.xs,
  },
  menuLista: { flexGrow: 0 },
  tituloMenu: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink, padding: TOKENS.esp.sm },
  itemMenu: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm, minHeight: ALTO_TOQUE, paddingHorizontal: TOKENS.esp.sm, borderRadius: TOKENS.radius },
  itemMenuElegido: { backgroundColor: TOKENS.panelRaised },
  itemAgregar: { borderTopWidth: 1.5, borderColor: TOKENS.ruleStrong, marginTop: TOKENS.esp.xs, borderRadius: 0 },
  checkMenu: { width: 24, alignItems: 'center' },
  presionado: { opacity: 0.75 },
  inactivo: { opacity: 0.4 },
});
