import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  StyleSheet,
  Text,
  View,
  Modal,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ResumenServicioTecnico } from '@gafer/contracts';
import { MobileApiClient } from '../../../shared/api/api-client';
import { Button, AlertBanner } from '../../../shared/ui';
import { AvisoBreveHost, avisar } from '../../../shared/ui/AvisoBreve';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import {
  etiquetaEstadoInspeccion,
  etiquetaTipoServicio,
  extraerResumenSnapshot,
  formatearFechaServicio,
  formatearHorarioServicio,
} from '../model/formato-servicio';

const MAX_MOTIVO_CORRECCION = 500;
const MIN_MOTIVO_CORRECCION = 5;

export interface DetalleServicioCerradoModalProps {
  visible: boolean;
  servicio: ResumenServicioTecnico | null;
  token?: string;
  abrirConCorreccion?: boolean;
  onCerrar: () => void;
  onCorreccionEnviada?: (inspeccionId: string) => void;
}

export const DetalleServicioCerradoModal: React.FC<DetalleServicioCerradoModalProps> = ({
  visible,
  servicio,
  token,
  abrirConCorreccion = false,
  onCerrar,
  onCorreccionEnviada,
}) => {
  const [mostrarFormularioCorreccion, setMostrarFormularioCorreccion] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setMostrarFormularioCorreccion(
        Boolean(abrirConCorreccion && servicio?.puedeSolicitarCorreccion),
      );
      setMotivo('');
      setMensajeExito(null);
      setErrorMotivo(null);
    }
  }, [visible, abrirConCorreccion, servicio?.id, servicio?.puedeSolicitarCorreccion]);

  if (!servicio) return null;

  const apiClient = new MobileApiClient();
  const snapshotVista = extraerResumenSnapshot(servicio.snapshotCatalogos);
  const tieneContenidoSnapshot =
    snapshotVista.insumos.length > 0 ||
    snapshotVista.equipos.length > 0 ||
    snapshotVista.estaciones.length > 0;
  const etiquetaEstado = etiquetaEstadoInspeccion(servicio.estado);

  const handleSolicitarCorreccion = async () => {
    const motivoLimpio = motivo.trim();
    if (motivoLimpio.length < MIN_MOTIVO_CORRECCION) {
      setErrorMotivo(
        `Describa qué dato hay que corregir (mínimo ${MIN_MOTIVO_CORRECCION} caracteres).`,
      );
      return;
    }

    if (motivoLimpio.length > MAX_MOTIVO_CORRECCION) {
      setErrorMotivo(`El motivo no puede pasar de ${MAX_MOTIVO_CORRECCION} caracteres. Acórtelo.`);
      return;
    }

    setErrorMotivo(null);

    try {
      setEnviando(true);
      const res = await apiClient.solicitarCorreccion(servicio.id, motivoLimpio, token);
      setMensajeExito(res.mensaje);
      setMotivo('');
      setMostrarFormularioCorreccion(false);
      avisar('Pedido enviado: su pedido de corrección llegó a supervisión y quedó registrado.', { tipo: 'exito' });
      if (onCorreccionEnviada) {
        onCorreccionEnviada(servicio.id);
      }
    } catch (err: any) {
      avisar(`No se pudo enviar el pedido. ${err?.message || 'Revise su conexión e inténtelo de nuevo.'}`, { tipo: 'error' });
    } finally {
      setEnviando(false);
    }
  };

  const handleCerrar = () => {
    setMostrarFormularioCorreccion(false);
    setMotivo('');
    setMensajeExito(null);
    setErrorMotivo(null);
    onCerrar();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={handleCerrar}>
      <SafeAreaView style={styles.safeArea}>
        {/* Encabezado */}
        <View style={styles.header}>
          <View style={styles.headerTexto}>
            <Text style={styles.titulo} accessibilityRole="header">Reporte del servicio</Text>
            <Text style={styles.subtitulo} numberOfLines={1}>{servicio.codigoInspeccion}</Text>
          </View>
          <TouchableOpacity
            testID="boton-cerrar-modal-detalle"
            onPress={handleCerrar}
            style={styles.botonCerrarModal}
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
          >
            <Text style={styles.textoBotonCerrarModal}>Cerrar</Text>
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView style={styles.contenido} behavior="padding">
        <ScrollView
          style={styles.contenido}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Badge de solo lectura */}
          <View style={styles.badgeSoloLecturaContenedor}>
            <View style={styles.badgeSoloLectura}>
              <Text style={styles.badgeTexto}>Servicio {etiquetaEstado.toLowerCase()} · solo lectura</Text>
            </View>
            <Text style={styles.explicacionInmutable}>
              {servicio.estado === 'CERRADO'
                ? 'Este documento se firmó y cerró en campo. No se puede modificar directamente; si hay un error, pida una corrección.'
                : 'Este registro es de solo lectura.'}
            </Text>
          </View>

          {mensajeExito ? (
            <AlertBanner
              tipo="info"
              mensaje={`Solicitud registrada: ${mensajeExito}`}
              style={{ marginBottom: 12 }}
            />
          ) : null}

          {/* Tarjeta de Datos Generales */}
          <View style={styles.tarjeta}>
            <Text style={styles.seccionTitulo}>1. Datos generales de la atención</Text>
            <View style={styles.filaDato}>
              <Text style={styles.etiqueta}>Cliente</Text>
              <Text style={styles.valor}>{servicio.clienteRazonSocial || 'No especificado'}</Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.etiqueta}>Sede</Text>
              <Text style={styles.valor}>{servicio.sedeNombre || 'No especificado'}</Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.etiqueta}>Tipo de servicio</Text>
              <Text style={styles.valor}>{etiquetaTipoServicio(servicio.servicioTipo)}</Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.etiqueta}>Fecha de ejecución</Text>
              <Text style={styles.valor}>{formatearFechaServicio(servicio.fechaEjecucion)}</Text>
            </View>
            <View style={styles.filaDato}>
              <Text style={styles.etiqueta}>Horario</Text>
              <Text style={styles.valor}>
                {formatearHorarioServicio(servicio.horaInicio, servicio.horaFin)}
              </Text>
            </View>
          </View>

          {/* Tarjeta de Personal Técnico */}
          <View style={styles.tarjeta}>
            <Text style={styles.seccionTitulo}>2. Personal técnico</Text>
            {servicio.tecnicosParticipantes && servicio.tecnicosParticipantes.length > 0 ? (
              servicio.tecnicosParticipantes.map((tec, idx) => (
                <View key={tec.id || idx} style={styles.filaTecnico}>
                  <Text style={styles.valor}>{tec.nombre}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.textoVacio}>No se registraron técnicos adicionales.</Text>
            )}
          </View>

          {/* Tarjeta de Snapshot Inmutable (Insumos, Equipos, Estaciones) */}
          <View style={styles.tarjeta} testID="seccion-snapshot-servicio">
            <Text style={styles.seccionTitulo}>3. Detalle registrado</Text>

            {snapshotVista.insumos.length > 0 ? (
              <View style={styles.subseccionSnapshot}>
                <Text style={styles.subseccionTitulo}>Insumos aplicados ({snapshotVista.insumos.length})</Text>
                {snapshotVista.insumos.map((insumo, idx) => (
                  <View key={`insumo-${idx}`} style={styles.itemSnapshot}>
                    <Text style={styles.itemSnapshotTitulo}>{insumo.nombre}</Text>
                    <Text style={styles.itemSnapshotDetalle}>
                      {[
                        insumo.dosis ? `Dosis: ${insumo.dosis}` : null,
                        insumo.lote ? `Lote: ${insumo.lote}` : null,
                        insumo.cantidad ? `Cantidad: ${insumo.cantidad}` : null,
                        insumo.registroDigesa ? `DIGESA: ${insumo.registroDigesa}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sin detalle adicional'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {snapshotVista.equipos.length > 0 ? (
              <View style={styles.subseccionSnapshot}>
                <Text style={styles.subseccionTitulo}>Equipos utilizados ({snapshotVista.equipos.length})</Text>
                {snapshotVista.equipos.map((equipo, idx) => (
                  <View key={`equipo-${idx}`} style={styles.itemSnapshot}>
                    <Text style={styles.itemSnapshotTitulo}>{equipo.nombre}</Text>
                    <Text style={styles.itemSnapshotDetalle}>
                      {[
                        equipo.codigoInterno ? `Código: ${equipo.codigoInterno}` : null,
                        equipo.tipo ? `Tipo: ${equipo.tipo}` : null,
                        equipo.marcaModelo ? `Modelo: ${equipo.marcaModelo}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sin detalle adicional'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {snapshotVista.estaciones.length > 0 ? (
              <View style={styles.subseccionSnapshot}>
                <Text style={styles.subseccionTitulo}>
                  Estaciones inspeccionadas ({snapshotVista.estaciones.length})
                </Text>
                {snapshotVista.estaciones.map((est, idx) => (
                  <View key={`estacion-${idx}`} style={styles.itemSnapshot}>
                    <Text style={styles.itemSnapshotTitulo}>
                      {est.etiqueta}
                      {est.estado ? ` — ${est.estado}` : ''}
                    </Text>
                    <Text style={styles.itemSnapshotDetalle}>
                      {[
                        est.consumoGramos !== undefined ? `Consumo: ${est.consumoGramos} g` : null,
                        est.repuestoGramos !== undefined ? `Repuesto: ${est.repuestoGramos} g` : null,
                        est.observaciones ? `Obs: ${est.observaciones}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sin observaciones'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {!tieneContenidoSnapshot ? (
              <Text style={styles.textoVacio}>
                No se registraron insumos, equipos ni estaciones al cerrar el servicio.
              </Text>
            ) : null}

            {snapshotVista.fechaCierre ? (
              <Text style={styles.fechaCierreTexto}>
                Cierre registrado: {snapshotVista.fechaCierre}
              </Text>
            ) : null}
          </View>

          {/* Tarjeta de Solicitud de Corrección */}
          {servicio.puedeSolicitarCorreccion ? (
            <View style={styles.tarjetaAccion} testID="tarjeta-solicitar-correccion">
              <Text style={styles.seccionTitulo}>¿Hay un error en este reporte?</Text>
              <Text style={styles.descripcionCorreccion}>
                Para corregir datos de estaciones, insumos o firmas, pida la aprobación de
                supervisión.
              </Text>

              {!mostrarFormularioCorreccion ? (
                <Button
                  testID="boton-abrir-formulario-correccion"
                  titulo="Pedir corrección"
                  onPress={() => setMostrarFormularioCorreccion(true)}
                  variante="secundario"
                  style={{ marginTop: 8, height: TOKENS.toquePrincipal }}
                />
              ) : (
                <View style={styles.formularioCorreccion} testID="formulario-correccion">
                  <View style={styles.cabeceraInputCorreccion}>
                    <Text style={styles.etiquetaInput}>Motivo de la corrección</Text>
                    <Text style={styles.contadorCaracteres}>
                      {motivo.trim().length}/{MAX_MOTIVO_CORRECCION}
                    </Text>
                  </View>
                  <TextInput
                    testID="input-motivo-correccion"
                    style={styles.inputArea}
                    multiline
                    numberOfLines={4}
                    maxLength={MAX_MOTIVO_CORRECCION}
                    value={motivo}
                    onChangeText={(t) => {
                      setMotivo(t);
                      if (errorMotivo) setErrorMotivo(null);
                    }}
                    placeholder="Ej: Se anotó la estación 12 en vez de la 14, con consumo de 10 g"
                    placeholderTextColor={TOKENS.placeholder}
                    accessibilityLabel="Motivo de la corrección"
                  />
                  {errorMotivo ? (
                    <Text testID="error-motivo-correccion" style={styles.textoErrorMotivo} accessibilityLiveRegion="polite">
                      {errorMotivo}
                    </Text>
                  ) : null}
                  <View style={styles.filaBotonesCorreccion}>
                    <TouchableOpacity
                      testID="boton-cancelar-correccion"
                      style={[styles.botonCancelarCorreccion]}
                      onPress={() => {
                        setMostrarFormularioCorreccion(false);
                        setMotivo('');
                        setErrorMotivo(null);
                      }}
                      disabled={enviando}
                      accessibilityRole="button"
                      accessibilityLabel="Cancelar"
                    >
                      <Text style={styles.textoBotonCancelar}>Cancelar</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      testID="boton-enviar-correccion"
                      style={[styles.botonEnviarCorreccion, enviando && styles.botonDeshabilitado]}
                      onPress={handleSolicitarCorreccion}
                      disabled={enviando}
                      accessibilityRole="button"
                      accessibilityLabel="Pedir corrección"
                      accessibilityState={{ disabled: enviando, busy: enviando }}
                    >
                      {enviando ? (
                        <ActivityIndicator color={TOKENS.sobreColor} size="small" />
                      ) : (
                        <Text style={styles.textoBotonEnviar}>Pedir corrección</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.tarjetaAccion} testID="aviso-sin-correccion">
              <Text style={styles.descripcionCorreccion}>
                Las solicitudes de corrección solo se pueden hacer en servicios cerrados.
              </Text>
            </View>
          )}
        </ScrollView>
        </KeyboardAvoidingView>
        {/* El modal tapa la raíz: el aviso breve se muestra también aquí. */}
        <AvisoBreveHost />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: TOKENS.marca,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.marcaBorde,
  },
  headerTexto: {
    flex: 1,
  },
  titulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('700'),
    color: TOKENS.marcaInk,
  },
  subtitulo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.marcaInkSoft,
    marginTop: 2,
  },
  botonCerrarModal: {
    minHeight: TOKENS.toquePrincipal,
    minWidth: TOKENS.toquePrincipal,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marcaBorde,
    borderRadius: TOKENS.radius,
  },
  textoBotonCerrarModal: {
    color: TOKENS.marcaInk,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
  },
  contenido: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  badgeSoloLecturaContenedor: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radiusMd,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  badgeSoloLectura: {
    backgroundColor: TOKENS.inkSoft,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: TOKENS.radius,
    marginBottom: 6,
  },
  badgeTexto: {
    color: TOKENS.sobreColor,
    fontSize: TOKENS.fs.nota,
    ...fuente('700'),
  },
  explicacionInmutable: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    lineHeight: 21,
  },
  tarjeta: {
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radiusMd,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  tarjetaAccion: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radiusMd,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderStyle: 'dashed',
  },
  seccionTitulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('700'),
    color: TOKENS.ink,
    marginBottom: 10,
  },
  filaDato: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: TOKENS.rule,
  },
  etiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    flex: 1,
  },
  valor: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('600'),
    color: TOKENS.ink,
    flex: 1,
    textAlign: 'right',
  },
  filaTecnico: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  textoVacio: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    fontStyle: 'italic',
  },
  descripcionCorreccion: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginBottom: 6,
    lineHeight: 21,
  },
  formularioCorreccion: {
    marginTop: 10,
  },
  cabeceraInputCorreccion: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  contadorCaracteres: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkFaint,
    ...fuente('600'),
  },
  subseccionSnapshot: {
    marginBottom: 10,
  },
  subseccionTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginBottom: 6,
  },
  itemSnapshot: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radiusMd,
    padding: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: TOKENS.rule,
  },
  itemSnapshotTitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  itemSnapshotDetalle: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginTop: 2,
  },
  fechaCierreTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    marginTop: 4,
  },
  etiquetaInput: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('600'),
    color: TOKENS.inkSoft,
  },
  inputArea: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusMd,
    padding: 10,
    fontSize: 16,
    ...fuente('400'),
    color: TOKENS.ink,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  textoErrorMotivo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 4,
  },
  filaBotonesCorreccion: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
  },
  botonCancelarCorreccion: {
    minHeight: TOKENS.toquePrincipal,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
  },
  textoBotonCancelar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('600'),
    color: TOKENS.ink,
  },
  botonEnviarCorreccion: {
    minHeight: TOKENS.toquePrincipal,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.marca,
  },
  textoBotonEnviar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.marcaInk,
  },
  botonDeshabilitado: {
    opacity: 0.6,
  },
});
