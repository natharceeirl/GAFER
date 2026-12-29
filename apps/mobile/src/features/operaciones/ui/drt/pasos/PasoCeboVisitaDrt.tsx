import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Chip, Icono, estiloFilaIcono } from '../../../../../shared/ui';
import type { LoteConUso } from '../../../model/lotes-inventario';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import type { CeboVisita } from '../../../model/drt-visita';
import { CampoDecimal } from '../CampoDecimal';
import { SelectorLote } from '../../SelectorLote';
import { pasosDrtStyles as styles, useOpcionesCebo } from './constantes';

const GRAMOS_RAPIDOS = [5, 10, 20, 40] as const;

export interface PasoCeboVisitaDrtProps {
  cebo: CeboVisita;
  /** Principios activos de los insumos raticidas autorizados del servicio. */
  componentesAutorizados?: readonly string[];
  lotesDisponibles?: readonly LoteConUso[];
  bloqueada: boolean;
  errorDe: (campo: string) => string | null;
  onCambiar: (cambios: Partial<CeboVisita>) => void;
  /** Cuándo recibió el teléfono esos lotes (ISO). */
  lotesActualizadosEn?: string;
  /** Fecha del servicio (AAAA-MM-DD): contra ella se avisa si un lote está vencido. */
  fechaServicio?: string;
}

/**
 * Control químico de la visita: el cebo se registra una vez (con un segundo lote opcional) y es el valor por
 * defecto de todas las estaciones de cebo.
 */
