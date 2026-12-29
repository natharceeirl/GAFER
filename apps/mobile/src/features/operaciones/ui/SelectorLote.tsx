import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { AlertBanner, Chip, SelectorFecha } from '../../../shared/ui';
import { fechaLegible } from '../../../shared/ui/tiempo';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import {
  avisoLote,
  avisoSaldo,
  buscarLoteInventario,
  claveLote,
  loteQueVencePrimero,
  loteVencido,
  ordenarPorVencimiento,
  TEXTO_AVISO_LOTE,
  textoSaldo,
  type LoteConUso,
} from '../model/lotes-inventario';

/** El saldo se terminó con lo que este teléfono aún no envía (DRT no declara cantidad en este selector). */
const TEXTO_LOTE_AGOTADO_SIN_ENVIAR =
  'Con lo que aún no se envía, este lote ya no tiene saldo. Se registrará igual; confirme el lote del envase.';

/** Lotes que se ven sin tocar «Ver todos». */
const MAX_VISIBLES = 4;

export interface OpcionLote {
  lote: string;
  vencimiento?: string;
  /** Ausente: el lote se usó en la visita pero no figura en el inventario. */
  cantidadDisponible?: number;
  unidadMedida?: string;
  /** Parte ya restada del saldo por lo que este teléfono aún no envía. */
  sinEnviar?: number;
}

export interface SelectorLoteProps {
  titulo: string;
  lote: string;
  vencimiento?: string;
  /** Lotes del inventario descargado; undefined si no se descargó. */
  inventario?: readonly LoteConUso[];
  /** Lotes que se ofrecen; por defecto, los del inventario. */
  opciones?: readonly OpcionLote[];
  /** Cuándo recibió el teléfono el inventario (ISO). */
  actualizadoEn?: string;
  /** Fecha del servicio (AAAA-MM-DD): contra ella se decide si un lote está vencido. */
  hoy: string;
  /** Cantidad usada y su unidad, para avisar si supera el saldo. */
  cantidad?: string;
  unidad?: string;
  bloqueada?: boolean;
  errorLote?: string | null;
  errorVencimiento?: string | null;
  onCambiar: (eleccion: { lote: string; vencimiento: string | undefined }) => void;
  testIDs: {
    /** Grupo de opciones. */
    grupo: string;
    /** Cada opción es `${opcion}-${lote}`. */
    opcion: string;
    entrada: string;
    vencimiento: string;
    aviso: string;
  };
}

