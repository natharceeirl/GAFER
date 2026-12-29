import React, { useMemo } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type {
  EstadoEstacionPlanilla,
  EstadoFisicoEstacion,
  ItemEstacionPlanilla,
  PorcentajeConsumo,
  TipoCeboDrt,
  TipoDispositivoElegible,
} from '@gafer/contracts';
import type { LoteConUso } from '../../model/lotes-inventario';
import { LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Button, Chip, ChipGroup, Field, OpcionChip, SelectorFecha, StatusBadge } from '../../../../shared/ui';
import { claveEstacion, erroresPorCampoEstacion, esTrampa, tipoDispositivoEnPlanilla } from '../../model/estaciones-drt';
import type { EstacionMapa } from '../../model/mapa-estaciones';
import { CampoDecimal } from './CampoDecimal';
import { ejemploObservacion } from './estaciones-ui';

/** Operaciones sobre una estación. El padre las entrega estables (no cambian entre renders). */
export interface AccionesEstacion {
  cambiarDato: <K extends keyof ItemEstacionPlanilla>(
    clave: string,
    campo: K,
    valor: ItemEstacionPlanilla[K],
  ) => void;
  /** Estado único de la estación: escribe estado, huboConsumo y porcentaje juntos. */
  cambiarEstado: (clave: string, estado: EstadoEstacionPlanilla) => void;
  cambiarPorcentaje: (clave: string, porcentaje: PorcentajeConsumo) => void;
  cambiarGramosBase: (clave: string, gramos: number) => void;
  cambiarEstadoFisico: (clave: string, estadoFisico: EstadoFisicoEstacion) => void;
  cambiarConsumo: (clave: string, gramos: number) => void;
  cambiarRepuesto: (clave: string, gramos: number) => void;
  cambiarNota: (clave: string, texto: string) => void;
  cambiarPlano: (est: ItemEstacionPlanilla, planoId: string | undefined) => void;
  /** GAF-102: elige el tipo de dispositivo (cebo raticida o una de las trampas) y deja coherente `tipoEstacion`. */
  cambiarTipoDispositivo: (clave: string, tipo: TipoDispositivoElegible) => void;
}

export interface PlanoOpcion {
  id: string;
  nombre: string;
}

/**
 * Cebo de la visita visto desde una estación de cebo (flujo unificado): mientras la estación lo siga, sus campos de
 * cebo, gramos, lote y vencimiento se muestran colapsados en una sola línea.
 */
export interface CeboVisitaEnTarjeta {
  /** "Bloque 10g · 20 g · Lote X · vence 05/2027". */
  resumen: string;
  /** La estación tiene un cebo propio: sus campos se muestran completos. */
  propio: boolean;
  /** Lotes del insumo raticida en el inventario descargado, cuándo se recibieron y la fecha del servicio. */
  lotes?: readonly LoteConUso[];
  lotesActualizadosEn?: string;
  fechaServicio?: string;
  /** Dato obligatorio que le falta al cebo de la visita ("la formulación") y cómo ir a completarlo. */
  falta?: string;
  onCompletar?: () => void;
  /** "Cambiar cebo de la estación": la estación deja de seguir el cebo de la visita. */
  onMarcarPropio: (clave: string) => void;
  /** "Usar cebo de la visita": la estación vuelve al valor por defecto. */
  onUsarVisita: (clave: string) => void;
}

export interface EstacionCardProps {
  est: EstacionMapa;
  /** Cantidad de estaciones de la planilla (para "Estación 12 de 40"). */
  total: number;
  /** Clave (plano y número) de la estación anterior y la siguiente dentro de su plano. */
  anteriorClave: string | null;
  siguienteClave: string | null;
  onSeleccionar: (clave: string) => void;
  bloqueada: boolean;
  /** Primera visita (instalación): no se evalúa consumo. */
  esPrimera: boolean;
  /** Datos que faltan en esta estación. */
  faltantes: number;
  /** Mensajes de lo que falta (solo después de intentar finalizar). */
  mensajes: readonly string[];
  opcionesCebo: readonly OpcionChip<TipoCeboDrt>[];
  planos: readonly PlanoOpcion[];
  planosDesactualizados: boolean;
  acciones: AccionesEstacion;
  /** Sin él (acta DRT anterior) cada estación de cebo muestra todos sus campos de cebo. */
  ceboVisita?: CeboVisitaEnTarjeta;
}

