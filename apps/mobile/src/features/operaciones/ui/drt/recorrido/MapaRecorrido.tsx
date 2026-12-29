import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { TOKENS } from "../../../../../shared/theme/tokens";
import { fuente } from "../../../../../shared/theme/tipografia";
import { Icono, estiloFilaIcono } from "../../../../../shared/ui";
import type { MarcadorMapa } from "../../../model/mapa-estaciones";
import type { PuntoNormalizado } from "../../../model/mapa-geometria";
import type {
  DatosPlanoMapa,
  PlanoMapa,
} from "../../../model/mapa-murino.service";
import {
  contornoDelPlano,
  estadoImagenPlano,
  marcoDelPlano,
} from "../../../model/mapa-marco";
import { MapaPlanoCanvas, type ModoMapa } from "../MapaPlanoCanvas";
import { textoPlanoPendiente } from "../MapaPlanoPanel";
import { textoEstadoImagen } from "../texto-imagen-plano";
import { ALTO_TOQUE, TEXTO_CAMPO } from "./PanelEstacion";
import { AvisoPlanoRechazado, TEXTO_PLANO_RECHAZADO } from "../AvisoPlanoRechazado";

export { TEXTO_PLANO_RECHAZADO };

export interface AvisoMapa {
  texto: string;
  /** Si lo hay, el aviso ofrece "Deshacer". */
  puedeDeshacer: boolean;
}

export interface MapaRecorridoProps {
  plano: PlanoMapa;
  datosPlano: DatosPlanoMapa | undefined;
  cargandoDatos: boolean;
  errorPlano: string | null;
  marcadores: readonly MarcadorMapa[];
  seleccionada: number | null;
  modo: ModoMapa;
  soloLectura: boolean;
  /** La ficha ocupa parte de la pantalla: el mapa queda bajo y muestra menos botones. */
  controlesReducidos?: boolean;
  enfocar: { numero: number; nonce: number } | null;
  /** Indicación para editar o ubicar una estación existente en el plano. */
  ayuda: string | null;
  aviso: AvisoMapa | null;
  /** Sin estaciones y en modo Inspeccionar: píldora superpuesta con el mensaje vacío. */
  vacio: boolean;
  /** La visita está abierta: la píldora ofrece pasar a Editar. */
  puedeEmpezar: boolean;
  onEmpezar: () => void;
  onTocarEstacion: (numero: number) => void;
  onTocarVacio: (posicion: PuntoNormalizado) => void;
  onMoverEstacion: (numero: number, posicion: PuntoNormalizado) => void;
  onPulsacionLarga: (numero: number) => void;
  onDeshacer: () => void;
  /** Plano rechazado por el servidor: lo renombra y vuelve a la cola. Sin él solo se muestra el motivo. */
  onReintentarPlano?: (planoId: string, nombre: string) => Promise<void>;
}

