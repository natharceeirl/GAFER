import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Alert,
  Image,
  Modal,
} from 'react-native';
import { FotoEvidenciaDrt } from '@gafer/contracts';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../shared/ui/Icono';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { bytesABase64 } from '../../../shared/utils/base64';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { marcarFotoSegura, type MarcadorFotoPort } from '../model/marca-agua';
import { validarTamanoC15 } from '../model/fotos-compresion';
import {
  CapturadorFotosPort,
  FotoCapturada,
  obtenerCapturadorFotos,
} from '../model/captura-fotos';

export interface GaleriaEvidenciasFotosProps {
  inspectionId: string;
  fotos: FotoEvidenciaDrt[];
  onFotosChange: (fotos: FotoEvidenciaDrt[]) => void;
  actorId?: string;
  archivosRepo?: ArchivosLocalRepository;
  capturador?: CapturadorFotosPort;
  /** Texto de la marca de agua (B6): sede y tipo de servicio. */
  sedeNombre?: string;
  tipoServicioNombre?: string;
  /** Doble de pruebas del render de la marca (por defecto Skia). */
  marcador?: MarcadorFotoPort;
  /** Cuando es true, impide capturar, recuperar o eliminar fotos (modo solo lectura). */
  soloLectura?: boolean;
}