const opcionesEstado = (trampa: boolean): OpcionChip<EstadoEstacionPlanilla>[] => [
  { valor: 'SIN_ACTIVIDAD', etiqueta: trampa ? 'Sin captura' : 'Intacta (sin consumo)' },
  { valor: 'CON_CONSUMO', etiqueta: trampa ? 'Con captura' : 'Con consumo' },
  { valor: 'SIN_ACCESO', etiqueta: 'Sin acceso' },
  { valor: 'EXTRAVIADA', etiqueta: 'Extraviada' },
];
const OPCIONES_ESTADO_CEBO = opcionesEstado(false);
const OPCIONES_ESTADO_TRAMPA = opcionesEstado(true);

type PorcentajeTexto = '25' | '50' | '75' | '100';
const OPCIONES_PORCENTAJE: OpcionChip<PorcentajeTexto>[] = [
  { valor: '25', etiqueta: '25%' },
  { valor: '50', etiqueta: '50%' },
  { valor: '75', etiqueta: '75%' },
  { valor: '100', etiqueta: '100%' },
];

const OPCIONES_ESTADO_FISICO: OpcionChip<EstadoFisicoEstacion>[] = [
  { valor: 'BUENAS_CONDICIONES', etiqueta: 'Buenas condiciones' },
  { valor: 'MALAS_CONDICIONES', etiqueta: 'Malas condiciones' },
];

/** Los 4 tipos de dispositivo con el texto de la leyenda de GAFER ("Cebo raticida", "Trampa de goma", ...). */
const OPCIONES_TIPO_DISPOSITIVO: OpcionChip<TipoDispositivoElegible>[] = TIPOS_DISPOSITIVO.map((tipo) => ({
  valor: tipo,
  etiqueta: LEYENDA_TIPO_DISPOSITIVO[tipo].texto,
}));

function etiquetaObservacion(est: ItemEstacionPlanilla): string {
  if (est.estadoFisico === 'MALAS_CONDICIONES') return 'Detalle del daño físico (obligatorio)';
  if (est.estado === 'SIN_ACCESO') return 'Motivo de falta de acceso (obligatorio)';
  if (est.estado === 'EXTRAVIADA') return 'Detalle del extravío (obligatorio)';
  return 'Observación';
}

