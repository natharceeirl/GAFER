import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  TipoTrampaDrtSchema,
  type CapturaEspecieDrt,
  type EspecieRoedorDrt,
  type TipoTrampaDrt,
} from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import type { CampoResultado, ResultadosCalculados } from '../../../model/drt-visita';
import { LABELS_TRAMPA, enteroOVacio, pasosDrtStyles as styles, textoNumero } from './constantes';
import { PasoEspeciesDrt } from './PasoEspeciesDrt';

export interface PasoResultadosDrtProps {
  calculados: ResultadosCalculados;
  /** Totales que hoy tiene el acta (calculados o corregidos a mano). */
  valores: Partial<Record<CampoResultado, number>>;
  manuales: readonly CampoResultado[];
  tipoTrampa: TipoTrampaDrt | undefined;
  roedoresDetectados: readonly EspecieRoedorDrt[];
  /** Capturas por especie (requisito 10). */
  capturas?: readonly CapturaEspecieDrt[];
  bloqueada: boolean;
  errorDe: (campo: string) => string | null;
  onEditar: (campo: CampoResultado, valor: number | undefined) => void;
  onVolverAlCalculo: (campo: CampoResultado) => void;
  onCambiarTipoTrampa: (tipo: TipoTrampaDrt) => void;
  onToggleEspecie: (especie: EspecieRoedorDrt) => void;
  onCambiarCaptura?: (especie: EspecieRoedorDrt, cantidad: number) => void;
}

const FILAS: readonly { campo: CampoResultado; etiqueta: string; grupo: 'cebo' | 'trampa' }[] = [
  { campo: 'cebosInstalados', etiqueta: 'Cebos instalados', grupo: 'cebo' },
  { campo: 'cebosConsumidos', etiqueta: 'Cebos consumidos', grupo: 'cebo' },
  { campo: 'cebosRepuestos', etiqueta: 'Cebos repuestos', grupo: 'cebo' },
  { campo: 'trampasInstaladas', etiqueta: 'Trampas instaladas', grupo: 'trampa' },
  { campo: 'trampasActivadas', etiqueta: 'Trampas activadas', grupo: 'trampa' },
];

const ID_INPUT: Record<CampoResultado, string> = {
  cebosInstalados: 'input-cebos-instalados',
  cebosConsumidos: 'input-cebos-consumidos',
  cebosRepuestos: 'input-cebos-repuestos',
  trampasInstaladas: 'input-trampas-instaladas',
  trampasActivadas: 'input-trampas-activadas',
};

const ORIGEN_AUTOMATICO = 'Calculado automáticamente desde estaciones';
const VALOR_RESTAURADO = 'Valor automático restaurado';
const DURACION_CONFIRMACION_MS = 3000;

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Resumen legible de los conteos por estado ("12 estaciones: 9 sin actividad, 2 con consumo (cebo), 1 con captura (trampa), ..."). */
export function textoResumenEstados(r: ResultadosCalculados): string {
  if (r.totalEstaciones === 0) return 'Todavía no hay estaciones. Registre el recorrido en el paso Estaciones.';
  const partes = [`${r.sinActividad} sin actividad`, `${r.conConsumo} con consumo (cebo)`];
  if (r.conCaptura > 0) partes.push(`${r.conCaptura} con captura (trampa)`);
  if (r.sinAcceso > 0) partes.push(`${r.sinAcceso} sin acceso`);
  if (r.extraviadas > 0) partes.push(plural(r.extraviadas, 'extraviada', 'extraviadas'));
  return `${plural(r.totalEstaciones, 'estación', 'estaciones')}: ${partes.join(', ')}.`;
}