export const PasoCeboVisitaDrt: React.FC<PasoCeboVisitaDrtProps> = ({
  cebo,
  componentesAutorizados,
  lotesDisponibles,
  lotesActualizadosEn,
  bloqueada,
  errorDe,
  onCambiar,
  fechaServicio,
}) => {
  const hoy = fechaServicio ?? new Date().toISOString().slice(0, 10);
  const estiloInput = [styles.inputTexto, local.texto16, bloqueada && styles.inputBloqueado];
  const opcionesCebo = useOpcionesCebo();
  return (
    <View style={styles.pasoCuerpo}>
      {cebo.tipoCebo !== 'NINGUNO' ? (
        <Text style={styles.instruccionTexto}>
          Registre el cebo una sola vez. Cada estación de cebo lo usa por defecto; solo se cambia en la estación que
          tenga otro.
        </Text>
      ) : null}

      <Text style={[styles.campoEtiqueta, local.texto16]}>Formulación del cebo (obligatorio)</Text>
      <View style={[styles.chipsContenedor, errorDe('tipoCebo') ? styles.grupoConError : null]}>
        {opcionesCebo.map(({ valor: tc, etiqueta }) => {
          const seleccionado = cebo.tipoCebo === tc;
          return (
            <Chip
              key={`cebo-${tc}`}
              testID={`chip-cebo-${tc}`}
              etiqueta={etiqueta}
              seleccionado={seleccionado}
              deshabilitado={bloqueada}
              onPress={() => {
                const gramos = cebo.cantidadGramos;
                if (tc === 'BLOQUE_5G' && (gramos === undefined || gramos === 10)) {
                  onCambiar({ tipoCebo: tc, cantidadGramos: 5 });
                } else if (tc === 'BLOQUE_10G' && (gramos === undefined || gramos === 5)) {
                  onCambiar({ tipoCebo: tc, cantidadGramos: 10 });
                } else {
                  onCambiar({ tipoCebo: tc });
                }
              }}
            />
          );
        })}
      </View>
      {errorDe('tipoCebo') ? <Text style={styles.textoErrorCampo}>{errorDe('tipoCebo')}</Text> : null}

      {cebo.tipoCebo === 'NINGUNO' ? (
        <Text testID="nota-cebo-ninguno" style={styles.instruccionTexto}>
          Solo se usarán trampas mecánicas, de goma o captura en esta visita.
        </Text>
      ) : (
        <View style={styles.pasoCuerpo}>
          {cebo.tipoCebo === 'OTRO' ? (
            <View>
              <Text style={[styles.campoEtiqueta, local.texto16]}>¿Qué cebo es?</Text>
              <TextInput
                testID="input-cebo-visita-otro"
                style={estiloInput}
                editable={!bloqueada}
                value={cebo.tipoCeboOtro ?? ''}
                placeholder="Ej. Gel raticida"
                placeholderTextColor={TOKENS.placeholder}
                onChangeText={(t) => onCambiar({ tipoCeboOtro: t })}
              />
            </View>
          ) : null}

          <Text style={[styles.campoEtiqueta, local.texto16]}>Componente activo</Text>
          {componentesAutorizados && componentesAutorizados.length > 0 ? (
            <View testID="cebo-componentes-autorizados" style={styles.chipsContenedor}>
              {componentesAutorizados.map((comp) => {
                const seleccionado =
                  cebo.componenteActivo?.trim().toLowerCase() === comp.trim().toLowerCase();
                return (
                  <Chip
                    key={`comp-${comp}`}
                    testID={`cebo-componente-chip-${comp}`}
                    etiqueta={comp}
                    seleccionado={seleccionado}
                    deshabilitado={bloqueada}
                    onPress={() => onCambiar({ componenteActivo: comp })}
                  />
                );
              })}
            </View>
          ) : null}
          <TextInput
            testID="input-cebo-visita-componente"
            style={estiloInput}
            editable={!bloqueada}
            value={cebo.componenteActivo ?? ''}
            placeholder="Ej. Brodifacoum"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={(t) => onCambiar({ componenteActivo: t })}
          />

          <Text style={[styles.campoEtiqueta, local.texto16]}>Gramos por estación</Text>
          <View style={styles.chipsContenedor}>
            {GRAMOS_RAPIDOS.map((g) => {
              const seleccionado = cebo.cantidadGramos === g;
              return (
                <Chip
                  key={g}
                  testID={`cebo-gramos-chip-${g}`}
                  etiqueta={`${g} g`}
                  seleccionado={seleccionado}
                  deshabilitado={bloqueada}
                  onPress={() => onCambiar({ cantidadGramos: g })}
                />
              );
            })}
          </View>
          <CampoDecimal
            testID="input-cebo-visita-gramos"
            style={estiloInput}
            editable={!bloqueada}
            valor={cebo.cantidadGramos}
            placeholder="Ej. 20"
            placeholderTextColor={TOKENS.placeholder}
            onCambio={(g) => onCambiar({ cantidadGramos: g })}
          />

          <SelectorLote
            titulo="Lote del cebo (*)"
            lote={cebo.lote}
            vencimiento={cebo.vencimiento}
            inventario={lotesDisponibles}
            actualizadoEn={lotesActualizadosEn}
            hoy={hoy}
            bloqueada={bloqueada}
            onCambiar={onCambiar}
            testIDs={{
              grupo: 'cebo-lotes-disponibles',
              opcion: 'cebo-lote-chip',
              entrada: 'input-cebo-visita-lote',
              vencimiento: 'selector-cebo-visita-vencimiento',
              aviso: 'aviso-cebo-lote',
            }}
          />

          {cebo.segundoLote ? (
            <View style={local.bloqueSegundoLote}>
              <SelectorLote
                titulo="Segundo lote (*)"
                lote={cebo.lote2}
                vencimiento={cebo.vencimiento2}
                inventario={lotesDisponibles}
                hoy={hoy}
                bloqueada={bloqueada}
                onCambiar={({ lote, vencimiento }) => onCambiar({ lote2: lote, vencimiento2: vencimiento })}
                testIDs={{
                  grupo: 'cebo-lotes2-disponibles',
                  opcion: 'cebo-lote2-chip',
                  entrada: 'input-cebo-visita-lote2',
                  vencimiento: 'selector-cebo-visita-vencimiento2',
                  aviso: 'aviso-cebo-lote2',
                }}
              />
              <TouchableOpacity
                testID="boton-quitar-segundo-lote"
                disabled={bloqueada}
                accessibilityRole="button"
                style={[local.botonSecundario, bloqueada && styles.controlBloqueado]}
                onPress={() => onCambiar({ segundoLote: false, lote2: '', vencimiento2: undefined })}
              >
                <Text style={local.textoBotonSecundario}>Quitar el segundo lote</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              testID="boton-agregar-segundo-lote"
              disabled={bloqueada}
              accessibilityRole="button"
              style={[local.botonSecundario, bloqueada && styles.controlBloqueado]}
              onPress={() => onCambiar({ segundoLote: true })}
            >
              <View style={estiloFilaIcono}>
                <Icono nombre="mas" color={TOKENS.info} />
                <Text style={local.textoBotonSecundario}>Agregar segundo lote</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
};

const local = StyleSheet.create({
  texto16: {
    fontSize: 16,
  },
  bloqueSegundoLote: {
    gap: TOKENS.esp.xs,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
    paddingTop: TOKENS.esp.sm,
  },
  botonSecundario: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.info,
    backgroundColor: TOKENS.infoInk,
    paddingHorizontal: TOKENS.esp.md,
    marginTop: TOKENS.esp.sm,
  },
  textoBotonSecundario: {
    ...fuente('800'),
    fontSize: 16,
    color: TOKENS.info,
  },
});