export const GaleriaEvidenciasFotos: React.FC<GaleriaEvidenciasFotosProps> = ({
  inspectionId,
  fotos,
  onFotosChange,
  actorId,
  archivosRepo,
  capturador,
  sedeNombre = '',
  tipoServicioNombre = '',
  marcador,
  soloLectura = false,
}) => {
  const [procesando, setProcesando] = useState(false);
  const [urisFotos, setUrisFotos] = useState<Record<string, string>>({});
  const [fotoAmpliada, setFotoAmpliada] = useState<{ foto: FotoEvidenciaDrt; uri: string } | null>(null);
  const repo = useMemo(() => archivosRepo ?? new ArchivosLocalRepository(), [archivosRepo]);
  const capturadorActivo = useMemo(() => capturador ?? obtenerCapturadorFotos(), [capturador]);

  const fotosRef = useRef(fotos);
  fotosRef.current = fotos;

  // Resolver miniaturas locales desde filesystem (URI directa en nativo, o data URI en memoria/web).
  useEffect(() => {
    let activo = true;
    const fs = obtenerFilesystem();

    (async () => {
      const resueltas: Record<string, string> = {};
      for (const foto of fotos) {
        const uriDirecta = fs.obtenerUri?.(foto.rutaLocalRelativa);
        if (uriDirecta) {
          resueltas[foto.id] = uriDirecta;
          continue;
        }
        try {
          const existe = await fs.existe(foto.rutaLocalRelativa);
          if (existe) {
            const bytes = await fs.leerBytes(foto.rutaLocalRelativa);
            const mime = foto.mimeType || 'image/jpeg';
            resueltas[foto.id] = `data:${mime};base64,${bytesABase64(bytes)}`;
          }
        } catch {
          // Si no se puede leer el binario, se muestra indicador numérico sobrio.
        }
      }
      if (activo) {
        setUrisFotos((prev) => ({ ...prev, ...resueltas }));
      }
    })();

    return () => {
      activo = false;
    };
  }, [fotos]);

  const formatearKBytes = (bytes: number) => {
    return `${Number.isFinite(bytes) ? Math.max(0, Math.round(bytes / 1024)) : 0} KB`;
  };

  const procesarFotoCapturada = useCallback(
    async (capturadaOriginal: FotoCapturada) => {
      // Marca de agua en el teléfono antes de guardar; si falla se conserva la foto sin marca.
      const capturada = await marcarFotoSegura(
        capturadaOriginal,
        capturadaOriginal.origen ?? 'CAMARA',
        { sedeNombre, tipoServicioNombre },
        marcador,
      );
      const indice = fotosRef.current.length + 1;
      const nombreFinal = capturada.nombre || `Evidencia_${indice}.jpg`;

      const guardada = await repo.guardarFoto({
        inspectionId,
        nombre: nombreFinal,
        uri: capturada.uri,
        buffer: capturada.buffer,
        base64: capturada.base64,
        mimeType: capturada.mimeType || 'image/jpeg',
        actorId,
      });

      const nuevaFoto: FotoEvidenciaDrt = {
        id: guardada.file_id,
        nombre: nombreFinal,
        rutaLocalRelativa: guardada.local_path_relative,
        tamanoBytes: guardada.size_bytes,
        sha256: guardada.sha256,
        mimeType: guardada.mime_type,
        capturadaEn: guardada.captured_at,
        descripcion: `Evidencia de campo #${indice}`,
      };

      onFotosChange([...fotosRef.current, nuevaFoto]);
    },
    [actorId, inspectionId, marcador, onFotosChange, repo, sedeNombre, tipoServicioNombre],
  );

  // Recuperar captura pendiente en Android si MainActivity fue destruida al usar cámara (§13.1.1)
  useEffect(() => {
    if (soloLectura) {
      return;
    }
    let montado = true;
    if (typeof capturadorActivo.recuperarCapturaPendiente !== 'function') {
      return;
    }

    (async () => {
      try {
        const pendiente = await capturadorActivo.recuperarCapturaPendiente?.();
        if (!montado || !pendiente) return;
        setProcesando(true);
        await procesarFotoCapturada(pendiente);
      } catch {
        // Evitar bloquear la pantalla al montar si no hay captura pendiente recuperable.
      } finally {
        if (montado) {
          setProcesando(false);
        }
      }
    })();

    return () => {
      montado = false;
    };
  }, [capturadorActivo, procesarFotoCapturada, soloLectura]);

  const handleCapturar = async (origen: 'CAMARA' | 'GALERIA') => {
    if (soloLectura) {
      return;
    }
    try {
      setProcesando(true);
      const capturada =
        origen === 'CAMARA'
          ? await capturadorActivo.capturarDesdeCamara()
          : await capturadorActivo.seleccionarDeGaleria();

      if (!capturada) {
        return;
      }

      await procesarFotoCapturada(capturada);
    } catch (err: unknown) {
      const mensaje =
        err instanceof Error ? err.message : 'No se pudo capturar o procesar la fotografía.';
      Alert.alert('Error al adjuntar foto', mensaje);
    } finally {
      setProcesando(false);
    }
  };

  const eliminarFoto = async (fotoId: string) => {
    try {
      await repo.eliminar(fotoId);
      onFotosChange(fotosRef.current.filter((f) => f.id !== fotoId));
    } catch {
      Alert.alert('No se pudo eliminar', 'La foto sigue en el registro. Inténtelo de nuevo.');
    }
  };

  const handleEliminarFoto = (fotoId: string) => {
    if (soloLectura) {
      return;
    }
    Alert.alert('¿Eliminar esta foto?', 'Se quita del registro del servicio.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void eliminarFoto(fotoId) },
    ]);
  };

  return (
    <View style={styles.contenedor}>
      <View style={styles.cabecera}>
        <View style={{ flex: 1 }}>
          <Text style={styles.titulo}>Fotos de evidencia</Text>
          <Text style={styles.subtitulo}>
            Cada foto lleva fecha, hora y sede, y se reduce a 1 MB como máximo.
          </Text>
        </View>
        <View style={styles.grupoBotonesCaptura}>
          <TouchableOpacity
            testID="boton-capturar-camara"
            style={[styles.botonCapturar, (procesando || soloLectura) && { opacity: 0.5 }]}
            onPress={() => handleCapturar('CAMARA')}
            disabled={procesando || soloLectura}
            accessibilityRole="button"
            accessibilityLabel="Tomar foto con la cámara"
          >
            <View style={estiloFilaIcono}>
              <Icono nombre="camara" color={TOKENS.sobreColor} />
              <Text style={styles.textoBotonCapturar}>
                {procesando ? 'Procesando...' : 'Tomar foto'}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            testID="boton-seleccionar-galeria"
            style={[styles.botonGaleria, (procesando || soloLectura) && { opacity: 0.5 }]}
            onPress={() => handleCapturar('GALERIA')}
            disabled={procesando || soloLectura}
            accessibilityRole="button"
            accessibilityLabel="Elegir foto de la galería"
          >
            <View style={estiloFilaIcono}>
              <Icono nombre="galeria" color={TOKENS.ink} />
              <Text style={styles.textoBotonGaleria}>Galería</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {fotos.length === 0 ? (
        <View style={styles.vacioContainer}>
          <Text style={styles.vacioTexto}>
            Aún no hay fotos. Use «Tomar foto» o «Galería» para agregar evidencias.
          </Text>
        </View>
      ) : (
        <View style={styles.listaFotos}>
          {fotos.map((foto, idx) => {
            const cumpleC15 = validarTamanoC15(foto.tamanoBytes);
            const uriPreview = urisFotos[foto.id];
            return (
              <View key={foto.id} testID={`tarjeta-foto-${foto.id}`} style={styles.tarjetaFoto}>
                <TouchableOpacity
                  testID={`ver-foto-${foto.id}`}
                  style={styles.areaPreview}
                  onPress={() => {
                    if (uriPreview) {
                      setFotoAmpliada({ foto, uri: uriPreview });
                    }
                  }}
                  disabled={!uriPreview}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver foto ${idx + 1} en grande`}
                >
                  {uriPreview ? (
                    <Image
                      testID={`miniatura-foto-${foto.id}`}
                      source={{ uri: uriPreview }}
                      style={styles.miniaturaImagen}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.miniaturaPlaceholder}>
                      <Text style={styles.miniaturaTexto}>#{idx + 1}</Text>
                    </View>
                  )}
                  <View style={styles.infoFoto}>
                    <Text style={styles.nombreFoto} numberOfLines={1}>
                      {foto.nombre || `Evidencia ${idx + 1}`}
                    </Text>
                    <View style={styles.filaBadges}>
                      <View
                        style={[
                          styles.badgeTamano,
                          {
                            backgroundColor: cumpleC15 ? TOKENS.verdeInk : TOKENS.rojoInk,
                            borderColor: cumpleC15 ? TOKENS.verde : TOKENS.rojo,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeTamanoTexto,
                            { color: cumpleC15 ? TOKENS.verde : TOKENS.rojo },
                          ]}
                        >
                          {formatearKBytes(foto.tamanoBytes)} de 1 MB
                        </Text>
                      </View>
                      <View
                        testID={`badge-c15-${foto.id}`}
                        style={[
                          styles.badgeC15,
                          !cumpleC15 && styles.badgeC15Invalido,
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeC15Texto,
                            !cumpleC15 && styles.badgeC15TextoInvalido,
                          ]}
                        >
                          {cumpleC15 ? 'Tamaño válido' : 'Excede 1 MB'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.pistaAmpliar} numberOfLines={1}>
                      {uriPreview ? 'Toque para ampliar' : `Evidencia #${idx + 1}`}
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`boton-eliminar-foto-${foto.id}`}
                  style={[styles.botonEliminar, soloLectura && { opacity: 0.4 }]}
                  onPress={() => handleEliminarFoto(foto.id)}
                  disabled={soloLectura}
                  accessibilityRole="button"
                  accessibilityLabel={`Eliminar foto ${idx + 1}`}
                >
                  <Icono nombre="eliminar" color={TOKENS.rojo} />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {/* Visor de foto ampliada */}
      <Modal
        visible={fotoAmpliada !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFotoAmpliada(null)}
      >
        <View style={styles.visorFondo}>
          <View style={styles.visorCabecera}>
            <Text style={styles.visorTitulo} numberOfLines={1}>
              {fotoAmpliada?.foto.nombre || 'Evidencia'}
            </Text>
            <TouchableOpacity
              testID="cerrar-visor-foto"
              style={styles.visorBotonCerrar}
              onPress={() => setFotoAmpliada(null)}
              accessibilityRole="button"
              accessibilityLabel="Cerrar vista previa de la foto"
            >
              <Text style={styles.visorTextoCerrar}>Cerrar</Text>
            </TouchableOpacity>
          </View>
          {fotoAmpliada ? (
            <Image
              testID="imagen-visor-ampliada"
              source={{ uri: fotoAmpliada.uri }}
              style={styles.visorImagen}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radiusSm,
    padding: 12,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    gap: 10,
  },
  cabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  subtitulo: {
    fontSize: TOKENS.fs.nota,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginTop: 2,
  },
  grupoBotonesCaptura: {
    flexDirection: 'row',
    gap: 6,
  },
  botonCapturar: {
    backgroundColor: TOKENS.info,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: TOKENS.radius,
  },
  textoBotonCapturar: {
    color: TOKENS.sobreColor,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
  },
  botonGaleria: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: TOKENS.radius,
  },
  textoBotonGaleria: {
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
  },
  vacioContainer: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderStyle: 'dashed',
    borderRadius: TOKENS.radiusMd,
    padding: 14,
    alignItems: 'center',
  },
  vacioTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    textAlign: 'center',
  },
  listaFotos: {
    gap: 8,
  },
  tarjetaFoto: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    padding: 8,
    gap: 10,
  },
  areaPreview: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniaturaImagen: {
    width: 60,
    height: 60,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.bg,
  },
  miniaturaPlaceholder: {
    width: 60,
    height: 60,
    backgroundColor: TOKENS.bg,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniaturaTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.inkSoft,
  },
  pistaAmpliar: {
    fontSize: TOKENS.fs.nota,
    ...fuente('700'),
    color: TOKENS.marca,
  },
  visorFondo: {
    flex: 1,
    backgroundColor: 'rgba(15, 17, 16, 0.92)',
    justifyContent: 'center',
  },
  visorCabecera: {
    position: 'absolute',
    top: 40,
    left: 16,
    right: 16,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  visorTitulo: {
    flex: 1,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.sobreColor,
  },
  visorBotonCerrar: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: TOKENS.radiusSm,
    backgroundColor: TOKENS.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visorTextoCerrar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  visorImagen: {
    width: '100%',
    height: '75%',
  },
  infoFoto: {
    flex: 1,
    gap: 3,
  },
  nombreFoto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  filaBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  badgeTamano: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
  },
  badgeTamanoTexto: {
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  badgeC15: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: TOKENS.radius,
  },
  badgeC15Invalido: {
    backgroundColor: TOKENS.rojoInk,
    borderColor: TOKENS.rojo,
  },
  badgeC15Texto: {
    color: TOKENS.verde,
    fontSize: TOKENS.fs.nota,
    ...fuente('800'),
  },
  badgeC15TextoInvalido: {
    color: TOKENS.rojo,
  },
  rutaFoto: {
    fontSize: TOKENS.fs.nota,
    ...fuente('400'),
    color: TOKENS.inkFaint,
  },
  botonEliminar: {
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.rojoInk,
    borderWidth: 1,
    borderColor: TOKENS.rojo,
  },
});