export function textoLotesActualizados(iso: string | undefined): string | null {
  const d = iso ? new Date(iso) : undefined;
  if (!d || Number.isNaN(d.getTime())) return null;
  const dos = (n: number) => String(n).padStart(2, '0');
  return `Inventario recibido el ${dos(d.getDate())}/${dos(d.getMonth() + 1)} a las ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

function detalle({ vencimiento, cantidadDisponible, unidadMedida, sinEnviar }: OpcionLote, hoy: string): string {
  const vence = vencimiento ? `${loteVencido(vencimiento, hoy) ? 'VENCIDO el' : 'Vence'} ${fechaLegible(vencimiento)}` : 'Sin vencimiento registrado';
  const saldo = cantidadDisponible === undefined ? 'Usado en esta visita' : textoSaldo({ cantidadDisponible, unidadMedida, sinEnviar });
  return `${vence} · ${saldo}`;
}

/**
 * Lote y vencimiento de un producto (§4, trazabilidad). Se elige de los lotes del inventario, ordenados por vencimiento;
 * «Otro lote» permite escribir el del envase. Avisa pero nunca bloquea ni cambia lo elegido.
 */
export const SelectorLote: React.FC<SelectorLoteProps> = ({
  titulo,
  lote,
  vencimiento,
  inventario,
  opciones,
  actualizadoEn,
  hoy,
  cantidad,
  unidad,
  bloqueada = false,
  errorLote,
  errorVencimiento,
  onCambiar,
  testIDs,
}) => {
  const [manualAbierto, setManualAbierto] = useState(false);
  const [verTodos, setVerTodos] = useState(false);

  const lista = ordenarPorVencimiento<OpcionLote>(
    (opciones ?? (inventario ?? []).map(({ fechaVencimiento, ...l }) => ({ ...l, vencimiento: fechaVencimiento ?? undefined }))).filter((l) => l.lote.trim()),
    (l) => l.vencimiento,
    hoy,
  );
  const elegido = lote.trim() ? lista.find((l) => claveLote(l.lote) === claveLote(lote)) : undefined;
  const manual = lista.length === 0 || manualAbierto || (Boolean(lote.trim()) && !elegido);
  const primeros = lista.slice(0, MAX_VISIBLES);
  const visibles = verTodos ? lista : elegido && !primeros.includes(elegido) ? [...primeros, elegido] : primeros;

  const enInventario = buscarLoteInventario(lote, inventario);
  // El vencimiento de un lote del inventario sale del lote y no se edita.
  const vencimientoDelLote = Boolean(enInventario?.fechaVencimiento && enInventario.fechaVencimiento === vencimiento);
  const aviso = avisoLote(lote, vencimiento, inventario, hoy);
  const conUso: LoteConUso | undefined = enInventario;
  const excede = avisoSaldo(cantidad, unidad, lote, inventario)
    ?? (conUso?.sinEnviar && conUso.cantidadDisponible <= 0 ? TEXTO_LOTE_AGOTADO_SIN_ENVIAR : null);
  const venceAntes = loteQueVencePrimero(inventario, hoy);
  const esElQueVenceAntes = Boolean(venceAntes && !manual && lista.length > 1 && claveLote(venceAntes.lote) === claveLote(lote));
  const actualizado = textoLotesActualizados(actualizadoEn);

  const escribir = (texto: string) => {
    const fecha = buscarLoteInventario(texto, inventario)?.fechaVencimiento;
    // Al dejar de coincidir con un lote del inventario, su vencimiento ya no corresponde al número escrito.
    onCambiar({ lote: texto, vencimiento: fecha ?? (vencimientoDelLote ? undefined : vencimiento) });
  };

  return (
    <View style={styles.contenedor}>
      <Text style={styles.titulo}>{titulo}</Text>
      {lista.length > 0 ? (
        <View testID={testIDs.grupo} style={styles.opciones} accessibilityRole="radiogroup" accessibilityLabel={titulo}>
          {visibles.map((l) => (
            <Chip
              key={l.lote}
              testID={`${testIDs.opcion}-${l.lote}`}
              etiqueta={l.lote}
              descripcion={detalle(l, hoy)}
              seleccionado={!manual && l === elegido}
              alerta={loteVencido(l.vencimiento, hoy)}
              relleno={loteVencido(l.vencimiento, hoy) ? TOKENS.rojo : undefined}
              deshabilitado={bloqueada}
              style={styles.opcion}
              onPress={() => {
                setManualAbierto(false);
                onCambiar({ lote: l.lote, vencimiento: l.vencimiento ?? (l === elegido ? vencimiento : undefined) });
              }}
            />
          ))}
          <Chip
            testID={`${testIDs.opcion}-otro`}
            etiqueta="Otro lote"
            descripcion="Escribir el del envase"
            seleccionado={manual}
            deshabilitado={bloqueada}
            style={styles.opcion}
            onPress={() => {
              if (manual) return;
              setManualAbierto(true);
              onCambiar({ lote: '', vencimiento: undefined });
            }}
          />
          {visibles.length < lista.length ? (
            <Chip
              testID={`${testIDs.opcion}-ver-todos`}
              rol="button"
              etiqueta={`Ver los ${lista.length} lotes`}
              style={styles.opcion}
              onPress={() => setVerTodos(true)}
            />
          ) : null}
        </View>
      ) : null}
      {esElQueVenceAntes ? (
        <Text style={styles.nota}>Vence primero: úselo antes que los demás. Confirme que es el que tiene en la mano.</Text>
      ) : null}
      {actualizado ? <Text testID={`${testIDs.grupo}-actualizado`} style={styles.nota}>{actualizado}</Text> : null}
      {manual ? (
        <TextInput
          testID={testIDs.entrada}
          style={[styles.entrada, bloqueada ? styles.entradaBloqueada : null, errorLote ? styles.entradaError : null]}
          value={lote}
          editable={!bloqueada}
          onChangeText={escribir}
          accessibilityLabel={`${titulo}: número del envase`}
          placeholder="Número de lote del envase"
          placeholderTextColor={TOKENS.placeholder}
        />
      ) : null}
      {errorLote ? <Text style={styles.error}>{errorLote}</Text> : null}
      {aviso ? (
        <View testID={testIDs.aviso} accessibilityLiveRegion="polite">
          <AlertBanner tipo={aviso === 'VENCIDO' ? 'error' : 'advertencia'} mensaje={TEXTO_AVISO_LOTE[aviso]} />
        </View>
      ) : null}
      {excede ? (
        <View testID={`${testIDs.aviso}-saldo`} accessibilityLiveRegion="polite">
          <AlertBanner tipo="advertencia" mensaje={excede} />
        </View>
      ) : null}
      {manual || lote.trim() ? (
        <SelectorFecha
          testID={testIDs.vencimiento}
          label={vencimientoDelLote ? 'Vencimiento (del lote)' : 'Vencimiento (*)'}
          valor={vencimiento}
          error={errorVencimiento}
          mostrarHoy={false}
          atajosFuturos={!vencimientoDelLote}
          deshabilitado={bloqueada || vencimientoDelLote}
          onCambio={(f) => onCambiar({ lote, vencimiento: f })}
          onQuitar={vencimientoDelLote ? undefined : () => onCambiar({ lote, vencimiento: undefined })}
        />
      ) : errorVencimiento ? <Text style={styles.error}>{errorVencimiento}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { gap: TOKENS.esp.xs, marginBottom: TOKENS.esp.sm },
  titulo: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.inkSoft },
  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: TOKENS.esp.sm },
  // Una columna en celular y dos o más en tableta, sin medir la pantalla.
  opcion: { flexGrow: 1, flexBasis: 240 },
  nota: { ...fuente('400'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.inkSoft },
  entrada: {
    ...fuente('400'),
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
    fontSize: 16,
    color: TOKENS.ink,
  },
  entradaBloqueada: { backgroundColor: TOKENS.panel, color: TOKENS.inkFaint },
  entradaError: { borderColor: TOKENS.rojo, borderWidth: 2 },
  error: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.rojo },
});
