import { useState, type FormEvent, type ReactNode } from 'react';
import { NOMBRES_ANEXO_INSUMO, TIPOS_ANEXO_INSUMO, type EdicionSeleccionPdfInforme, type ImagenInforme } from '@gafer/contracts';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { ArrowLeft, ArrowRight, Plus, Trash2 } from 'lucide-react';
import { BotonIcono } from '../../../shared/ui/atoms/BotonIcono';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque } from '../../../shared/ui/molecules/FormFields';
import { useGuardarSeleccionPdf, useSeleccionPdf } from '../api/use-documentos';
import {
  agregarFoto,
  ETIQUETAS_CAMBIO_SELECCION,
  formularioSeleccion,
  moverFoto,
  quitarFoto,
  restablecerFotos,
  solicitudDelFormulario,
  textoValorSeleccion,
  type FormularioSeleccion,
} from '../model/seleccion-pdf';
import { CargandoDocumentos, ErrorLecturaDocumentos } from './EstadoConsultaDocumentos';
import { ImagenInformeMiniatura } from './ImagenInformeMiniatura';
import './contenido-informe.css';
import { toast } from '../../../shared/lib/toast';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';
import { AMBITO_CONTENIDO } from '../model/edicion-contenido';

type Momento = (iso: string) => string;

const AVISO_GUARDADO = 'Selección guardada. El PDF la aplicará al aprobar el informe.';
/** E3: qué hace «Volver al orden de captura». */
const AYUDA_ORDEN_CAPTURA = 'Restablece el orden en que el técnico tomó las fotos.';

function nombresAnexos(tipos: readonly string[]): string {
  return tipos.length ? tipos.map((t) => NOMBRES_ANEXO_INSUMO[t as keyof typeof NOMBRES_ANEXO_INSUMO] ?? t).join(', ') : 'ninguno';
}

function textoFotos(e: EdicionSeleccionPdfInforme): string {
  const n = e.fotos.fotosSeleccionadas.length;
  if (e.fotos.disponibles.length === 0) return 'La inspección no registró fotografías.';
  const cuantas = n === 1 ? '1 fotografía' : `${n} fotografías`;
  if (e.fotos.personalizada) return n === 0 ? 'No se eligieron fotografías para el PDF.' : `${cuantas} elegidas en la revisión.`;
  return `${cuantas}, por orden de captura (aún no se eligieron).`;
}

function mensajeError(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ErrorApi && error.tipo === 'validacion') return error.mensajes.join(' ');
  return error instanceof ErrorApi ? error.message : mensajeDeError(error);
}

