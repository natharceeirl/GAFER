import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import type { ItemEstacionPlanilla } from '@gafer/contracts';
import { ChipGroup, Icono, estiloFilaIcono } from '../../../../../shared/ui';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { AccionesEstacion, EstacionCard, PlanoOpcion } from '../EstacionCard';
import { TableroEstaciones } from '../TableroEstaciones';
import { MapaPlanoPanel, type MapaPlanoPanelProps } from '../MapaPlanoPanel';
import { claveEstacion } from '../../../model/estaciones-drt';
import type { EstacionMapa } from '../../../model/mapa-estaciones';
import type { ResumenEstaciones } from '../estaciones-ui';
import {
  CantidadTexto,
  OPCIONES_CANTIDAD,
  useOpcionesCebo,
  pasosDrtStyles as styles,
} from './constantes';

export interface PasoEstacionesDrtProps {
  primeraVisita: boolean;
  estaciones: readonly ItemEstacionPlanilla[];
  bloqueada: boolean;
  estacionSeleccionada: string | null;
  estacionActiva: ItemEstacionPlanilla | null;
  vecinas: { anterior: string | null; siguiente: string | null };
  faltantesPorEstacion: ReadonlyMap<string, number>;
  mensajesEstacionActiva: readonly string[];
  resumenEstaciones: ResumenEstaciones;
  planos: readonly PlanoOpcion[];
  planosDesactualizados: boolean;
  cantidadAgregar: number;
  /** Mapa Murino del proyecto; sin él solo existe la vista Lista. */
  mapa?: Omit<MapaPlanoPanelProps, 'estaciones' | 'bloqueada' | 'estacionSeleccionada' | 'onSeleccionarEstacion'>;
  accionesEstacion: AccionesEstacion;
  /**
   * Cebo de la visita (flujo unificado): las estaciones de cebo lo muestran colapsado. Sin él (acta DRT anterior)
   * cada estación pide su cebo completo.
   */
  ceboVisita?: {
    resumen: string;
    propias: readonly string[];
    coincide: (est: ItemEstacionPlanilla) => boolean;
    onMarcarPropio: (clave: string) => void;
    onUsarVisita: (clave: string) => void;
  };
  /** Solo en el acta DRT anterior: en el flujo unificado la primera visita se deriva de la Actividad. */
  onTogglePrimeraVisita?: (esPrimera: boolean) => void;
  onSeleccionarEstacion: (clave: string) => void;
  onCambiarCantidadAgregar: (cantidad: number) => void;
  onAgregarEstaciones: (cantidad: number) => void;
  /** Solo en el acta DRT anterior; el flujo unificado usa el cebo de la visita. */
  onCopiarCeboATodas?: () => void;
  onLayoutCuerpo: (y: number) => void;
  onLayoutTarjeta: (y: number) => void;
}

