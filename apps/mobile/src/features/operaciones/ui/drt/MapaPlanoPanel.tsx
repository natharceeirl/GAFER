import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO } from '@gafer/contracts';
import type { TipoDispositivoElegible } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { ChipGroup, type OpcionChip } from '../../../../shared/ui';
import type { OrigenImagenPlano } from '../../model/captura-plano';
import { claveEstacion } from '../../model/estaciones-drt';
import {
  construirMarcadores,
  estacionesServidorFaltantes,
  siguienteNumeroLibre,
  type EstacionMapa,
  type EstacionServidor,
} from '../../model/mapa-estaciones';
import type { DatosPlanoMapa, PlanoMapa } from '../../model/mapa-murino.service';
import type { PuntoNormalizado } from '../../model/mapa-geometria';
import { contornoDelPlano, estadoImagenPlano, marcoDelPlano } from '../../model/mapa-marco';
import { MapaPlanoCanvas } from './MapaPlanoCanvas';
import { textoEstadoImagen } from './texto-imagen-plano';
import { AvisoPlanoRechazado, TEXTO_PLANO_RECHAZADO } from './AvisoPlanoRechazado';

export const TEXTO_PLANO_VACIO = 'Toma una foto del plano del local para ubicar las estaciones';
export const TEXTO_PLANO_PENDIENTE = 'Plano pendiente de subir';

/** Sin señal basta decir que está pendiente (la barra superior ya avisa); solo un motivo distinto se muestra. */
export function textoPlanoPendiente(ultimoError: string | null | undefined): string {
  return ultimoError && !/^No se pudo conectar/.test(ultimoError)
    ? `${TEXTO_PLANO_PENDIENTE} (se reintentará: ${ultimoError})`
    : TEXTO_PLANO_PENDIENTE;
}
export { TEXTO_PLANO_RECHAZADO };

type Temporizador = number;

const SIN_ESTACIONES: EstacionServidor[] = [];

export interface MapaPlanoPanelProps {
  planos: readonly PlanoMapa[];
  datos: Record<string, DatosPlanoMapa | undefined>;
  cargandoDatos: boolean;
  errorPlano: string | null;
  estaciones: readonly EstacionMapa[];
  bloqueada: boolean;
  /** Clave (plano y número) de la estación elegida. */
  estacionSeleccionada: string | null;
  /** Plano elegido al abrir (por ejemplo el de la estación activa); si no, el primero. */
  planoInicialId?: string;
  onCargarDatos: (plano: PlanoMapa) => void;
  onCrearPlano: (nombre: string, origen: OrigenImagenPlano) => Promise<PlanoMapa | null>;
  onSeleccionarEstacion: (clave: string) => void;
  onUbicar: (clave: string, planoId: string, posicion: PuntoNormalizado, servidor: readonly EstacionServidor[]) => void;
  onCrearEstacion: (datos: { numero: number; tipoDispositivo: TipoDispositivoElegible; planoId: string; posicion: PuntoNormalizado }) => void;
  onVincular: (planoId: string, estaciones: readonly EstacionServidor[]) => void;
  /** Plano rechazado por el servidor: lo renombra y vuelve a la cola. Sin él solo se muestra el motivo. */
  onReintentarPlano?: (planoId: string, nombre: string) => Promise<void>;
}

const OPCIONES_TIPO: OpcionChip<TipoDispositivoElegible>[] = TIPOS_DISPOSITIVO.map((tipo) => ({
  valor: tipo,
  etiqueta: LEYENDA_TIPO_DISPOSITIVO[tipo].texto,
}));

interface Deshacer {
  numero: number;
  planoId: string;
  anterior: PuntoNormalizado;
}