/** El plano del recorrido: avisos de estado del plano, el lienzo (ocupa todo el alto disponible) y el aviso con "Deshacer". */
export const MapaRecorrido: React.FC<MapaRecorridoProps> = ({
  plano,
  datosPlano,
  cargandoDatos,
  errorPlano,
  marcadores,
  seleccionada,
  modo,
  soloLectura,
  controlesReducidos,
  enfocar,
  ayuda,
  aviso,
  vacio,
  puedeEmpezar,
  onEmpezar,
  onTocarEstacion,
  onTocarVacio,
  onMoverEstacion,
  onPulsacionLarga,
  onDeshacer,
  onReintentarPlano,
}) => {
  const avisoImagen = datosPlano
    ? textoEstadoImagen(estadoImagenPlano(plano, datosPlano, cargandoDatos))
    : null;
  return (
    <View testID="mapa-panel" style={estilos.zona}>
      {errorPlano ? (
        <Text testID="mapa-error" style={estilos.error}>
          {errorPlano}
        </Text>
      ) : null}
      <AvisoPlanoRechazado plano={plano} onReintentar={onReintentarPlano} />
      {plano.pendiente ? (
        <Text testID="mapa-plano-pendiente" style={estilos.pendiente}>
          {textoPlanoPendiente(plano.local?.ultimoError)}
        </Text>
      ) : null}
      {datosPlano?.desactualizado ? (
        <Text style={estilos.nota}>
          Colores de la última visita guardada en el teléfono.
        </Text>
      ) : null}
      {avisoImagen ? (
        <Text testID="mapa-sin-imagen" style={estilos.pendiente}>
          {avisoImagen}
        </Text>
      ) : null}

      {ayuda ? (
        <View pointerEvents="none" style={estilos.ayuda}>
          <Text
            testID="mapa-ayuda-editar"
            style={estilos.ayudaTexto}
          >
            {ayuda}
          </Text>
        </View>
      ) : null}

      <View style={estilos.lienzo}>
        {/* Un plano distinto es un lienzo nuevo: no hereda el zoom ni el desplazamiento del anterior. */}
        <MapaPlanoCanvas
          key={plano.id}
          llenar
          controlesReducidos={controlesReducidos}
          modo={modo}
          imagenUri={datosPlano?.imagenUri ?? null}
          marco={marcoDelPlano(plano, datosPlano)}
          contorno={contornoDelPlano(plano)}
          marcadores={marcadores}
          seleccionada={seleccionada}
          soloLectura={soloLectura}
          enfocar={enfocar}
          onTocarEstacion={onTocarEstacion}
          onTocarVacio={onTocarVacio}
          onMoverEstacion={onMoverEstacion}
          onPulsacionLarga={onPulsacionLarga}
        />
        {vacio ? (
          <View pointerEvents="box-none" style={estilos.vacio}>
            <View testID="mapa-vacio" style={estilos.pildora}>
              <Text style={estilos.pildoraTexto}>
                {puedeEmpezar
                  ? "Aún no hay estaciones. Pase a «Editar plano» y toque el plano para crear la primera."
                  : "Aún no hay estaciones en esta visita."}
              </Text>
              {puedeEmpezar ? (
                <Pressable
                  testID="mapa-empezar-ubicar"
                  onPress={onEmpezar}
                  accessibilityRole="button"
                  accessibilityLabel="Empezar a ubicar estaciones: pasar al modo editar"
                  style={estilos.botonEmpezar}
                >
                  <View style={estiloFilaIcono}>
                    <Icono nombre="editar" color={TOKENS.ink} />
                    <Text style={estilos.botonDeshacerTexto}>Empezar a ubicar estaciones</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
        {aviso ? (
          <View testID="mapa-aviso-zona" style={estilos.avisoZona} pointerEvents="box-none">
          <View
            testID="mapa-aviso"
            style={estilos.aviso}
            pointerEvents="box-none"
            accessibilityLiveRegion="polite"
          >
            {/* La vista que lo envuelve deja pasar el toque: en Android el texto por sí solo se lo queda. */}
            <View style={estilos.avisoCaja} pointerEvents="none">
              <Text style={estilos.avisoTexto} numberOfLines={2}>
                {aviso.texto}
              </Text>
            </View>
            {aviso.puedeDeshacer ? (
              <Pressable
                testID="mapa-deshacer"
                onPress={onDeshacer}
                accessibilityRole="button"
                accessibilityLabel="Deshacer el último cambio del plano"
                style={estilos.botonDeshacer}
              >
                <Text style={estilos.botonDeshacerTexto}>Deshacer</Text>
              </Pressable>
            ) : null}
          </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const estilos = StyleSheet.create({
  zona: { flex: 1, padding: TOKENS.esp.xs },
  lienzo: { flex: 1, overflow: "hidden" },
  error: { ...fuente("700"), fontSize: TEXTO_CAMPO, color: TOKENS.rojo },
  pendiente: {
    ...fuente("700"),
    fontSize: TEXTO_CAMPO,
    color: TOKENS.amarillo,
  },
  nota: { ...fuente("400"), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft },
  // Franja delgada encima del lienzo (no flota ni tapa el plano).
  ayuda: {
    marginBottom: TOKENS.esp.xs,
    paddingVertical: 6,
    paddingHorizontal: TOKENS.esp.md,
    backgroundColor: TOKENS.amarilloInk,
    borderWidth: 1,
    borderColor: TOKENS.amarillo,
    borderRadius: TOKENS.radius,
  },
  vacio: {
    position: "absolute",
    top: TOKENS.esp.sm,
    left: TOKENS.esp.sm,
    right: TOKENS.esp.sm,
    alignItems: "center",
  },
  pildora: {
    alignItems: "center",
    gap: TOKENS.esp.sm,
    padding: TOKENS.esp.md,
    backgroundColor: "rgba(15, 17, 16, 0.88)",
    borderRadius: 24,
  },
  pildoraTexto: {
    ...fuente("700"),
    fontSize: TEXTO_CAMPO,
    color: "#ffffff",
    textAlign: "center",
  },
  botonEmpezar: {
    minHeight: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.lg,
    justifyContent: "center",
    backgroundColor: "#ffd400",
    borderRadius: TOKENS.radius,
  },
  ayudaTexto: { ...fuente("700"), fontSize: TOKENS.fs.etiqueta, color: TOKENS.ink, textAlign: "center" },
  // Encima de la fila horizontal de controles de zoom (38 dp + margen) para no taparlos.
  avisoZona: {
    position: "absolute",
    left: TOKENS.esp.sm,
    right: TOKENS.esp.sm,
    bottom: 48,
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  // El texto envuelve hasta 2 líneas (flexShrink) y el botón Deshacer (>= 48 dp) siempre queda dentro de la píldora.
  aviso: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: TOKENS.esp.sm,
    paddingVertical: 4,
    paddingLeft: TOKENS.esp.md,
    paddingRight: 4,
    backgroundColor: TOKENS.ink,
    borderRadius: 28,
  },
  avisoCaja: { flexShrink: 1, minWidth: 0 },
  avisoTexto: {
    flexShrink: 1,
    minWidth: 0,
    ...fuente("700"),
    fontSize: TEXTO_CAMPO,
    color: "#ffffff",
  },
  botonDeshacer: {
    flexShrink: 0,
    minHeight: ALTO_TOQUE,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: "center",
    backgroundColor: "#ffd400",
    borderRadius: TOKENS.radius,
  },
  botonDeshacerTexto: {
    ...fuente("700"),
    fontSize: TEXTO_CAMPO,
    color: TOKENS.ink,
  },
});