export const PasoEstacionesDrt: React.FC<PasoEstacionesDrtProps> = ({
  primeraVisita,
  estaciones,
  bloqueada,
  estacionSeleccionada,
  estacionActiva,
  vecinas,
  faltantesPorEstacion,
  mensajesEstacionActiva,
  resumenEstaciones,
  planos,
  planosDesactualizados,
  cantidadAgregar,
  mapa,
  accionesEstacion,
  ceboVisita,
  onTogglePrimeraVisita,
  onSeleccionarEstacion,
  onCambiarCantidadAgregar,
  onAgregarEstaciones,
  onCopiarCeboATodas,
  onLayoutCuerpo,
  onLayoutTarjeta,
}) => {
  const opcionesCebo = useOpcionesCebo();
  const [modoElegido, setModoElegido] = useState<'lista' | 'plano' | null>(null);
  const modo = !mapa ? 'lista' : (modoElegido ?? (mapa.planos.length > 0 ? 'plano' : 'lista'));
  return (
  <View
    style={styles.pasoCuerpo}
    onLayout={(e) => {
      onLayoutCuerpo(e.nativeEvent.layout.y);
    }}
  >
    {/* Selector de Primera Visita (solo acta DRT anterior): en el flujo unificado la deriva la Actividad */}
    {onTogglePrimeraVisita || primeraVisita ? (
    <View style={styles.contenedorPrimeraVisita}>
      {onTogglePrimeraVisita ? (
      <View style={styles.filaPrimeraVisita}>
        <Text style={styles.etiquetaPrimeraVisita}>Tipo de visita:</Text>
        <View style={styles.chipsContenedorCompacto}>
          <TouchableOpacity
            testID="chip-primera-visita-false"
            disabled={bloqueada}
            accessibilityRole="radio"
            accessibilityState={{ selected: !primeraVisita, disabled: bloqueada }}
            style={[
              styles.chipCompacto,
              !primeraVisita && styles.chipCompactoActivoVerde,
              bloqueada && styles.controlBloqueado,
            ]}
            onPress={() => onTogglePrimeraVisita?.(false)}
          >
            <Text
              style={[
                styles.chipCompactoTexto,
                !primeraVisita && styles.chipCompactoTextoActivo,
              ]}
            >
              Monitoreo / regular
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="chip-primera-visita-true"
            disabled={bloqueada}
            accessibilityRole="radio"
            accessibilityState={{ selected: primeraVisita, disabled: bloqueada }}
            style={[
              styles.chipCompacto,
              primeraVisita && styles.chipCompactoActivoVerde,
              bloqueada && styles.controlBloqueado,
            ]}
            onPress={() => onTogglePrimeraVisita?.(true)}
          >
            <Text
              style={[
                styles.chipCompactoTexto,
                primeraVisita && styles.chipCompactoTextoActivo,
              ]}
            >
              Primera visita (instalación)
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      ) : null}

      {primeraVisita ? (
        <View style={styles.bannerPrimeraVisita}>
          <Text style={styles.bannerPrimeraVisitaTexto}>
            {ceboVisita
              ? 'Visita de instalación: cada estación de cebo nueva usa el cebo de la visita. Solo falta el estado físico. No se evalúa consumo.'
              : 'Modo instalación inicial: se instalan estaciones y se registra cebo, lote, vencimiento y estado físico. No se evalúa consumo.'}
          </Text>
        </View>
      ) : null}
    </View>
    ) : null}

    {mapa ? (
      <View style={styles.filaPrimeraVisita} accessibilityRole="tablist">
        {(['lista', 'plano'] as const).map((m) => (
          <TouchableOpacity
            key={m}
            testID={`vista-estaciones-${m}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: modo === m }}
            style={[styles.chipCompacto, modo === m && styles.chipCompactoActivoVerde]}
            onPress={() => setModoElegido(m)}
          >
            <Text style={[styles.chipCompactoTexto, modo === m && styles.chipCompactoTextoActivo]}>
              {m === 'lista' ? 'Lista' : 'Plano'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    ) : null}

    {mapa && modo === 'plano' ? (
      <MapaPlanoPanel
        {...mapa}
        planoInicialId={mapa.planoInicialId ?? estacionActiva?.planoId}
        estaciones={estaciones as readonly EstacionMapa[]}
        bloqueada={bloqueada}
        estacionSeleccionada={estacionSeleccionada}
        onSeleccionarEstacion={onSeleccionarEstacion}
      />
    ) : null}

    {/* Tablero: una casilla por estación; la elegida se edita debajo */}
    {modo === 'lista' && estaciones.length > 0 ? (
      <TableroEstaciones
        estaciones={estaciones}
        faltantesPorEstacion={faltantesPorEstacion}
        seleccionada={estacionSeleccionada}
        primeraVisita={primeraVisita}
        resumen={resumenEstaciones}
        onSeleccionar={onSeleccionarEstacion}
      />
    ) : null}

    {estacionActiva ? (
      <View
        onLayout={(e) => {
          onLayoutTarjeta(e.nativeEvent.layout.y);
        }}
      >
        <EstacionCard
          est={estacionActiva as EstacionMapa}
          total={estaciones.length}
          anteriorClave={vecinas.anterior}
          siguienteClave={vecinas.siguiente}
          onSeleccionar={onSeleccionarEstacion}
          bloqueada={bloqueada}
          esPrimera={primeraVisita || !!estacionActiva.esInstalacion}
          faltantes={faltantesPorEstacion.get(claveEstacion(estacionActiva)) ?? 0}
          mensajes={mensajesEstacionActiva}
          opcionesCebo={opcionesCebo}
          planos={planos}
          planosDesactualizados={planosDesactualizados}
          acciones={accionesEstacion}
          ceboVisita={
            ceboVisita
              ? {
                  resumen: ceboVisita.resumen,
                  onMarcarPropio: ceboVisita.onMarcarPropio,
                  onUsarVisita: ceboVisita.onUsarVisita,
                  propio: !ceboVisita.coincide(estacionActiva) || ceboVisita.propias.includes(claveEstacion(estacionActiva)),
                }
              : undefined
          }
        />
      </View>
    ) : null}

    <View style={styles.panelAgregarEstaciones}>
      <Text style={styles.agregarEstacionesTitulo}>¿Cuántas estaciones desea agregar?</Text>
      <View style={styles.agregarEstacionesFila}>
        <ChipGroup
          opciones={OPCIONES_CANTIDAD}
          valor={String(cantidadAgregar) as CantidadTexto}
          onCambio={(c) => onCambiarCantidadAgregar(Number(c))}
          accesibleEtiqueta="Cantidad de estaciones a agregar"
          testIDPrefix="cantidad-agregar"
          deshabilitado={bloqueada}
        />
      </View>
      <TouchableOpacity
        testID="boton-agregar-estacion-1"
        disabled={bloqueada}
        accessibilityRole="button"
        style={[styles.botonAgregarEstacionGrande, bloqueada && styles.controlBloqueado]}
        onPress={() => onAgregarEstaciones(cantidadAgregar)}
      >
        <View style={estiloFilaIcono}>
          <Icono nombre="mas" color={TOKENS.marcaInk} />
          <Text style={styles.textoBotonAgregarGrande}>
            Agregar {cantidadAgregar === 1 ? '1 estación' : `${cantidadAgregar} estaciones`}
          </Text>
        </View>
      </TouchableOpacity>
      {estaciones.length > 0 && onCopiarCeboATodas ? (
        <View>
          <TouchableOpacity
            testID="boton-replicar-cebo"
            disabled={bloqueada}
            accessibilityRole="button"
            accessibilityLabel="Replicar cebo, lote y vencimiento de la primera estación de cebo a las demás"
            style={[styles.botonCopiarCebo, bloqueada && styles.controlBloqueado]}
            onPress={onCopiarCeboATodas}
          >
            <Text style={styles.textoBotonCopiarCebo}>
              Replicar cebo, lote y vencimiento a las demás
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  </View>
  );
};