export const MapaPlanoPanel: React.FC<MapaPlanoPanelProps> = ({
  planos,
  datos,
  cargandoDatos,
  errorPlano,
  estaciones,
  bloqueada,
  estacionSeleccionada,
  planoInicialId,
  onCargarDatos,
  onCrearPlano,
  onSeleccionarEstacion,
  onUbicar,
  onCrearEstacion,
  onVincular,
  onReintentarPlano,
}) => {
  const [planoId, setPlanoId] = useState<string | undefined>(planoInicialId);
  const [formAbierto, setFormAbierto] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState('');
  const [creando, setCreando] = useState(false);
  const [posicionNueva, setPosicionNueva] = useState<PuntoNormalizado | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [deshacer, setDeshacer] = useState<Deshacer | null>(null);
  const temporizador = useRef<Temporizador | null>(null);

  const plano = planos.find((p) => p.id === planoId) ?? planos[0];
  const planoActivoId = plano?.id;
  const datosPlano = planoActivoId ? datos[planoActivoId] : undefined;
  const servidor = datosPlano?.estaciones ?? SIN_ESTACIONES;

  useEffect(() => {
    if (plano) onCargarDatos(plano);
    // Solo al cambiar de plano (o cuando aparece su versión del servidor).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planoActivoId, plano?.servidor?.imagen?.version, plano?.pendiente]);

  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );

  const { marcadores, sinUbicar } = useMemo(
    () => (planoActivoId ? construirMarcadores(planoActivoId, estaciones, servidor) : { marcadores: [], sinUbicar: [] }),
    [planoActivoId, estaciones, servidor],
  );
  const faltantes = planoActivoId ? estacionesServidorFaltantes(planoActivoId, estaciones, servidor) : [];

  const mostrarAviso = (texto: string, d: Deshacer | null) => {
    if (temporizador.current) clearTimeout(temporizador.current);
    setAviso(texto);
    setDeshacer(d);
    temporizador.current = setTimeout(() => {
      setAviso(null);
      setDeshacer(null);
    }, 8000);
  };

  const claveEnPlano = (numero: number) => claveEstacion({ planoId: planoActivoId, numero });
  const enBorrador = (numero: number) => estaciones.some((e) => claveEstacion(e) === claveEnPlano(numero));
  // El lienzo dibuja por número: solo cuenta la elegida si es de este plano.
  const numeroSeleccionado =
    planoActivoId && estacionSeleccionada?.startsWith(`${planoActivoId}#`)
      ? Number(estacionSeleccionada.slice(planoActivoId.length + 1))
      : null;

  const tocarEstacion = (numero: number) => {
    if (!planoActivoId) return;
    setPosicionNueva(null);
    if (!enBorrador(numero)) {
      const s = servidor.find((x) => x.numero === numero);
      if (s && !bloqueada) onVincular(planoActivoId, [s]);
    }
    onSeleccionarEstacion(claveEnPlano(numero));
  };

  const tocarVacio = (pos: PuntoNormalizado) => {
    if (!planoActivoId || bloqueada) return;
    const siguiente = sinUbicar[0];
    if (siguiente !== undefined) {
      const sinLugar = estaciones.find((e) => e.numero === siguiente && (!e.planoId || e.planoId === planoActivoId));
      onUbicar(sinLugar ? claveEstacion(sinLugar) : claveEnPlano(siguiente), planoActivoId, pos, servidor);
      onSeleccionarEstacion(claveEnPlano(siguiente));
      return;
    }
    setPosicionNueva(pos);
  };

  const moverEstacion = (numero: number, pos: PuntoNormalizado) => {
    if (!planoActivoId || bloqueada) return;
    const previo = marcadores.find((m) => m.numero === numero);
    if (!previo) return;
    if (!enBorrador(numero)) {
      const s = servidor.find((x) => x.numero === numero);
      if (s) onVincular(planoActivoId, [s]);
    }
    onUbicar(claveEnPlano(numero), planoActivoId, pos, servidor);
    mostrarAviso(`Estación ${numero} movida.`, { numero, planoId: planoActivoId, anterior: previo.posicion });
  };

  const deshacerMovimiento = () => {
    if (!deshacer) return;
    onUbicar(claveEstacion({ planoId: deshacer.planoId, numero: deshacer.numero }), deshacer.planoId, deshacer.anterior, servidor);
    mostrarAviso(`Estación ${deshacer.numero} vuelve a su lugar.`, null);
  };

  const crearEstacionNueva = (tipo: TipoDispositivoElegible) => {
    if (!planoActivoId || !posicionNueva) return;
    const numero = siguienteNumeroLibre(estaciones, servidor, planoActivoId);
    if (numero === null) {
      mostrarAviso('El plano ya tiene 100 estaciones.', null);
      setPosicionNueva(null);
      return;
    }
    onCrearEstacion({ numero, tipoDispositivo: tipo, planoId: planoActivoId, posicion: posicionNueva });
    setPosicionNueva(null);
  };

  const crear = async (origen: OrigenImagenPlano) => {
    if (creando) return;
    setCreando(true);
    try {
      const nuevo = await onCrearPlano(nombreNuevo, origen);
      if (nuevo) {
        setPlanoId(nuevo.id);
        setNombreNuevo('');
        setFormAbierto(false);
      }
    } finally {
      setCreando(false);
    }
  };

  const opcionesPlano: OpcionChip<string>[] = planos.map((p) => ({
    valor: p.id,
    etiqueta: p.pendiente ? `${p.nombre} (pendiente)` : p.nombre,
  }));
  const mostrarFormulario = !bloqueada && (planos.length === 0 || formAbierto);
  const siguienteSinUbicar = sinUbicar[0];

  return (
    <View testID="mapa-panel" style={styles.panel}>
      {planos.length > 0 ? (
        <View>
          <ChipGroup
            opciones={opcionesPlano}
            valor={planoActivoId}
            onCambio={(id) => {
              setPlanoId(id);
              setPosicionNueva(null);
            }}
            accesibleEtiqueta="Plano del local"
            testIDPrefix="mapa-plano"
          />
          {!bloqueada && !formAbierto ? (
            <Pressable
              testID="mapa-nuevo-plano"
              accessibilityRole="button"
              style={styles.botonSecundario}
              onPress={() => setFormAbierto(true)}
            >
              <Text style={styles.botonSecundarioTexto}>Nuevo plano</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {planos.length === 0 ? (
        <Text testID="mapa-vacio" style={styles.textoVacio}>
          {TEXTO_PLANO_VACIO}
        </Text>
      ) : null}

      {mostrarFormulario ? (
        <View testID="mapa-form-plano" style={styles.formulario}>
          <Text style={styles.etiqueta}>Nombre del plano (por ejemplo, Almacén)</Text>
          <TextInput
            testID="mapa-nombre-plano"
            style={styles.input}
            value={nombreNuevo}
            maxLength={100}
            placeholder="Ej. Almacén"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={setNombreNuevo}
          />
          <View style={styles.fila}>
            <Pressable
              testID="mapa-plano-camara"
              accessibilityRole="button"
              disabled={creando || !nombreNuevo.trim()}
              style={[styles.botonPrimario, (creando || !nombreNuevo.trim()) && styles.inactivo]}
              onPress={() => void crear('camara')}
            >
              <Text style={styles.botonPrimarioTexto}>Cámara</Text>
            </Pressable>
            <Pressable
              testID="mapa-plano-galeria"
              accessibilityRole="button"
              disabled={creando || !nombreNuevo.trim()}
              style={[styles.botonPrimario, (creando || !nombreNuevo.trim()) && styles.inactivo]}
              onPress={() => void crear('galeria')}
            >
              <Text style={styles.botonPrimarioTexto}>Galería</Text>
            </Pressable>
          </View>
          {planos.length > 0 ? (
            <Pressable accessibilityRole="button" style={styles.botonSecundario} onPress={() => setFormAbierto(false)}>
              <Text style={styles.botonSecundarioTexto}>Cancelar</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {errorPlano ? (
        <Text testID="mapa-error" style={styles.textoError}>
          {errorPlano}
        </Text>
      ) : null}

      {plano ? (
        <View>
          <AvisoPlanoRechazado plano={plano} onReintentar={onReintentarPlano} />
          {plano.pendiente ? (
            <Text testID="mapa-plano-pendiente" style={styles.textoPendiente}>
              {textoPlanoPendiente(plano.local?.ultimoError)}
            </Text>
          ) : null}
          {datosPlano?.desactualizado ? (
            <Text style={styles.nota}>Colores de la última visita guardada en el teléfono.</Text>
          ) : null}

          {datosPlano && textoEstadoImagen(estadoImagenPlano(plano, datosPlano, cargandoDatos)) ? (
            <Text testID="mapa-sin-imagen" style={styles.textoPendiente}>
              {textoEstadoImagen(estadoImagenPlano(plano, datosPlano, cargandoDatos))}
            </Text>
          ) : null}

          <MapaPlanoCanvas
            imagenUri={datosPlano?.imagenUri ?? null}
            marco={marcoDelPlano(plano, datosPlano)}
            contorno={contornoDelPlano(plano)}
            marcadores={marcadores}
            seleccionada={numeroSeleccionado}
            soloLectura={bloqueada}
            onTocarEstacion={tocarEstacion}
            onTocarVacio={tocarVacio}
            onMoverEstacion={moverEstacion}
          />

          <Text testID="mapa-resumen" style={styles.nota}>
            {marcadores.length === 1 ? '1 estación en el plano' : `${marcadores.length} estaciones en el plano`}
          </Text>

          {!bloqueada ? (
            <Text testID="mapa-ayuda" style={styles.nota}>
              {siguienteSinUbicar !== undefined
                ? `Toque el plano para ubicar la estación ${siguienteSinUbicar}.`
                : 'Toque el plano para agregar una estación; mantenga pulsada una estación y arrástrela para moverla.'}
            </Text>
          ) : null}

          {sinUbicar.length > 0 ? (
            <Text testID="mapa-sin-ubicar" style={styles.nota}>
              Por ubicar: {sinUbicar.join(', ')}
            </Text>
          ) : null}

          {!bloqueada && faltantes.length > 0 && planoActivoId ? (
            <Pressable
              testID="mapa-traer-estaciones"
              accessibilityRole="button"
              style={styles.botonSecundario}
              onPress={() => onVincular(planoActivoId, faltantes)}
            >
              <Text style={styles.botonSecundarioTexto}>
                Traer las {faltantes.length} estaciones del plano a esta visita
              </Text>
            </Pressable>
          ) : null}

          {posicionNueva ? (
            <View testID="mapa-nueva-estacion" style={styles.formulario}>
              <Text style={styles.etiqueta}>
                Nueva estación {siguienteNumeroLibre(estaciones, servidor) ?? ''}: elija el tipo
              </Text>
              <ChipGroup
                opciones={OPCIONES_TIPO}
                valor={undefined}
                onCambio={crearEstacionNueva}
                accesibleEtiqueta="Tipo de la nueva estación"
                testIDPrefix="mapa-nueva-tipo"
              />
              <Pressable accessibilityRole="button" style={styles.botonSecundario} onPress={() => setPosicionNueva(null)}>
                <Text style={styles.botonSecundarioTexto}>Cancelar</Text>
              </Pressable>
            </View>
          ) : null}

          {aviso ? (
            <View testID="mapa-aviso" style={styles.aviso}>
              <Text style={styles.avisoTexto}>{aviso}</Text>
              {deshacer ? (
                <Pressable testID="mapa-deshacer" accessibilityRole="button" style={styles.botonDeshacer} onPress={deshacerMovimiento}>
                  <Text style={styles.botonDeshacerTexto}>Deshacer</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { gap: TOKENS.esp.sm },
  textoVacio: { ...fuente('600'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.inkSoft },
  etiqueta: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.ink },
  nota: { ...fuente('400'), fontSize: TOKENS.fs.nota, color: TOKENS.inkFaint, marginTop: TOKENS.esp.xs },
  textoPendiente: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.amarillo, marginBottom: TOKENS.esp.xs },
  textoError: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.rojo },
  formulario: {
    gap: TOKENS.esp.sm,
    padding: TOKENS.esp.md,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusSm,
  },
  input: {
    minHeight: TOKENS.toque,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
    paddingHorizontal: TOKENS.esp.md,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
    backgroundColor: '#ffffff',
  },
  fila: { flexDirection: 'row', gap: TOKENS.esp.sm },
  botonPrimario: {
    flex: 1,
    minHeight: TOKENS.toquePrincipal,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radiusSm,
  },
  botonPrimarioTexto: { ...fuente('800'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.marcaInk },
  inactivo: { opacity: 0.45 },
  botonSecundario: {
    minHeight: TOKENS.toque,
    marginTop: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
  },
  botonSecundarioTexto: { ...fuente('700'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.ink },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.esp.sm,
    marginTop: TOKENS.esp.sm,
    padding: TOKENS.esp.md,
    backgroundColor: TOKENS.ink,
    borderRadius: TOKENS.radiusSm,
  },
  avisoTexto: { flex: 1, ...fuente('600'), fontSize: TOKENS.fs.cuerpo, color: '#ffffff' },
  botonDeshacer: {
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    backgroundColor: '#ffd400',
    borderRadius: TOKENS.radiusSm,
  },
  botonDeshacerTexto: { ...fuente('800'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.ink },
});
