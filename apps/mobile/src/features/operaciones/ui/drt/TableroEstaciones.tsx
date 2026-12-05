import React, { useCallback, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import type { EstadoEstacionPlanilla, ItemEstacionPlanilla } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { claveEstacion } from '../../model/estaciones-drt';
import { ETIQUETA_ESTADO_ESTACION, ResumenEstaciones, textoLeyendaEstaciones } from './estaciones-ui';

const LADO_MINIMO = 52;
const SEPARACION = 8;
const MAX_COLUMNAS = 6;
const MIN_COLUMNAS = 4;
/** Ancho que se supone antes de que RN avise del real (onLayout): da 5 columnas de 52 dp. */
const ANCHO_INICIAL = 5 * LADO_MINIMO + 4 * SEPARACION;

type ClaveFondo = 'pendiente' | EstadoEstacionPlanilla | 'instalacion';

/** Marca de texto por estado: el tablero se entiende también sin distinguir colores. */
const MARCA: Record<ClaveFondo, string> = {
  pendiente: '',
  instalacion: '✓',
  SIN_ACTIVIDAD: '✓',
  CON_CONSUMO: '▲',
  SIN_ACCESO: '✕',
  EXTRAVIADA: '?',
};

/** Columnas y lado de cada casilla para el ancho disponible (5 o 6 por fila en teléfonos normales). */
export function calcularCuadricula(anchoDisponible: number): { columnas: number; lado: number } {
  const columnas = Math.min(
    MAX_COLUMNAS,
    Math.max(MIN_COLUMNAS, Math.floor((anchoDisponible + SEPARACION) / (LADO_MINIMO + SEPARACION))),
  );
  const lado = Math.floor((anchoDisponible - SEPARACION * (columnas - 1)) / columnas);
  return { columnas, lado: Math.max(LADO_MINIMO, lado) };
}

interface TileProps {
  /** Clave de la estación (plano y número). */
  id: string;
  numero: number;
  estado: EstadoEstacionPlanilla;
  instalacion: boolean;
  incompleta: boolean;
  seleccionada: boolean;
  lado: number;
  onSeleccionar: (clave: string) => void;
}

const TileEstacion = React.memo(function TileEstacion({
  id,
  numero,
  estado,
  instalacion,
  incompleta,
  seleccionada,
  lado,
  onSeleccionar,
}: TileProps) {
  const clave: ClaveFondo = incompleta ? 'pendiente' : instalacion ? 'instalacion' : estado;
  const nombreEstado = instalacion ? 'instalación' : ETIQUETA_ESTADO_ESTACION[estado].toLowerCase();
  const etiqueta = `Estación ${numero}, ${nombreEstado}, ${incompleta ? 'incompleta' : 'completa'}`;
  const textoOscuro = clave === 'pendiente' || clave === 'CON_CONSUMO';
  const alTocar = useCallback(() => onSeleccionar(id), [onSeleccionar, id]);
  return (
    <Pressable
      testID={`tile-estacion-${numero}`}
      onPress={alTocar}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ selected: seleccionada }}
      style={({ pressed }) => [
        styles.tile,
        { width: lado, height: lado },
        FONDO[clave],
        seleccionada ? styles.tileSeleccionada : null,
        pressed ? styles.tilePresionada : null,
      ]}
    >
      <Text style={[styles.tileNumero, textoOscuro ? styles.textoOscuro : styles.textoClaro]} numberOfLines={1} adjustsFontSizeToFit>
        {numero}
      </Text>
      {MARCA[clave] ? (
        <Text style={[styles.tileMarca, textoOscuro ? styles.textoOscuro : styles.textoClaro]}>{MARCA[clave]}</Text>
      ) : null}
      {incompleta ? <View style={styles.muesca} /> : null}
    </Pressable>
  );
});

export interface TableroEstacionesProps {
  estaciones: readonly ItemEstacionPlanilla[];
  /** Cantidad de datos que faltan por estación (solo las que tienen alguno). */
  faltantesPorEstacion: ReadonlyMap<string, number>;
  seleccionada: string | null;
  /** En primera visita todas las estaciones son de instalación (no se evalúa consumo). */
  primeraVisita: boolean;
  resumen: ResumenEstaciones;
  onSeleccionar: (clave: string) => void;
}

/**
 * El tablero de estaciones: una casilla numerada por estación, coloreada por estado. Una estación incompleta
 * queda en neutro con una muesca en la esquina, así se ve de un vistazo cuáles faltan sin depender del color.
 */
export const TableroEstaciones: React.FC<TableroEstacionesProps> = ({
  estaciones,
  faltantesPorEstacion,
  seleccionada,
  primeraVisita,
  resumen,
  onSeleccionar,
}) => {
  const [ancho, setAncho] = useState(ANCHO_INICIAL);
  const alMedir = useCallback((e: LayoutChangeEvent) => {
    const nuevo = Math.floor(e.nativeEvent.layout.width);
    if (nuevo > 0) setAncho((actual) => (actual === nuevo ? actual : nuevo));
  }, []);
  const { lado } = calcularCuadricula(ancho);

  return (
    <View testID="tablero-estaciones" style={styles.tablero}>
      <View style={styles.cuadricula} onLayout={alMedir}>
        {estaciones.map((est) => (
          <TileEstacion
            key={claveEstacion(est)}
            id={claveEstacion(est)}
            numero={est.numero}
            estado={est.estado}
            instalacion={primeraVisita || !!est.esInstalacion}
            incompleta={faltantesPorEstacion.has(claveEstacion(est))}
            seleccionada={seleccionada === claveEstacion(est)}
            lado={lado}
            onSeleccionar={onSeleccionar}
          />
        ))}
      </View>
      <Text testID="leyenda-estaciones" style={styles.leyenda}>
        {textoLeyendaEstaciones(resumen)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  tablero: {
    marginBottom: TOKENS.esp.md,
  },
  cuadricula: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SEPARACION,
  },
  tile: {
    minWidth: LADO_MINIMO,
    minHeight: LADO_MINIMO,
    borderRadius: TOKENS.radius,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSeleccionada: {
    borderWidth: 4,
    borderColor: TOKENS.ink,
  },
  tilePresionada: {
    opacity: 0.75,
  },
  tileNumero: {
    ...fuente('700'),
    fontSize: TOKENS.fs.titulo,
  },
  tileMarca: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
  },
  textoOscuro: { color: TOKENS.ink },
  textoClaro: { color: TOKENS.sobreColor },
  muesca: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 10,
    height: 10,
    backgroundColor: TOKENS.ink,
  },
  leyenda: {
    ...fuente('400'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
    marginTop: TOKENS.esp.md,
  },
  fondoPendiente: { backgroundColor: TOKENS.panelRaised, borderColor: TOKENS.ruleStrong },
  fondoIntacta: { backgroundColor: TOKENS.verde, borderColor: TOKENS.verde },
  fondoConsumo: { backgroundColor: TOKENS.amarilloRelleno, borderColor: TOKENS.amarilloRelleno },
  fondoSinAcceso: { backgroundColor: TOKENS.naranja, borderColor: TOKENS.naranja },
  fondoExtraviada: { backgroundColor: TOKENS.rojo, borderColor: TOKENS.rojo },
});

const FONDO: Record<ClaveFondo, object> = {
  pendiente: styles.fondoPendiente,
  instalacion: styles.fondoIntacta,
  SIN_ACTIVIDAD: styles.fondoIntacta,
  CON_CONSUMO: styles.fondoConsumo,
  SIN_ACCESO: styles.fondoSinAcceso,
  EXTRAVIADA: styles.fondoExtraviada,
};