/** Editor de UNA estación (la elegida en el tablero), con navegación a la anterior y a la siguiente. */
export const EstacionCard = React.memo(function EstacionCard({
  est,
  total,
  anteriorClave,
  siguienteClave,
  onSeleccionar,
  bloqueada,
  esPrimera,
  faltantes,
  mensajes,
  opcionesCebo,
  planos,
  planosDesactualizados,
  acciones,
  ceboVisita,
}: EstacionCardProps) {
  const n = est.numero;
  const clave = claveEstacion(est);
  const opcionesPlano = useMemo<OpcionChip<string>[]>(
    () => planos.map((p) => ({ valor: p.id, etiqueta: p.nombre })),
    [planos],
  );
  // GAF-102: el tipo de dispositivo decide qué datos se piden (una trampa registra captura, no consumo de cebo).
  const tipoDispositivo = tipoDispositivoEnPlanilla(est);
  const trampa = esTrampa(est);
  const consumo = est.estado === 'CON_CONSUMO' && !trampa;
  const pedirObservacion =
    est.estadoFisico === 'MALAS_CONDICIONES' ||
    est.estado === 'SIN_ACCESO' ||
    est.estado === 'EXTRAVIADA' ||
    Boolean(est.observaciones);
  const estiloInput = bloqueada ? INPUT_BLOQUEADO : styles.input;

  const erroresCampos = useMemo(
    () => (mensajes.length > 0 ? erroresPorCampoEstacion(est, esPrimera) : {}),
    [mensajes.length, est, esPrimera],
  );

  return (
    <View testID={`estacion-card-${n}`} style={styles.tarjeta}>
      <View style={styles.cabecera}>
        <Text style={styles.titulo} accessibilityRole="header">
          Estación {n} de {total}
        </Text>
        <StatusBadge
          testID={`estacion-estado-${n}`}
          tono={faltantes === 0 ? 'ok' : 'espera'}
          texto={faltantes === 0 ? 'Completa' : faltantes === 1 ? 'Falta 1 dato' : `Faltan ${faltantes > 99 ? '99+' : faltantes} datos`}
        />
      </View>

      {mensajes.map((m) => (
        <Text key={`falta-${n}-${m}`} style={styles.textoError}>
          • {m}
        </Text>
      ))}

      <Field etiqueta="Tipo de dispositivo">
        <ChipGroup
          opciones={OPCIONES_TIPO_DISPOSITIVO}
          valor={tipoDispositivo}
          onCambio={(tipo) => acciones.cambiarTipoDispositivo(clave, tipo)}
          accesibleEtiqueta="Tipo de dispositivo"
          testIDPrefix={`chip-estacion-dispositivo-${n}`}
          deshabilitado={bloqueada}
        />
      </Field>
      {tipoDispositivo === undefined ? (
        <Text testID={`pista-dispositivo-sin-especificar-${n}`} style={styles.pista}>
          Registrada como trampa sin especificar: elija el tipo de trampa.
        </Text>
      ) : null}

      {!esPrimera ? (
        <View>
          <Field etiqueta="Estado de la estación" error={erroresCampos.estado}>
            <ChipGroup
              opciones={trampa ? OPCIONES_ESTADO_TRAMPA : OPCIONES_ESTADO_CEBO}
              valor={est.estado}
              onCambio={(estado) => acciones.cambiarEstado(clave, estado)}
              accesibleEtiqueta="Estado de la estación"
              testIDPrefix="chip-estado-estacion"
              deshabilitado={bloqueada}
            />
          </Field>
          {consumo ? (
            <View style={styles.panelConsumo}>
              <Field etiqueta="Porcentaje de consumo" error={erroresCampos.porcentajeConsumo}>
                <ChipGroup
                  opciones={OPCIONES_PORCENTAJE}
                  valor={String(est.porcentajeConsumo ?? 0) as PorcentajeTexto}
                  onCambio={(p) => acciones.cambiarPorcentaje(clave, Number(p) as PorcentajeConsumo)}
                  accesibleEtiqueta="Porcentaje de consumo"
                  testIDPrefix={`chip-porcentaje-estacion-${n}`}
                  deshabilitado={bloqueada}
                />
              </Field>
              <View style={styles.fila}>
                <View style={styles.columna}>
                  <Field etiqueta="Consumo (gramos)">
                    <CampoDecimal
                      testID={`input-consumo-estacion-${n}`}
                      style={estiloInput}
                      editable={!bloqueada}
                      valor={est.consumoGramos}
                      vacioComo={0}
                      placeholder="Ej. 10"
                      placeholderTextColor={TOKENS.placeholder}
                      onCambio={(g) => acciones.cambiarConsumo(clave, g ?? 0)}
                    />
                  </Field>
                </View>
                <View style={styles.columna}>
                  <Field etiqueta="Repuesto (gramos)">
                    <CampoDecimal
                      testID={`input-repuesto-estacion-${n}`}
                      style={estiloInput}
                      editable={!bloqueada}
                      valor={est.cantidadReposicion ?? est.repuestoGramos}
                      vacioComo={0}
                      placeholder="Ej. 10"
                      placeholderTextColor={TOKENS.placeholder}
                      onCambio={(g) => acciones.cambiarRepuesto(clave, g ?? 0)}
                    />
                  </Field>
                </View>
              </View>
              <Text style={styles.calculo}>
                Consumo: {est.consumoGramos ?? 0} g ({est.porcentajeConsumo ?? 0}%) · Reposición:{' '}
                {est.cantidadReposicion ?? est.repuestoGramos ?? 0} g
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.bannerInstalacion}>
          <Text style={styles.bannerInstalacionTexto}>
            {trampa
              ? 'Instalación inicial: trampa colocada. No se evalúa captura.'
              : 'Instalación inicial: cebo instalado al 100%. No se evalúa consumo.'}
          </Text>
        </View>
      )}

      {!trampa && ceboVisita && !ceboVisita.propio ? (
        <View testID={`cebo-visita-estacion-${n}`} style={styles.ceboVisita}>
          <Text style={styles.ceboVisitaTexto}>Cebo de la visita: {ceboVisita.resumen}</Text>
          {erroresCampos.tipoCebo || erroresCampos.cantidadGramos || erroresCampos.lote || erroresCampos.vencimiento ? (
            <Text style={styles.textoError}>Complete el cebo de la visita (paso Cebo de la visita).</Text>
          ) : null}
          <Button
            testID={`boton-cambiar-cebo-${n}`}
            titulo="Cambiar cebo de la estación"
            variante="secundario"
            deshabilitado={bloqueada}
            accessibilityLabel={`Cambiar cebo de la estación ${n}`}
            onPress={() => ceboVisita.onMarcarPropio(clave)}
          />
        </View>
      ) : (
        <View>
        <Field etiqueta={trampa ? 'Atrayente (opcional)' : 'Formulación de cebo'} error={erroresCampos.tipoCebo}>
          <ChipGroup
            opciones={opcionesCebo as OpcionChip<TipoCeboDrt>[]}
            valor={est.tipoCebo as TipoCeboDrt | undefined}
            // En una trampa el atrayente es opcional: elegir de nuevo el mismo lo quita.
            onCambio={(tc) => acciones.cambiarDato(clave, 'tipoCebo', trampa && est.tipoCebo === tc ? undefined : tc)}
            accesibleEtiqueta={trampa ? 'Atrayente de la trampa' : 'Formulación de cebo'}
            testIDPrefix={`chip-cebo-estacion-${n}`}
            deshabilitado={bloqueada}
          />
        </Field>
        {trampa ? null : (
          <View>
            <View style={styles.fila}>
              <View style={styles.columna}>
                <Field etiqueta="Gramos base" error={erroresCampos.cantidadGramos}>
                  <CampoDecimal
                    testID={`input-gramos-base-estacion-${n}`}
                    style={estiloInput}
                    editable={!bloqueada}
                    valor={est.cantidadGramos}
                    vacioComo={0}
                    placeholder="Ej. 20"
                    placeholderTextColor={TOKENS.placeholder}
                    onCambio={(g) => acciones.cambiarGramosBase(clave, g ?? 0)}
                  />
                </Field>
              </View>
              <View style={styles.columna}>
                <Field etiqueta="Lote" error={erroresCampos.lote}>
                  <TextInput
                    testID={`input-lote-estacion-${n}`}
                    style={estiloInput}
                    editable={!bloqueada}
                    value={est.lote || ''}
                    placeholder="Ej. L-2026-01"
                    placeholderTextColor={TOKENS.placeholder}
                    onChangeText={(t) => acciones.cambiarDato(clave, 'lote', t)}
                  />
                </Field>
              </View>
            </View>
            <SelectorFecha
              testID={`selector-vencimiento-${n}`}
              label="Vencimiento del cebo"
              valor={est.vencimiento}
              error={erroresCampos.vencimiento}
              mostrarHoy={false}
              deshabilitado={bloqueada}
              onCambio={(f) => acciones.cambiarDato(clave, 'vencimiento', f)}
              onQuitar={() => acciones.cambiarDato(clave, 'vencimiento', undefined)}
            />
          </View>
        )}
  
          {!trampa && ceboVisita ? (
            <Chip
              testID={`boton-usar-cebo-visita-${n}`}
              etiqueta="Usar cebo de la visita"
              descripcion={ceboVisita.resumen}
              rol="button"
              deshabilitado={bloqueada}
              accesibleEtiqueta={`Usar cebo de la visita en la estación ${n}. ${ceboVisita.resumen}`}
              onPress={() => ceboVisita.onUsarVisita(clave)}
              style={styles.opcionAncha}
            />
          ) : null}
        </View>
      )}

      <Field etiqueta="Estado físico de la estación" error={erroresCampos.estadoFisico}>
        <ChipGroup
          opciones={OPCIONES_ESTADO_FISICO}
          valor={est.estadoFisico}
          onCambio={(ef) => acciones.cambiarEstadoFisico(clave, ef)}
          accesibleEtiqueta="Estado físico de la estación"
          testIDPrefix={`chip-estado-fisico-estacion-${n}`}
          deshabilitado={bloqueada}
        />
      </Field>

      {opcionesPlano.length > 0 ? (
        <Field etiqueta={`Plano${planosDesactualizados ? ' (lista guardada, sin conexión)' : ''}`}>
          <ChipGroup
            opciones={opcionesPlano}
            valor={est.planoId}
            // Elegir de nuevo el mismo plano lo quita: la estación puede quedar sin plano.
            onCambio={(id) => acciones.cambiarPlano(est, est.planoId === id ? undefined : id)}
            accesibleEtiqueta="Plano de la estación"
            testIDPrefix={`chip-estacion-plano-${n}`}
            deshabilitado={bloqueada}
          />
        </Field>
      ) : null}

      {est.posicionEnImagen && est.planoId ? (
        <Text style={styles.pista}>
          {(est as EstacionMapa).reubicada ? 'Ubicación en el plano: movida en esta visita.' : 'Ubicación en el plano registrada.'}
        </Text>
      ) : opcionesPlano.length > 0 ? (
        <Text style={styles.pista}>Ubique la estación tocando el plano en la vista "Plano".</Text>
      ) : null}

      <Chip
        testID={`toggle-estacion-retirada-${n}`}
        etiqueta={est.retirada ? 'Estación retirada en esta visita' : 'Marcar como retirada'}
        rol="checkbox"
        seleccionado={!!est.retirada}
        relleno={TOKENS.naranja}
        deshabilitado={bloqueada}
        accesibleEtiqueta="Estación retirada en esta visita"
        onPress={() => acciones.cambiarDato(clave, 'retirada', !est.retirada)}
        style={styles.opcionAncha}
      />

      {pedirObservacion ? (
        <Field etiqueta={etiquetaObservacion(est)}>
          <TextInput
            testID={`input-observacion-estacion-${n}`}
            style={estiloInput}
            editable={!bloqueada}
            value={est.observaciones || ''}
            placeholder={ejemploObservacion(est)}
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={(t) => acciones.cambiarNota(clave, t)}
          />
        </Field>
      ) : null}

      <View style={styles.navegacion}>
        <Button
          testID="boton-estacion-anterior"
          titulo="Estación anterior"
          icono="anterior"
          variante="secundario"
          deshabilitado={anteriorClave === null}
          onPress={() => (anteriorClave !== null ? onSeleccionar(anteriorClave) : undefined)}
          style={styles.botonNav}
        />
        <Button
          testID="boton-estacion-siguiente"
          titulo="Estación siguiente"
          icono="siguiente"
          iconoAlFinal
          variante="secundario"
          deshabilitado={siguienteClave === null}
          onPress={() => (siguienteClave !== null ? onSeleccionar(siguienteClave) : undefined)}
          style={styles.botonNav}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
  },
  cabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  titulo: {
    ...fuente('700'),
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.ink,
  },
  textoError: {
    ...fuente('700'),
    color: TOKENS.rojo,
    fontSize: TOKENS.fs.etiqueta,
    marginTop: TOKENS.esp.xs,
  },
  panelConsumo: {
    backgroundColor: TOKENS.naranjaInk,
    borderWidth: 1,
    borderColor: TOKENS.naranja,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  calculo: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.naranja,
    marginBottom: TOKENS.esp.sm,
  },
  fila: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  columna: {
    flex: 1,
  },
  input: {
    ...fuente('400'),
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  inputBloqueado: {
    backgroundColor: TOKENS.panel,
    color: TOKENS.inkFaint,
  },
  pista: {
    ...fuente('400'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.sm,
  },
  bannerInstalacion: {
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  bannerInstalacionTexto: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.verde,
  },
  ceboVisita: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
    gap: TOKENS.esp.xs,
  },
  ceboVisitaTexto: {
    ...fuente('700'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  opcionAncha: {
    alignSelf: 'stretch',
    marginVertical: TOKENS.esp.sm,
  },
  botonNav: {
    flex: 1,
    paddingHorizontal: TOKENS.esp.sm,
  },
  navegacion: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
    marginTop: TOKENS.esp.md,
  },
});

const INPUT_BLOQUEADO = [styles.input, styles.inputBloqueado];