export const PasoResultadosDrt: React.FC<PasoResultadosDrtProps> = ({
  calculados,
  valores,
  manuales,
  tipoTrampa,
  roedoresDetectados,
  capturas,
  bloqueada,
  errorDe,
  onEditar,
  onVolverAlCalculo,
  onCambiarTipoTrampa,
  onToggleEspecie,
  onCambiarCaptura,
}) => {
  const [ajusteAbierto, setAjusteAbierto] = useState(false);
  const [restaurado, setRestaurado] = useState<CampoResultado | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hayErrorResultados = FILAS.some((f) => Boolean(errorDe(f.campo)));
  const mostrarInputs = ajusteAbierto || manuales.length > 0 || hayErrorResultados;

  useEffect(() => () => clearTimeout(temporizador.current), []);

  const restaurar = (campo: CampoResultado) => {
    onVolverAlCalculo(campo);
    setRestaurado(campo);
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(VALOR_RESTAURADO, { queue: true });
    }
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setRestaurado(null), DURACION_CONFIRMACION_MS);
  };

  const fila = (f: (typeof FILAS)[number]) => {
    const editado = manuales.includes(f.campo);
    const error = errorDe(f.campo);
    const mostrarConfirmacion = restaurado === f.campo && !editado;
    return (
      <View key={f.campo} style={local.fila} testID={`resultado-${f.campo}`}>
        <View style={local.filaCabecera}>
          <Text style={local.etiquetaFila}>{f.etiqueta}</Text>
          <Text
            testID={`origen-${f.campo}`}
            accessibilityLabel={editado ? 'Editado a mano' : ORIGEN_AUTOMATICO}
            style={[local.origen, editado ? local.origenManual : null]}
          >
            {editado ? 'Editado a mano' : 'Calculado'}
          </Text>
        </View>
        <View>
          <View style={local.filaControl}>
            <TextInput
              testID={ID_INPUT[f.campo]}
              style={[
                styles.inputTexto,
                local.inputNumero,
                bloqueada && styles.inputBloqueado,
                error ? styles.inputConError : null,
              ]}
              editable={!bloqueada}
              value={textoNumero(editado ? valores[f.campo] : calculados[f.campo])}
              keyboardType="number-pad"
              accessibilityLabel={f.etiqueta}
              onChangeText={(t) => onEditar(f.campo, enteroOVacio(t))}
            />
            {editado ? (
              <TouchableOpacity
                testID={`volver-calculo-${f.campo}`}
                disabled={bloqueada}
                accessibilityRole="button"
                accessibilityLabel={`Restaurar valor automático (${calculados[f.campo]}) para ${f.etiqueta.toLowerCase()}`}
                accessibilityState={{ disabled: bloqueada }}
                style={[local.botonVolver, bloqueada && styles.controlBloqueado]}
                onPress={() => restaurar(f.campo)}
              >
                <Text style={local.textoBotonVolver}>Restaurar valor automático ({calculados[f.campo]})</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text accessibilityLiveRegion="polite" style={mostrarConfirmacion ? local.confirmacion : local.confirmacionOculta}>
            {mostrarConfirmacion ? VALOR_RESTAURADO : null}
          </Text>
        </View>
        {error ? <Text style={styles.textoErrorCampo}>{error}</Text> : null}
      </View>
    );
  };

  return (
    <View style={styles.pasoCuerpo}>
      <View style={local.resumen} testID={mostrarInputs ? undefined : 'resumen-resultados-drt'}>
        <Text style={local.resumenTitulo}>Resumen del recorrido</Text>
        <Text style={[local.origen, local.badgeResumen]}>{ORIGEN_AUTOMATICO}</Text>
        <Text style={local.resumenTexto}>{textoResumenEstados(calculados)}</Text>
        {!mostrarInputs ? FILAS.map(({ campo, etiqueta }) => (
          <View key={campo} style={local.filaCabecera} testID={`resultado-${campo}`}>
            <Text style={local.etiquetaResumen}>{etiqueta}</Text>
            <Text style={local.valorResumen}>{calculados[campo]}</Text>
          </View>
        )) : null}
        {!mostrarInputs && restaurado ? (
          <Text accessibilityLiveRegion="polite" style={local.confirmacion}>{VALOR_RESTAURADO}</Text>
        ) : null}
        {!mostrarInputs && !bloqueada ? (
          <TouchableOpacity
            testID="btn-ajustar-resultados-drt"
            style={local.botonAjuste}
            accessibilityRole="button"
            accessibilityLabel="Corregir los totales calculados"
            onPress={() => setAjusteAbierto(true)}
          >
            <Text style={local.textoAjuste}>Corregir</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {mostrarInputs ? (
        <View style={styles.pasoCuerpo}>
          <Text style={local.seccion}>Cebo</Text>
          {FILAS.filter((f) => f.grupo === 'cebo').map(fila)}
        </View>
      ) : null}

      <Text style={local.seccion}>Trampas</Text>
      <Text style={local.etiquetaFila}>Tipo de trampa (obligatorio)</Text>
      <View style={[styles.chipsContenedor, errorDe('tipoTrampa') ? styles.grupoConError : null]}>
        {TipoTrampaDrtSchema.options.map((tt) => {
          const seleccionado = tipoTrampa === tt;
          return (
            <TouchableOpacity
              key={`trampa-${tt}`}
              testID={`chip-trampa-${tt}`}
              disabled={bloqueada}
              accessibilityRole="radio"
              accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
              style={[styles.chip, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
              onPress={() => onCambiarTipoTrampa(tt)}
            >
              <Text style={[styles.chipTexto, local.texto16, seleccionado && styles.chipTextoActivo]}>
                {LABELS_TRAMPA[tt]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {errorDe('tipoTrampa') ? <Text style={styles.textoErrorCampo}>{errorDe('tipoTrampa')}</Text> : null}
      {mostrarInputs ? FILAS.filter((f) => f.grupo === 'trampa').map(fila) : null}
      {mostrarInputs && manuales.length === 0 && !hayErrorResultados ? (
        <TouchableOpacity
          testID="btn-ocultar-ajuste-resultados-drt"
          style={local.botonAjuste}
          accessibilityRole="button"
          onPress={() => setAjusteAbierto(false)}
        >
          <Text style={local.textoAjuste}>Terminar de corregir</Text>
        </TouchableOpacity>
      ) : null}

      <Text style={local.seccion}>Roedores capturados</Text>
      <PasoEspeciesDrt
        roedoresDetectados={roedoresDetectados}
        capturas={capturas}
        bloqueada={bloqueada}
        onToggleEspecie={onToggleEspecie}
        onCambiarCaptura={onCambiarCaptura}
      />
    </View>
  );
};

const local = StyleSheet.create({
  texto16: { fontSize: 16 },
  resumen: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    gap: TOKENS.esp.xs,
    marginBottom: TOKENS.esp.sm,
  },
  resumenTitulo: { ...fuente('800'), fontSize: TOKENS.fs.destacado, color: TOKENS.ink },
  resumenTexto: { ...fuente('700'), fontSize: 16, color: TOKENS.ink },
  etiquetaResumen: { flexShrink: 1, ...fuente('400'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.inkSoft },
  valorResumen: { ...fuente('800'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.ink },
  botonAjuste: {
    alignSelf: 'flex-start',
    minHeight: TOKENS.toque,
    justifyContent: 'center',
  },
  textoAjuste: { ...fuente('700'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.marca },
  seccion: {
    ...fuente('800'),
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.ink,
    marginTop: TOKENS.esp.md,
  },
  fila: { gap: TOKENS.esp.xs, marginBottom: TOKENS.esp.sm },
  filaCabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: TOKENS.esp.sm },
  etiquetaFila: { ...fuente('700'), fontSize: 16, color: TOKENS.ink },
  origen: { ...fuente('600'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.inkSoft },
  badgeResumen: {
    alignSelf: 'flex-start',
    paddingHorizontal: TOKENS.esp.sm,
    paddingVertical: TOKENS.esp.xs,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.infoInk,
    color: TOKENS.info,
  },
  origenManual: { ...fuente('800'), color: TOKENS.info },
  filaControl: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm, flexWrap: 'wrap' },
  inputNumero: { width: 110, fontSize: 18, textAlign: 'center' },
  botonVolver: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.info,
    backgroundColor: TOKENS.infoInk,
  },
  textoBotonVolver: { ...fuente('800'), fontSize: 16, color: TOKENS.info },
  confirmacion: { ...fuente('700'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.verde, marginTop: TOKENS.esp.xs },
  confirmacionOculta: { height: 0 },
});
