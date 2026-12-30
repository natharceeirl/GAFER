import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Image,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { FotoEvidenciaDrt } from '@gafer/contracts';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../shared/ui/Icono';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { avisar } from '../../../shared/ui/AvisoBreve';
import { mostrarDialogo } from '../../../shared/ui/DialogoConfirmacion';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { bytesABase64 } from '../../../shared/utils/base64';
import { ArchivosLocalRepository, type UploadStatusLocal } from '../model/archivos-local.repository';
import { marcarFotoSegura, type MarcadorFotoPort } from '../model/marca-agua';
import { validarTamanoC15 } from '../model/fotos-compresion';
import { ANCHO_MINIMO_TABLET } from '../model/recorrido-estaciones';
import type { ContextoCaptura } from '../model/capturas-interrumpidas';
import {
  CapturadorFotosPort,
  FotoCapturada,
  MAX_FOTOS_POR_SERVICIO,
  cupoDeFotos,
  obtenerCapturadorFotos,
} from '../model/captura-fotos';

export interface GaleriaEvidenciasFotosProps {
  inspectionId: string;
  /** Formulario al que pertenecen las fotos (para no mezclar una captura interrumpida). */
  seccion?: ContextoCaptura['seccion'];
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

interface ResultadoLote {
  guardadas: number;
  fallidas: number;
  /** Fotos elegidas que no entraron por el tope de fotos del servicio. */
  omitidas: number;
  ultimoError?: string;
}

const MENSAJE_LIMITE = `Cada servicio admite hasta ${MAX_FOTOS_POR_SERVICIO} fotos. Elimine alguna para agregar otra.`;

/** Lo que ve el técnico de una foto que no llegará al servidor (los demás estados no se muestran). */
const ESTADO_ENVIO_VISIBLE: Partial<Record<UploadStatusLocal, string>> = {
  REJECTED: 'No se pudo enviar',
  FAILED: 'Archivo no disponible',
};

function plural(n: number, singular: string, varias: string): string {
  return `${n} ${n === 1 ? singular : varias}`;
}

export const GaleriaEvidenciasFotos: React.FC<GaleriaEvidenciasFotosProps> = ({
  inspectionId,
  seccion = 'CAMPO',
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
  const [ocupado, setOcupado] = useState(false);
  const [progreso, setProgreso] = useState<{ actual: number; total: number } | null>(null);
  const [urisFotos, setUrisFotos] = useState<Record<string, string>>({});
  const [estadosEnvio, setEstadosEnvio] = useState<Record<string, UploadStatusLocal>>({});
  const [fotoAmpliada, setFotoAmpliada] = useState<{ foto: FotoEvidenciaDrt; uri: string } | null>(null);
  const repo = useMemo(() => archivosRepo ?? new ArchivosLocalRepository(), [archivosRepo]);
  const capturadorActivo = useMemo(() => capturador ?? obtenerCapturadorFotos(), [capturador]);
  const { width: anchoVentana } = useWindowDimensions();
  const esTablet = anchoVentana >= ANCHO_MINIMO_TABLET;

  // Refs: la lista se actualiza foto a foto dentro de un lote, antes de que el padre vuelva a dibujar.
  // Solo se resincroniza cuando el padre entrega una lista nueva; un render intermedio (progreso) no la pisa.
  const fotosRef = useRef(fotos);
  const fotosPropsRef = useRef(fotos);
  if (fotosPropsRef.current !== fotos) {
    fotosPropsRef.current = fotos;
    fotosRef.current = fotos;
  }
  const onFotosChangeRef = useRef(onFotosChange);
  onFotosChangeRef.current = onFotosChange;
  const recuperacionIntentadaRef = useRef(false);

  const procesando = ocupado || progreso !== null;
  const cupo = cupoDeFotos(fotos.length);

  // Resolver miniaturas locales desde filesystem (URI directa en nativo, o data URI en memoria/web).
  useEffect(() => {
    let activo = true;
    const fs = obtenerFilesystem();

    (async () => {
      const resueltas: Record<string, string> = {};
      for (const foto of fotos) {
        try {
          // Una foto ya enviada (p. ej. al corregir un servicio devuelto) puede no estar en este teléfono:
          // sin archivo se muestra el indicador numérico, no una imagen en blanco.
          const existe = await fs.existe(foto.rutaLocalRelativa);
          const uriDirecta = existe ? fs.obtenerUri?.(foto.rutaLocalRelativa) : undefined;
          if (uriDirecta) {
            resueltas[foto.id] = uriDirecta;
            continue;
          }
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

  // Estado de envío de cada foto: solo se señalan las que no llegarán al servidor. Depende de los ids (no de la
  // identidad del arreglo) para no releer la base en cada render del padre.
  const idsFotos = fotos.map((f) => f.id).join(',');
  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const filas = await repo.listarPorInspeccion(inspectionId, 'PHOTO');
        if (activo) setEstadosEnvio(Object.fromEntries(filas.map((f) => [f.file_id, f.upload_status])));
      } catch {
        // Sin acceso a la base local no se muestra el estado de envío.
      }
    })();
    return () => {
      activo = false;
    };
  }, [idsFotos, inspectionId, repo]);

  const formatearKBytes = (bytes: number) => {
    return `${Number.isFinite(bytes) ? Math.max(0, Math.round(bytes / 1024)) : 0} KB`;
  };

  /** Marca, comprime y guarda una foto como foto del borrador (no se sube hasta finalizar la sección). */
  const guardarUna = useCallback(
    async (capturadaOriginal: FotoCapturada, indice: number): Promise<FotoEvidenciaDrt> => {
      // Marca de agua en el teléfono antes de guardar; si falla se conserva la foto sin marca.
      const capturada = await marcarFotoSegura(
        capturadaOriginal,
        capturadaOriginal.origen ?? 'CAMARA',
        {
          sedeNombre,
          tipoServicioNombre,
          ahora: capturadaOriginal.capturadaEn ? new Date(capturadaOriginal.capturadaEn) : undefined,
        },
        marcador,
      );
      const nombreFinal = capturada.nombre || `Evidencia_${indice}.jpg`;

      const guardada = await repo.guardarFoto({
        inspectionId,
        nombre: nombreFinal,
        uri: capturada.uri,
        buffer: capturada.buffer,
        base64: capturada.base64,
        mimeType: capturada.mimeType || 'image/jpeg',
        actorId,
        enBorrador: true,
        capturadaEn: capturada.capturadaEn,
      });

      return {
        id: guardada.file_id,
        nombre: nombreFinal,
        rutaLocalRelativa: guardada.local_path_relative,
        tamanoBytes: guardada.size_bytes,
        sha256: guardada.sha256,
        mimeType: guardada.mime_type,
        capturadaEn: guardada.captured_at,
        descripcion: `Evidencia de campo #${indice}`,
      };
    },
    [actorId, inspectionId, marcador, repo, sedeNombre, tipoServicioNombre],
  );

  /**
   * Guarda las fotos una por una, con progreso. Cada foto guardada se entrega al formulario enseguida: si una falla o
   * la app se cierra a mitad, las anteriores ya están en el teléfono. Las que exceden el tope no se guardan.
   */
  const agregarFotos = useCallback(
    async (capturadas: FotoCapturada[]): Promise<ResultadoLote> => {
      const lote = capturadas.slice(0, cupoDeFotos(fotosRef.current.length));
      const resultado: ResultadoLote = { guardadas: 0, fallidas: 0, omitidas: capturadas.length - lote.length };
      for (let i = 0; i < lote.length; i++) {
        setProgreso({ actual: i + 1, total: lote.length });
        try {
          const nueva = await guardarUna(lote[i], fotosRef.current.length + 1);
          const siguientes = [...fotosRef.current, nueva];
          fotosRef.current = siguientes;
          onFotosChangeRef.current(siguientes);
          resultado.guardadas += 1;
        } catch (err: unknown) {
          resultado.fallidas += 1;
          resultado.ultimoError = err instanceof Error ? err.message : undefined;
        }
      }
      return resultado;
    },
    [guardarUna],
  );
  // Sin técnico identificado no se anota la captura: una foto interrumpida no tendría dueño comprobable.
  const contextoCaptura = useMemo<ContextoCaptura | undefined>(
    () => (actorId ? { usuarioId: actorId, servicioId: inspectionId, seccion } : undefined),
    [actorId, inspectionId, seccion],
  );
  const agregarFotosRef = useRef(agregarFotos);
  agregarFotosRef.current = agregarFotos;

  // Recuperar la foto que se estaba tomando cuando Android cerró la app (§13.1.1). Una sola vez por montaje: volver a
  // pedirla en cada render del padre podía guardar la misma foto dos veces.
  useEffect(() => {
    if (soloLectura || recuperacionIntentadaRef.current || !contextoCaptura) {
      return;
    }
    if (typeof capturadorActivo.recuperarCapturasPendientes !== 'function') {
      return;
    }
    recuperacionIntentadaRef.current = true;
    let montado = true;

    (async () => {
      try {
        const pendientes = (await capturadorActivo.recuperarCapturasPendientes?.(contextoCaptura)) ?? [];
        // Si la pantalla se cerró entretanto no se guarda nada: queda pendiente para la próxima vez que se abra.
        if (pendientes.length === 0 || !montado) return;
        setOcupado(true);
        let agregadas = 0;
        for (const pendiente of pendientes) {
          const resultado = await agregarFotosRef.current([pendiente.foto]);
          if (resultado.guardadas === 0) continue; // Sin cupo o con error: se conserva para reintentar.
          agregadas += 1;
          // Si el formulario se cerró a mitad, pudo no recibir la foto: se vuelve a ofrecer antes que perderla.
          if (montado) await pendiente.confirmar();
        }
        if (agregadas > 0) {
          avisar(
            agregadas === 1
              ? 'Se agregó la foto que estaba tomando cuando se cerró la app. Revísela.'
              : `Se agregaron ${agregadas} fotos que estaba tomando cuando se cerró la app. Revíselas.`,
            { tipo: 'exito' },
          );
        }
        if (agregadas < pendientes.length) {
          avisar(
            cupoDeFotos(fotosRef.current.length) === 0
              ? `Hay una foto recuperada sin agregar. ${MENSAJE_LIMITE}`
              : 'No se pudo agregar una foto recuperada. Salga de este paso y vuelva a entrar para reintentar.',
            { tipo: 'error' },
          );
        }
      } catch {
        // Evitar bloquear la pantalla al montar si no hay captura pendiente recuperable.
      } finally {
        if (montado) {
          setOcupado(false);
          setProgreso(null);
        }
      }
    })();

    return () => {
      montado = false;
    };
  }, [capturadorActivo, contextoCaptura, soloLectura]);

  const avisarResultado = (resultado: ResultadoLote, elegidas: number) => {
    if (resultado.fallidas === 0 && resultado.omitidas === 0) return;
    if (elegidas === 1 && resultado.fallidas === 1) {
      avisar(`No se pudo adjuntar la foto. ${resultado.ultimoError ?? 'No se pudo capturar o procesar la fotografía.'}`, { tipo: 'error' });
      return;
    }
    const partes: string[] = [];
    if (resultado.fallidas > 0) {
      partes.push(
        `${plural(resultado.fallidas, 'foto no se pudo guardar', 'fotos no se pudieron guardar')}. Inténtelo de nuevo.`,
      );
    }
    if (resultado.omitidas > 0) {
      partes.push(
        `${plural(resultado.omitidas, 'foto no se agregó', 'fotos no se agregaron')}: cada servicio admite hasta ${MAX_FOTOS_POR_SERVICIO} fotos.`,
      );
    }
    avisar(`Se guardaron ${resultado.guardadas} de ${elegidas} fotos. ${partes.join(' ')}`, { tipo: resultado.fallidas > 0 ? 'error' : 'info' });
  };

  const handleCapturar = async (origen: 'CAMARA' | 'GALERIA'): Promise<void> => {
    if (soloLectura) {
      return;
    }
    const cupoActual = cupoDeFotos(fotosRef.current.length);
    if (cupoActual === 0) {
      avisar(`Límite de fotos alcanzado. ${MENSAJE_LIMITE}`);
      return;
    }
    let resultado: ResultadoLote | null = null;
    try {
      setOcupado(true);
      let capturadas: FotoCapturada[];
      if (origen === 'CAMARA') {
        const foto = await capturadorActivo.capturarDesdeCamara(contextoCaptura);
        capturadas = foto ? [foto] : [];
      } else if (typeof capturadorActivo.seleccionarVariasDeGaleria === 'function') {
        capturadas = await capturadorActivo.seleccionarVariasDeGaleria(cupoActual);
      } else {
        const foto = await capturadorActivo.seleccionarDeGaleria();
        capturadas = foto ? [foto] : [];
      }

      if (capturadas.length === 0) {
        return;
      }

      resultado = await agregarFotos(capturadas);
      avisarResultado(resultado, capturadas.length);
    } catch (err: unknown) {
      const mensaje =
        err instanceof Error ? err.message : 'No se pudo capturar o procesar la fotografía.';
      avisar(`No se pudo adjuntar la foto. ${mensaje}`, { tipo: 'error' });
    } finally {
      setOcupado(false);
      setProgreso(null);
    }

    // Fotos seguidas con la cámara sin salir del paso: se ofrece la siguiente apenas se guarda una.
    if (origen === 'CAMARA' && resultado?.guardadas && cupoDeFotos(fotosRef.current.length) > 0) {
      // Aviso breve (no bloquea): ofrece la siguiente foto sin obligar a responder.
      avisar(`Foto guardada. Lleva ${fotosRef.current.length} de ${MAX_FOTOS_POR_SERVICIO} fotos.`, {
        tipo: 'exito',
        accion: { texto: 'Tomar otra', onPress: () => void handleCapturar('CAMARA') },
      });
    }
  };

  const eliminarFoto = async (fotoId: string) => {
    try {
      const resultado = await repo.eliminar(fotoId);
      const restantes = fotosRef.current.filter((f) => f.id !== fotoId);
      fotosRef.current = restantes;
      onFotosChangeRef.current(restantes);
      if (resultado === 'EXCLUIDA') {
        avisar('Foto quitada del servicio. Ya se había enviado al servidor: si no debe aparecer en el informe, avise a su supervisor.');
      }
    } catch {
      avisar('No se pudo eliminar la foto: sigue en el registro. Inténtelo de nuevo.', { tipo: 'error' });
    }
  };

  const handleEliminarFoto = (fotoId: string) => {
    if (soloLectura) {
      return;
    }
    mostrarDialogo('¿Eliminar esta foto?', 'Se quita del registro del servicio.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void eliminarFoto(fotoId) },
    ]);
  };

  const textoProgreso =
    progreso && progreso.total > 1 ? `Guardando ${progreso.actual} de ${progreso.total}...` : 'Procesando...';
  const sinCupo = cupo === 0;
  const deshabilitarCaptura = procesando || soloLectura;

  const renderBadgeTamano = (foto: FotoEvidenciaDrt) => {
    const cumpleC15 = validarTamanoC15(foto.tamanoBytes);
    return (
      <View style={styles.filaBadges}>
        <StatusBadge tono={cumpleC15 ? 'ok' : 'error'} texto={`${formatearKBytes(foto.tamanoBytes)} de 1 MB`} />
        <StatusBadge
          testID={`badge-c15-${foto.id}`}
          tono={cumpleC15 ? 'ok' : 'error'}
          texto={cumpleC15 ? 'Tamaño válido' : 'Excede 1 MB'}
        />
        {ESTADO_ENVIO_VISIBLE[estadosEnvio[foto.id]] ? (
          <StatusBadge
            testID={`estado-envio-${foto.id}`}
            tono="error"
            texto={ESTADO_ENVIO_VISIBLE[estadosEnvio[foto.id]] as string}
          />
        ) : null}
      </View>
    );
  };

  const renderMiniatura = (foto: FotoEvidenciaDrt, idx: number, estiloImagen: object) => {
    const uriPreview = urisFotos[foto.id];
    return uriPreview ? (
      <Image
        testID={`miniatura-foto-${foto.id}`}
        source={{ uri: uriPreview }}
        style={estiloImagen}
        resizeMode="cover"
      />
    ) : (
      <View style={[estiloImagen, styles.miniaturaPlaceholder]}>
        <Text style={styles.miniaturaTexto}>#{idx + 1}</Text>
      </View>
    );
  };

  const renderBotonEliminar = (foto: FotoEvidenciaDrt, idx: number, estiloExtra?: object) => (
    <TouchableOpacity
      testID={`boton-eliminar-foto-${foto.id}`}
      style={[styles.botonEliminar, estiloExtra, soloLectura && { opacity: 0.4 }]}
      onPress={() => handleEliminarFoto(foto.id)}
      disabled={soloLectura}
      accessibilityRole="button"
      accessibilityLabel={`Eliminar foto ${idx + 1}`}
    >
      <Icono nombre="eliminar" color={TOKENS.rojo} />
    </TouchableOpacity>
  );

  const abrirVisor = (foto: FotoEvidenciaDrt) => {
    const uriPreview = urisFotos[foto.id];
    if (uriPreview) {
      setFotoAmpliada({ foto, uri: uriPreview });
    }
  };

  return (
    <View style={styles.contenedor}>
      <View
        testID="cabecera-galeria"
        style={[styles.cabecera, esTablet ? styles.cabeceraFila : styles.cabeceraColumna]}
      >
        <View style={esTablet ? { flex: 1 } : undefined}>
          <Text style={styles.titulo}>Fotos de evidencia</Text>
          <Text style={styles.subtitulo}>
            Cada foto lleva fecha, hora y sede, y se reduce a 1 MB como máximo.
          </Text>
          <Text testID="contador-fotos" style={[styles.contador, sinCupo && styles.contadorLleno]}>
            {`${fotos.length} de ${MAX_FOTOS_POR_SERVICIO} fotos`}
          </Text>
        </View>
        <View style={[styles.grupoBotonesCaptura, !esTablet && styles.grupoBotonesCelular]}>
          <TouchableOpacity
            testID="boton-capturar-camara"
            style={[
              styles.botonCapturar,
              !esTablet && styles.botonCelular,
              (deshabilitarCaptura || sinCupo) && { opacity: 0.5 },
            ]}
            onPress={() => handleCapturar('CAMARA')}
            disabled={deshabilitarCaptura}
            accessibilityRole="button"
            accessibilityLabel="Tomar foto con la cámara"
          >
            <View style={estiloFilaIcono}>
              <Icono nombre="camara" color={TOKENS.sobreColor} />
              <Text style={styles.textoBotonCapturar}>{procesando ? textoProgreso : 'Tomar foto'}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            testID="boton-seleccionar-galeria"
            style={[
              styles.botonGaleria,
              !esTablet && styles.botonCelular,
              (deshabilitarCaptura || sinCupo) && { opacity: 0.5 },
            ]}
            onPress={() => handleCapturar('GALERIA')}
            disabled={deshabilitarCaptura}
            accessibilityRole="button"
            accessibilityLabel="Elegir fotos de la galería"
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
            Aún no hay fotos. Use «Tomar foto» o «Galería» para agregar evidencias; en la galería puede elegir varias.
          </Text>
        </View>
      ) : esTablet ? (
        <View testID="grilla-fotos" style={styles.grilla}>
          {fotos.map((foto, idx) => (
            <View key={foto.id} testID={`tarjeta-foto-${foto.id}`} style={styles.celdaGrilla}>
              <TouchableOpacity
                testID={`ver-foto-${foto.id}`}
                onPress={() => abrirVisor(foto)}
                disabled={!urisFotos[foto.id]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Ver foto ${idx + 1} en grande`}
              >
                {renderMiniatura(foto, idx, styles.imagenGrilla)}
              </TouchableOpacity>
              {renderBotonEliminar(foto, idx, styles.botonEliminarGrilla)}
              <View style={styles.infoGrilla}>
                <Text style={styles.nombreFoto} numberOfLines={1}>
                  {foto.nombre || `Evidencia ${idx + 1}`}
                </Text>
                {renderBadgeTamano(foto)}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View testID="lista-fotos" style={styles.listaFotos}>
          {fotos.map((foto, idx) => {
            const uriPreview = urisFotos[foto.id];
            return (
              <View key={foto.id} testID={`tarjeta-foto-${foto.id}`} style={styles.tarjetaFoto}>
                <TouchableOpacity
                  testID={`ver-foto-${foto.id}`}
                  style={styles.areaPreview}
                  onPress={() => abrirVisor(foto)}
                  disabled={!uriPreview}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver foto ${idx + 1} en grande`}
                >
                  {renderMiniatura(foto, idx, styles.miniaturaImagen)}
                  <View style={styles.infoFoto}>
                    <Text style={styles.nombreFoto} numberOfLines={1}>
                      {foto.nombre || `Evidencia ${idx + 1}`}
                    </Text>
                    {renderBadgeTamano(foto)}
                    <Text style={styles.pistaAmpliar} numberOfLines={1}>
                      {uriPreview ? 'Toque para ampliar' : `Evidencia #${idx + 1}`}
                    </Text>
                  </View>
                </TouchableOpacity>
                {renderBotonEliminar(foto, idx)}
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
    gap: 8,
  },
  // Tablet: título a la izquierda y botones a la derecha.
  cabeceraFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  // Celular (360 dp): los botones van debajo del título, a todo el ancho.
  cabeceraColumna: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  contador: {
    fontSize: TOKENS.fs.nota,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginTop: 4,
  },
  contadorLleno: {
    color: TOKENS.rojo,
  },
  grupoBotonesCelular: {
    gap: 8,
  },
  botonCelular: {
    flex: 1,
    alignItems: 'center',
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
  // Se combina con el tamaño de la miniatura (lista o cuadrícula).
  miniaturaPlaceholder: {
    borderColor: TOKENS.rule,
    justifyContent: 'center',
    alignItems: 'center',
  },
  grilla: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  celdaGrilla: {
    width: 168,
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    padding: 6,
    gap: 6,
  },
  imagenGrilla: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.bg,
  },
  infoGrilla: {
    gap: 4,
  },
  botonEliminarGrilla: {
    position: 'absolute',
    top: 10,
    right: 10,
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
    minHeight: TOKENS.toque,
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