function Resumen({ e, documentoId, momento }: { e: EdicionSeleccionPdfInforme; documentoId: string; momento: Momento }) {
  const porId = new Map(e.fotos.disponibles.map((f) => [f.id, f]));
  const elegidas = e.fotos.fotosSeleccionadas.flatMap((id) => porId.get(id) ?? []);
  return (
    <>
      <div className="contenido-informe__bloque">
        <h3>Licencia sanitaria de GAFER</h3>
        <p className="documento-meta">{e.incluirLicenciaSanitaria ? 'Incluida en la selección' : 'Excluida de la selección'}</p>
      </div>
      <div className="contenido-informe__bloque">
        <h3>Anexos de los productos</h3>
        {e.anexos.length ? (
          <ul>{e.anexos.map((a, i) => <li key={a.insumoId ?? i}>{`${a.producto || 'Insumo'}: ${nombresAnexos(a.incluidos)}`}</li>)}</ul>
        ) : <p className="documento-meta">La inspección no registró insumos con anexos.</p>}
      </div>
      <div className="contenido-informe__bloque">
        <h3>Panel fotográfico</h3>
        <p className="documento-meta">{textoFotos(e)}</p>
        {elegidas.length ? (
          <ol className="contenido-informe__galeria" aria-label="Fotografías del PDF">
            {elegidas.map((f) => <ImagenInformeMiniatura key={f.id} documentoId={documentoId} imagen={f} momento={momento} />)}
          </ol>
        ) : null}
      </div>
      {e.cambios.length ? (
        <div className="contenido-informe__bloque">
          <h3>Cambios registrados</h3>
          <ol className="documento-historial" aria-label="Cambios de anexos y fotografías">
            {e.cambios.map((c, i) => (
              <li key={`${c.fecha}-${c.campo}-${i}`} className="documento-historial__item">
                <span className="documento-historial__cambio">{ETIQUETAS_CAMBIO_SELECCION[c.campo] ?? c.campo}</span>
                <span className="documento-motivo">{`${textoValorSeleccion(c.campo, c.anterior)} → ${textoValorSeleccion(c.campo, c.nuevo)}`}</span>
                <span className="documento-meta">
                  {c.actorUsuario} · {c.actorRol} · <time className="tabular" dateTime={c.fecha}>{momento(c.fecha)}</time>
                </span>
                {c.autorizadoPor ? <span className="documento-meta">{`Autorizado por ${c.autorizadoPor.usuario} (${c.autorizadoPor.rol})`}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}

interface FormularioProps {
  documentoId: string;
  edicion: EdicionSeleccionPdfInforme;
  momento: Momento;
  onCancelar: () => void;
  onGuardado: () => void;
}

function Formulario({ documentoId, edicion, momento, onCancelar, onGuardado }: FormularioProps) {
  const [f, setF] = useState<FormularioSeleccion>(() => formularioSeleccion(edicion));
  useCambiosSinGuardar(f, AMBITO_CONTENIDO);
  const guardar = useGuardarSeleccionPdf(documentoId);
  const error = mensajeError(guardar.error);
  const { maximo } = edicion.fotos;
  const porId = new Map(edicion.fotos.disponibles.map((x) => [x.id, x]));
  const elegidas = f.fotos.flatMap((id) => porId.get(id) ?? []);
  const restantes = edicion.fotos.disponibles.filter((x) => !f.fotos.includes(x.id));

  function cambiar(nuevo: FormularioSeleccion) {
    setF(nuevo);
    guardar.reset();
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const solicitud = solicitudDelFormulario(f, edicion);
    if (!solicitud) {
      onCancelar();
      return;
    }
    guardar.mutate(solicitud, { onSuccess: onGuardado });
  }

  const miniatura = (imagen: ImagenInforme, controles: ReactNode) => (
    <ImagenInformeMiniatura key={imagen.id} documentoId={documentoId} imagen={imagen} momento={momento}>
      <div className="seleccion-pdf__controles">{controles}</div>
    </ImagenInformeMiniatura>
  );

  return (
    <form className="edicion-contenido" aria-label="Elegir anexos y fotografías del PDF" onSubmit={enviar} noValidate>
      <Bloque titulo="Licencia sanitaria de GAFER">
        <label className="ff-check ff-campo--completo">
          <input
            type="checkbox"
            checked={f.incluirLicenciaSanitaria}
            onChange={(ev) => cambiar({ ...f, incluirLicenciaSanitaria: ev.target.checked })}
          />
          Incluir licencia sanitaria de GAFER
        </label>
      </Bloque>
      <Bloque titulo="Anexos de los productos">
        {edicion.anexos.length === 0 ? <p className="documento-meta ff-campo--completo">La inspección no registró insumos con anexos.</p> : null}
        {edicion.anexos.map((a, i) => {
          const id = `sp-anexo-${i}`;
          const incluidos = a.insumoId ? f.anexos[a.insumoId] ?? [] : a.incluidos;
          return (
            <div key={a.insumoId ?? i} className="ff-campo ff-campo--completo">
              <span className="ff-campo__label" id={id}>{`${a.producto || 'Insumo'}${a.registroDigesa ? ` · ${a.registroDigesa}` : ''}`}</span>
              {a.disponibles.length === 0 ? <p className="documento-meta">No tiene anexos en la biblioteca.</p> : (
                <div className="ff-checks" role="group" aria-labelledby={id}>
                  {TIPOS_ANEXO_INSUMO.filter((t) => a.disponibles.includes(t)).map((tipo) => (
                    <label key={tipo} className="ff-check">
                      <input
                        type="checkbox"
                        aria-label={`${NOMBRES_ANEXO_INSUMO[tipo]} de ${a.producto || 'el insumo'}`}
                        checked={incluidos.includes(tipo)}
                        disabled={!a.insumoId}
                        onChange={(ev) => a.insumoId && cambiar({
                          ...f,
                          anexos: { ...f.anexos, [a.insumoId]: ev.target.checked ? [...incluidos, tipo] : incluidos.filter((x) => x !== tipo) },
                        })}
                      />
                      {NOMBRES_ANEXO_INSUMO[tipo]}
                    </label>
                  ))}
                </div>
              )}
              {!a.insumoId ? <p className="documento-meta">Registro anterior: se adjuntan todos sus anexos.</p> : null}
            </div>
          );
        })}
      </Bloque>

      <Bloque titulo={`Fotografías del PDF (${elegidas.length} de ${maximo} como máximo, 4 por hoja)`}>
        <p className="documento-meta ff-campo--completo">Se imprimen en este orden, de izquierda a derecha. Use las flechas para cambiarlo.</p>
        {elegidas.length ? (
          <ol className="contenido-informe__galeria ff-campo--completo" aria-label="Fotografías elegidas">
            {elegidas.map((x, i) => miniatura(x, (
              <>
                <BotonIcono icono={ArrowLeft} etiqueta={`Mover ${x.etiqueta} antes`} disabled={i === 0} onClick={() => cambiar(moverFoto(f, i, -1))} />
                <BotonIcono icono={ArrowRight} etiqueta={`Mover ${x.etiqueta} después`} disabled={i === elegidas.length - 1} onClick={() => cambiar(moverFoto(f, i, 1))} />
                <BotonIcono className="seleccion-pdf__quitar" icono={Trash2} etiqueta={`Quitar ${x.etiqueta} del PDF`} onClick={() => cambiar(quitarFoto(f, x.id))} />
              </>
            )))}
          </ol>
        ) : <p className="documento-meta ff-campo--completo">No hay fotografías elegidas: el panel fotográfico del PDF quedará vacío.</p>}
        {restantes.length ? (
          <>
            <h4 className="ff-campo--completo">No incluidas</h4>
            <ul className="contenido-informe__galeria ff-campo--completo" aria-label="Fotografías no incluidas">
              {restantes.map((x) => miniatura(x, (
                <BotonIcono icono={Plus} etiqueta={`Agregar ${x.etiqueta} al PDF`} disabled={f.fotos.length >= maximo} onClick={() => cambiar(agregarFoto(f, x.id, maximo))} />
              )))}
            </ul>
          </>
        ) : null}
        {edicion.fotos.disponibles.length ? (
          <div className="seleccion-pdf__orden ff-campo--completo">
            <Button
              type="button"
              tamano="chico"
              title={AYUDA_ORDEN_CAPTURA}
              variant="secondary"
              aria-describedby="seleccion-orden-captura-ayuda"
              onClick={() => cambiar(restablecerFotos(f, edicion))}
            >
              Volver al orden de captura
            </Button>
            <span id="seleccion-orden-captura-ayuda" className="ff-campo__ayuda">{AYUDA_ORDEN_CAPTURA}</span>
          </div>
        ) : null}
      </Bloque>

      {error ? <p className="documento-error" role="alert">{error}</p> : null}

      <div className="edicion-contenido__acciones">
        <Button type="submit" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar selección'}</Button>
        <Button type="button" variant="secondary" onClick={onCancelar} disabled={guardar.isPending}>Cancelar</Button>
      </div>
    </form>
  );
}

/**
 * Spec §4, §6.1, §9: qué anexos de la biblioteca y qué fotografías (hasta 20, en su orden) lleva el PDF del informe.
 * Antes de aprobar, el Administrador o el Supervisor las elige; sin elegir, el PDF lleva todos los anexos y las
 * primeras fotografías por orden de captura. Cada cambio queda en la auditoría.
 */
export function SeleccionPdfSeccion({ id, momento, onGuardado }: { id: string; momento: Momento; onGuardado?: () => void }) {
  const consulta = useSeleccionPdf(id);
  const [editando, setEditando] = useState(false);
  const datos = consulta.data;
  return (
    <section className="documento-seccion contenido-informe" aria-labelledby="seleccion-pdf-titulo">
      <div className="contenido-informe__cabecera">
        <h2 id="seleccion-pdf-titulo">Anexos y fotografías del PDF</h2>
        {datos?.editable && !editando ? (
          <Button type="button" variant="secondary" onClick={() => setEditando(true)}>
            Elegir anexos y fotografías
          </Button>
        ) : null}
      </div>
      {datos && !datos.editable && datos.motivoNoEditable ? <p className="documento-meta">{datos.motivoNoEditable}</p> : null}
      {consulta.isPending ? <CargandoDocumentos mensaje="Cargando anexos y fotografías…" /> : null}
      {consulta.isError ? (
        <ErrorLecturaDocumentos error={consulta.error} recurso="los anexos y las fotografías del PDF" onReintentar={() => void consulta.refetch()} />
      ) : null}
      {datos && editando && datos.editable ? (
        <Formulario
          documentoId={id}
          edicion={datos}
          momento={momento}
          onCancelar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false);
            toast.exito(AVISO_GUARDADO);
            onGuardado?.();
          }}
        />
      ) : datos ? <Resumen e={datos} documentoId={id} momento={momento} /> : null}
    </section>
  );
}
