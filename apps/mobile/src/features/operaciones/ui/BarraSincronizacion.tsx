import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Icono, type NombreIcono } from '../../../shared/ui';
import { resumirSincronizacion } from '../model/estado-sincronizacion';
import { useSincronizacionStore } from '../model/use-sincronizacion-store';
import { useBorradorStore } from '../model/use-borrador-store';

const COLOR_ICONO = { ok: TOKENS.hoja, espera: TOKENS.amarilloRelleno, error: TOKENS.rojoInk } as const;
const ICONO_TONO: Record<keyof typeof COLOR_ICONO, NombreIcono> = {
  ok: 'envioOk',
  espera: 'envioPendiente',
  error: 'envioError',
};

/**
 * Barra fija con el estado real de envío (reemplaza el distintivo "OFFLINE" fijo). Va debajo de la cabecera
 * verde de cada pantalla; se anuncia a lectores de pantalla al cambiar.
 */
export function BarraSincronizacion({ style }: { style?: ViewStyle }) {
  const sincronizando = useSincronizacionStore((s) => s.sincronizando);
  const ultimaPasada = useSincronizacionStore((s) => s.ultimaPasada);
  const resultados = useSincronizacionStore((s) => s.resultados);
  const colaEnvioPendiente = useBorradorStore((s) => s.colaEnvioPendiente);
  const planosPendientes = useSincronizacionStore((s) => s.planosPendientes);
  const planosConError = useSincronizacionStore((s) => s.planosConError);
  const refrescarPlanos = useSincronizacionStore((s) => s.refrescarPlanos);

  // Al abrir la app ya puede haber planos guardados sin subir (de una sesión anterior).
  useEffect(() => {
    refrescarPlanos().catch(() => undefined);
  }, [refrescarPlanos]);

  const resumen = resumirSincronizacion({
    sincronizando,
    ultimaPasada,
    resultados,
    colaEnvioPendiente,
    planosPendientes,
    planosConError,
  });

  return (
    <View
      testID="barra-sincronizacion"
      style={[styles.barra, style]}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Estado de envío: ${resumen.texto}`}
    >
      <Icono nombre={ICONO_TONO[resumen.tono]} color={COLOR_ICONO[resumen.tono]} />
      <Text style={styles.texto} numberOfLines={2}>
        {resumen.texto}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
    backgroundColor: TOKENS.marcaBorde,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
    minHeight: 36,
  },
  texto: {
    flex: 1,
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('600'),
  },
});
