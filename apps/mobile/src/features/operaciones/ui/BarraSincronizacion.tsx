import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Icono, type NombreIcono } from '../../../shared/ui';
import { resumirSincronizacion } from '../model/estado-sincronizacion';
import { useSincronizacionStore } from '../model/use-sincronizacion-store';
import { useBorradorStore } from '../model/use-borrador-store';
import { useAuthStore } from '../../auth/model/use-auth-store';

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
export function BarraSincronizacion({ style, enCabecera = false }: { style?: ViewStyle; /** Celular girado: va dentro de la cabecera. */ enCabecera?: boolean }) {
  const sincronizando = useSincronizacionStore((s) => s.sincronizando);
  const ultimaPasada = useSincronizacionStore((s) => s.ultimaPasada);
  const sinConexion = useSincronizacionStore((s) => s.sinConexion);
  const resultados = useSincronizacionStore((s) => s.resultados);
  const colaEnvioPendiente = useBorradorStore((s) => s.colaEnvioPendiente);
  const planosPendientes = useSincronizacionStore((s) => s.planosPendientes);
  const planosConError = useSincronizacionStore((s) => s.planosConError);
  const refrescarPlanos = useSincronizacionStore((s) => s.refrescarPlanos);
  const operacionesFallidas = useSincronizacionStore((s) => s.operacionesFallidas);
  const rechazos = useSincronizacionStore((s) => s.rechazos);
  const refrescarFallidas = useSincronizacionStore((s) => s.refrescarFallidas);
  const reintentarFallidas = useSincronizacionStore((s) => s.reintentarFallidas);
  const token = useAuthStore((s) => s.token);
  const usuarioId = useAuthStore((s) => s.usuario?.id);

  // Al abrir la app ya puede haber planos sin subir o datos apartados (de una sesión anterior).
  useEffect(() => {
    refrescarPlanos().catch(() => undefined);
    refrescarFallidas().catch(() => undefined);
  }, [refrescarPlanos, refrescarFallidas, usuarioId, token]);

  const resumen = resumirSincronizacion({
    sincronizando,
    ultimaPasada,
    sinConexion,
    resultados,
    colaEnvioPendiente,
    planosPendientes,
    planosConError,
    operacionesFallidas,
    rechazos,
  });
  const puedeReintentar = operacionesFallidas > 0 && !sincronizando && Boolean(token);

  return (
    <View
      testID="barra-sincronizacion"
      style={[styles.barra, enCabecera ? styles.barraEnCabecera : null, style]}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Estado de envío: ${resumen.texto}`}
    >
      <Icono nombre={ICONO_TONO[resumen.tono]} color={COLOR_ICONO[resumen.tono]} />
      <Text style={styles.texto} numberOfLines={2}>
        {resumen.texto}
      </Text>
      {puedeReintentar && token ? (
        <Pressable
          testID="boton-reintentar-envio"
          accessibilityRole="button"
          accessibilityLabel="Reintentar el envío de los datos guardados"
          hitSlop={8}
          style={styles.boton}
          onPress={() => {
            reintentarFallidas({ token, ...(usuarioId ? { usuarioId } : {}) }).catch(() => undefined);
          }}
        >
          <Text style={styles.textoBoton}>Reintentar</Text>
        </Pressable>
      ) : null}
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
    // Sin relleno vertical: con botón mide los 48 dp del botón; sin él queda como una línea baja.
    minHeight: 36,
  },
  barraEnCabecera: { width: 240, paddingHorizontal: 0, backgroundColor: 'transparent' },
  boton: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.sm,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: TOKENS.marcaInk,
  },
  textoBoton: {
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
  },
  texto: {
    flex: 1,
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('600'),
  },
});
