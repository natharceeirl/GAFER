import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Icono, SelectorFecha, estiloFilaIcono } from '../../../../../shared/ui';
import type { LoteDisponibleAgenda } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import type { CeboVisita } from '../../../model/drt-visita';
import { CampoDecimal } from '../CampoDecimal';
import { avisoLote, buscarLoteInventario, TEXTO_AVISO_LOTE } from '../../../model/lotes-inventario';
import { pasosDrtStyles as styles, useOpcionesCebo } from './constantes';

const GRAMOS_RAPIDOS = [5, 10, 20, 40] as const;

export interface PasoCeboVisitaDrtProps {
  cebo: CeboVisita;
  lotesDisponibles?: readonly LoteDisponibleAgenda[];
  bloqueada: boolean;
  errorDe: (campo: string) => string | null;
  onCambiar: (cambios: Partial<CeboVisita>) => void;
  /** Fecha del servicio (AAAA-MM-DD): un vencimiento anterior no se acepta y un lote vencido se avisa. */
  fechaServicio?: string;
}

/**
 * Control químico de la visita: el cebo se registra una vez (con un segundo lote opcional) y es el valor por
 * defecto de todas las estaciones de cebo.
 */
export const PasoCeboVisitaDrt: React.FC<PasoCeboVisitaDrtProps> = ({
  cebo,
  lotesDisponibles,
  bloqueada,
  errorDe,
  onCambiar,
  fechaServicio,
}) => {
  const hoy = fechaServicio ?? new Date().toISOString().slice(0, 10);
  // D2a-2: el vencimiento de un lote del inventario sale del lote (solo lectura); se avisa si no existe o venció.
  const delLote = (lote: string, vencimiento: string | undefined) => {
    const enInventario = buscarLoteInventario(lote, lotesDisponibles);
    return Boolean(enInventario?.fechaVencimiento && enInventario.fechaVencimiento === vencimiento);
  };
  const cambiarLote = (campo: 'lote' | 'lote2', texto: string) => {
    const fecha = buscarLoteInventario(texto, lotesDisponibles)?.fechaVencimiento;
    onCambiar(campo === 'lote'
      ? { lote: texto, ...(fecha ? { vencimiento: fecha } : {}) }
      : { lote2: texto, ...(fecha ? { vencimiento2: fecha } : {}) });
  };
  const renderAviso = (lote: string, vencimiento: string | undefined, testID: string) => {
    const aviso = avisoLote(lote, vencimiento, lotesDisponibles, hoy);
    return aviso ? (
      <Text testID={testID} accessibilityLiveRegion="polite" style={local.aviso}>{TEXTO_AVISO_LOTE[aviso]}</Text>
    ) : null;
  };
  const estiloInput = [styles.inputTexto, local.texto16, bloqueada && styles.inputBloqueado];
  const opcionesCebo = useOpcionesCebo();
  const renderChipsLote = (segundo: boolean) => {
    if (!lotesDisponibles?.length) return null;
    const valorActual = segundo ? cebo.lote2 : cebo.lote;
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={local.filaChipsScroll}
        testID={segundo ? 'cebo-lotes2-disponibles' : 'cebo-lotes-disponibles'}
      >
        {lotesDisponibles.map(({ lote, cantidadDisponible, unidadMedida, fechaVencimiento }) => {
          const seleccionado = valorActual === lote;
          const stock = `${cantidadDisponible}${unidadMedida ? ` ${unidadMedida}` : ''}`;
          return (
            <TouchableOpacity
              key={`${segundo ? 'l2' : 'l1'}-${lote}`}
              testID={`${segundo ? 'cebo-lote2-chip' : 'cebo-lote-chip'}-${lote}`}
              disabled={bloqueada}
              accessibilityRole="button"
              accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
              accessibilityLabel={`Usar lote ${lote}, stock disponible ${stock}${fechaVencimiento ? `, vence ${fechaVencimiento}` : ''}`}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              style={[local.chipLote, seleccionado && local.chipLoteActivo, bloqueada && styles.controlBloqueado]}
              onPress={() => onCambiar(
                segundo
                  ? { lote2: lote, vencimiento2: fechaVencimiento || (cebo.lote2 === lote ? cebo.vencimiento2 : undefined) }
                  : { lote, vencimiento: fechaVencimiento || (cebo.lote === lote ? cebo.vencimiento : undefined) },
              )}
            >
              <View style={estiloFilaIcono}>
                {seleccionado ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marca} /> : null}
                <Text style={[local.chipLoteTexto, seleccionado && local.chipLoteTextoActivo]}>
                  {`${lote} · ${stock}`}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  };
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
            <TouchableOpacity
              key={`cebo-${tc}`}
              testID={`chip-cebo-${tc}`}
              disabled={bloqueada}
              accessibilityRole="radio"
              accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
              style={[styles.chip, local.chipGrande, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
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
            >
              <Text style={[styles.chipTexto, local.texto16, seleccionado && styles.chipTextoActivo]}>
                {etiqueta}
              </Text>
            </TouchableOpacity>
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
                <TouchableOpacity
                  key={g}
                  testID={`cebo-gramos-chip-${g}`}
                  disabled={bloqueada}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
                  style={[styles.chip, local.chipGrande, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
                  onPress={() => onCambiar({ cantidadGramos: g })}
                >
                  <Text style={[styles.chipTexto, local.texto16, seleccionado && styles.chipTextoActivo]}>{g} g</Text>
                </TouchableOpacity>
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

          <Text style={[styles.campoEtiqueta, local.texto16]}>Lote</Text>
          {renderChipsLote(false)}
          <TextInput
            testID="input-cebo-visita-lote"
            style={estiloInput}
            editable={!bloqueada}
            value={cebo.lote}
            placeholder="Ej. L-2026-01"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={(t) => cambiarLote('lote', t)}
          />
          {renderAviso(cebo.lote, cebo.vencimiento, 'aviso-cebo-lote')}
          <SelectorFecha
            testID="selector-cebo-visita-vencimiento"
            label={delLote(cebo.lote, cebo.vencimiento) ? 'Vencimiento (del lote)' : 'Vencimiento'}
            valor={cebo.vencimiento}
            mostrarHoy={false}
            minimo={hoy}
            deshabilitado={bloqueada || delLote(cebo.lote, cebo.vencimiento)}
            onCambio={(f) => onCambiar({ vencimiento: f })}
            onQuitar={delLote(cebo.lote, cebo.vencimiento) ? undefined : () => onCambiar({ vencimiento: undefined })}
          />

          {cebo.segundoLote ? (
            <View style={local.bloqueSegundoLote}>
              <Text style={[styles.campoEtiqueta, local.texto16]}>Segundo lote</Text>
              {renderChipsLote(true)}
              <TextInput
                testID="input-cebo-visita-lote2"
                style={estiloInput}
                editable={!bloqueada}
                value={cebo.lote2}
                placeholder="Ej. L-2026-02"
                placeholderTextColor={TOKENS.placeholder}
                onChangeText={(t) => cambiarLote('lote2', t)}
              />
              {renderAviso(cebo.lote2, cebo.vencimiento2, 'aviso-cebo-lote2')}
              <SelectorFecha
                testID="selector-cebo-visita-vencimiento2"
                label={delLote(cebo.lote2, cebo.vencimiento2) ? 'Vencimiento del segundo lote (del lote)' : 'Vencimiento del segundo lote'}
                valor={cebo.vencimiento2}
                mostrarHoy={false}
                minimo={hoy}
                deshabilitado={bloqueada || delLote(cebo.lote2, cebo.vencimiento2)}
                onCambio={(f) => onCambiar({ vencimiento2: f })}
                onQuitar={delLote(cebo.lote2, cebo.vencimiento2) ? undefined : () => onCambiar({ vencimiento2: undefined })}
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
  aviso: {
    ...fuente('700'),
    color: TOKENS.rojo,
    fontSize: TOKENS.fs.etiqueta,
    marginTop: 4,
  },
  filaChipsScroll: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
    paddingVertical: 2,
  },
  chipLote: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  chipLoteActivo: {
    borderColor: TOKENS.marca,
    borderWidth: 1.5,
    backgroundColor: TOKENS.verdeInk,
  },
  chipLoteTexto: {
    ...fuente('700'),
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
  },
  chipLoteTextoActivo: {
    color: TOKENS.marca,
  },
  chipGrande: {
    minHeight: TOKENS.toquePrincipal,
    paddingHorizontal: TOKENS.esp.lg,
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
