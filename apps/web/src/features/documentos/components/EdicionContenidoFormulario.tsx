import { useState, type FormEvent, type ReactNode } from 'react';
import { CATALOGOS_TEXTO_DEFECTO, nombreUnidadMedida, type EdicionContenidoInforme } from '@gafer/contracts';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { useCorregirContenido } from '../api/use-documentos';
import {
  AMBITO_CONTENIDO,
  cambiosDelFormulario,
  formularioDesde,
  opcionesConActual,
  validarFormulario,
  type FormularioContenido,
  type InsumoFormulario,
} from '../model/edicion-contenido';
import { CARGOS } from './bloques-contenido';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const AYUDA_LISTA = 'Uno por línea.';

interface Props {
  documentoId: string;
  edicion: EdicionContenidoInforme;
  requiereClaveSupervisor: boolean;
  onCancelar: () => void;
  onGuardado: () => void;
}

/** Errores 400 del API (`cambios.insumos.0.lote`) con la misma clave que la validación local (`insumos.0.lote`). */
function erroresDelServidor(error: unknown): { campos: Record<string, string>; general: string | null } {
  if (!error) return { campos: {}, general: null };
  if (!(error instanceof ErrorApi)) return { campos: {}, general: mensajeDeError(error) };
  const campos = Object.fromEntries(Object.entries(error.campos).map(([ruta, mensaje]) => [ruta.replace(/^cambios\./, ''), mensaje]));
  if (Object.keys(campos).length > 0) return { campos, general: 'Revise los campos marcados.' };
  return { campos, general: error.tipo === 'validacion' ? error.mensajes.join(' ') : error.message };
}

/**
 * Corrección del contenido del informe por el Administrador o el Supervisor antes de aprobarlo (Spec §4). Solo se
 * envían las secciones cambiadas, con la versión leída: si otra persona guardó antes, el API responde 409 y lo escrito
 * se conserva. Cada campo cambiado queda en la auditoría.
 */
export function EdicionContenidoFormulario({ documentoId, edicion, requiereClaveSupervisor, onCancelar, onGuardado }: Props) {
  const [f, setF] = useState<FormularioContenido>(() => formularioDesde(edicion.valores));
  const [locales, setLocales] = useState<Record<string, string>>({});
  const [nuevoIntegrante, setNuevoIntegrante] = useState('');
  useCambiosSinGuardar([f, nuevoIntegrante], AMBITO_CONTENIDO);
  const [claveConfirmacion, setClaveConfirmacion] = useState('');
  const guardar = useCorregirContenido(documentoId);
  const servidor = erroresDelServidor(guardar.error);
  const errores = { ...locales, ...servidor.campos };
  const error = (campo: string) => errores[campo] ?? Object.entries(errores).find(([clave]) => clave.startsWith(`${campo}.`))?.[1];

  function cambiar(cambio: Partial<FormularioContenido>) {
    setF((previo) => ({ ...previo, ...cambio }));
    guardar.reset();
  }

  function cambiarInsumo(indice: number, cambio: Partial<InsumoFormulario>) {
    cambiar({ insumos: f.insumos.map((insumo, i) => (i === indice ? { ...insumo, ...cambio } : insumo)) });
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const cambios = cambiosDelFormulario(f, edicion.valores);
    const validacion = validarFormulario(cambios);
    if (requiereClaveSupervisor && !claveConfirmacion && Object.keys(cambios).length > 0) {
      validacion.claveConfirmacion = 'Confirme su contraseña de Supervisor para guardar correcciones.';
    }
    setLocales(validacion);
    if (Object.keys(validacion).length > 0) return;
    if (Object.keys(cambios).length === 0) {
      onCancelar();
      return;
    }
    guardar.mutate({
      version: edicion.version,
      cambios,
      ...(requiereClaveSupervisor ? { claveConfirmacion } : {}),
    }, {
      onSuccess: onGuardado,
      onError: (error) => toast.error(erroresDelServidor(error).general ?? mensajeDeError(error)),
    });
    setClaveConfirmacion('');
  }

  // Productos: los autorizados del servicio y los que ya figuran en el informe (aunque ya no estén autorizados).
  const productos = [
    ...edicion.valores.insumos.flatMap((i) => (i.insumoId ? [{ id: i.insumoId, nombre: i.nombre ?? 'Insumo registrado', unidad: i.unidad }] : [])),
    ...edicion.opciones.insumos,
  ].filter((p, i, todos) => todos.findIndex((q) => q.id === p.id) === i);
  const equipos = [
    ...edicion.valores.equipos.flatMap((e) => (e.equipoId ? [{ id: e.equipoId, nombre: e.nombre }] : [])),
    ...edicion.opciones.equipos,
  ].filter((e, i, todos) => todos.findIndex((q) => q.id === e.id) === i);
  const disponibles = edicion.opciones.personal.filter((p) => !f.personal.some((i) => i.personalId === p.id));

  const texto = (id: string, label: string, campo: keyof FormularioContenido, opciones: { ayuda?: string; area?: boolean; error?: string } = {}): ReactNode => {
    const mensaje = opciones.error ?? error(campo);
    const props = { ...ariaError(id, mensaje), value: f[campo] as string, onChange: (e: { target: { value: string } }) => cambiar({ [campo]: e.target.value }) };
    return (
      <Campo id={id} label={label} error={mensaje} ayuda={opciones.ayuda} ancho={opciones.area ? 'completo' : undefined}>
        {opciones.area ? <textarea rows={3} {...props} /> : <input type="text" {...props} />}
      </Campo>
    );
  };

  return (
    <form className="edicion-contenido" aria-label="Corregir contenido del informe" onSubmit={enviar} noValidate>
      <p className="documento-meta">
        Lo registrado por el técnico no se borra: cada cambio queda en la auditoría con su valor anterior y el nuevo.
      </p>

      <Bloque titulo="Datos del servicio">
        {texto('ec-areas', 'Áreas atendidas', 'areas')}
      </Bloque>

      <Bloque titulo="1. Diagnóstico">
        <Campo id="ec-estado-general" label="Estado general de áreas" error={error('diagnostico.estadoGeneral')}>
          <select {...ariaError('ec-estado-general', error('diagnostico.estadoGeneral'))} value={f.estadoGeneral} onChange={(e) => cambiar({ estadoGeneral: e.target.value })}>
            <option value="">Seleccione…</option>
            {opcionesConActual(edicion.opciones.estadosGenerales, f.estadoGeneral, CATALOGOS_TEXTO_DEFECTO['estados-generales']).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </Campo>
        <Campo id="ec-nivel" label="Nivel de infestación" error={error('diagnostico.nivelInfestacion')}>
          <select {...ariaError('ec-nivel', error('diagnostico.nivelInfestacion'))} value={f.nivelInfestacion} onChange={(e) => cambiar({ nivelInfestacion: e.target.value })}>
            <option value="">Seleccione…</option>
            {opcionesConActual(edicion.opciones.nivelesInfestacion, f.nivelInfestacion, CATALOGOS_TEXTO_DEFECTO['niveles-infestacion']).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </Campo>
        <Campo id="ec-tipo-infestacion" label="Tipo de infestación" error={error('diagnostico.tipoInfestacion')}>
          <select {...ariaError('ec-tipo-infestacion', error('diagnostico.tipoInfestacion'))} value={f.tipoInfestacion} onChange={(e) => cambiar({ tipoInfestacion: e.target.value })}>
            <option value="">Sin registrar</option>
            {opcionesConActual(edicion.opciones.tiposInfestacion, f.tipoInfestacion, CATALOGOS_TEXTO_DEFECTO['tipos-infestacion']).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </Campo>
        {texto('ec-hallazgos', 'Hallazgos', 'hallazgos', { area: true, ayuda: AYUDA_LISTA, error: error('diagnostico.hallazgos') })}
        {texto('ec-detalle', 'Detalle del diagnóstico', 'detalle', { area: true, error: error('diagnostico.detalle') })}
      </Bloque>

      <Bloque titulo="3. Productos utilizados" error={errores.insumos}>
        {f.insumos.length === 0 ? <p className="documento-meta">No hay insumos registrados.</p> : null}
        {f.insumos.map((insumo, i) => {
          const campo = (nombre: string) => error(`insumos.${i}.${nombre}`);
          const id = (nombre: string) => `ec-insumo-${i}-${nombre}`;
          return (
            <fieldset key={i} className="edicion-contenido__item ff-campo--completo">
              <legend>Insumo {i + 1}</legend>
              <Campo id={id('producto')} label="Producto" error={campo('insumoId')}>
                <select {...ariaError(id('producto'), campo('insumoId'))} value={insumo.insumoId} onChange={(e) => {
                  const producto = productos.find((p) => p.id === e.target.value);
                  cambiarInsumo(i, { insumoId: e.target.value, nombre: producto?.nombre ?? '', unidad: producto?.unidad ?? null });
                }}>
                  {insumo.insumoId === '' ? <option value="">Seleccione…</option> : null}
                  {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </Campo>
              <Campo id={id('lote')} label="Lote" error={campo('lote')}>
                <input type="text" {...ariaError(id('lote'), campo('lote'))} value={insumo.lote} onChange={(e) => cambiarInsumo(i, { lote: e.target.value })} />
              </Campo>
              <Campo id={id('vencimiento')} label="Vencimiento" error={campo('vencimiento')}>
                <CampoFecha {...ariaError(id('vencimiento'), campo('vencimiento'))} valor={insumo.vencimiento} atajos={[]} onCambiar={(vencimiento) => cambiarInsumo(i, { vencimiento })} />
              </Campo>
              <Campo id={id('cantidad')} label={insumo.unidad ? `Cantidad (${nombreUnidadMedida(insumo.unidad)})` : 'Cantidad'} error={campo('cantidad')}>
                <input type="number" inputMode="decimal" min="0" step="any" {...ariaError(id('cantidad'), campo('cantidad'))} value={insumo.cantidad} onChange={(e) => cambiarInsumo(i, { cantidad: e.target.value })} />
              </Campo>
              <Campo id={id('concentracion')} label="Concentración" error={campo('concentracion')}>
                <input type="text" {...ariaError(id('concentracion'), campo('concentracion'))} value={insumo.concentracion} onChange={(e) => cambiarInsumo(i, { concentracion: e.target.value })} />
              </Campo>
              <Campo id={id('dosis')} label="Dosis" error={campo('dosis')}>
                <input type="text" {...ariaError(id('dosis'), campo('dosis'))} value={insumo.dosis} onChange={(e) => cambiarInsumo(i, { dosis: e.target.value })} />
              </Campo>
              <Campo id={id('zonas')} label="Zonas tratadas" error={campo('zonas')} ancho="completo">
                <input type="text" {...ariaError(id('zonas'), campo('zonas'))} value={insumo.zonas} onChange={(e) => cambiarInsumo(i, { zonas: e.target.value })} />
              </Campo>
              <div className="edicion-contenido__acciones-item">
                <Button type="button" variant="secondary" onClick={() => cambiar({ insumos: f.insumos.filter((_, j) => j !== i) })}>
                  Quitar insumo {i + 1}
                </Button>
              </div>
            </fieldset>
          );
        })}
        {productos.length > 0 ? (
          <div className="edicion-contenido__acciones-item">
            <Button type="button" variant="secondary" onClick={() => cambiar({
              insumos: [...f.insumos, { insumoId: productos[0].id, nombre: productos[0].nombre, unidad: productos[0].unidad ?? null, lote: '', vencimiento: '', cantidad: '', concentracion: '', dosis: '', zonas: '' }],
            })}>
              Agregar insumo
            </Button>
          </div>
        ) : null}
      </Bloque>

      <Bloque titulo="4. Equipos y método de aplicación" error={error('equipos')}>
        {equipos.length > 0 ? (
          <div className="ff-campo ff-campo--completo">
            <span className="ff-campo__label" id="ec-equipos-label">Equipos utilizados</span>
            <div className="ff-checks" role="group" aria-labelledby="ec-equipos-label">
              {equipos.map((e) => (
                <label key={e.id} className="ff-check">
                  <input
                    type="checkbox"
                    checked={f.equipos.includes(e.id)}
                    onChange={(ev) => cambiar({ equipos: ev.target.checked ? [...f.equipos, e.id] : f.equipos.filter((x) => x !== e.id) })}
                  />
                  {e.nombre}
                </label>
              ))}
            </div>
          </div>
        ) : <p className="documento-meta">El servicio no tiene equipos asignados.</p>}
        {texto('ec-metodos', 'Método de aplicación', 'metodos', {
          area: true,
          ayuda: `${AYUDA_LISTA} Métodos del catálogo: ${(edicion.opciones.metodos ?? CATALOGOS_TEXTO_DEFECTO['metodos-aplicacion']).join(', ')}.`,
        })}
      </Bloque>

      <Bloque titulo="5. Condiciones ambientales">
        {texto('ec-temperatura', 'Temperatura (°C)', 'temperatura', { error: error('condicionesAmbientales.temperatura') })}
        {texto('ec-humedad', 'Humedad relativa (%)', 'humedad', { error: error('condicionesAmbientales.humedad') })}
        {texto('ec-viento', 'Viento (km/h)', 'viento', { error: error('condicionesAmbientales.viento') })}
      </Bloque>

      <Bloque titulo="6. Acciones correctivas">
        {texto('ec-acciones', 'Acciones correctivas', 'accionesCorrectivas', { area: true, ayuda: AYUDA_LISTA })}
      </Bloque>

      <Bloque titulo="7. Observaciones y recomendaciones">
        {texto('ec-observaciones', 'Observaciones', 'observaciones', { area: true, ayuda: AYUDA_LISTA })}
        {texto('ec-recomendaciones', 'Recomendaciones', 'recomendaciones', { area: true, ayuda: AYUDA_LISTA })}
      </Bloque>

      <Bloque titulo="8. Personal que intervino" error={error('personal')}>
        <ul className="edicion-contenido__personal ff-campo--completo">
          {f.personal.map((p, i) => (
            <li key={`${p.actual ?? 'nuevo'}-${p.personalId ?? i}`}>
              <span>{p.cargo ? `${p.nombre} · ${CARGOS[p.cargo] ?? p.cargo}` : p.nombre}</span>
              <Button type="button" variant="secondary" onClick={() => cambiar({ personal: f.personal.filter((_, j) => j !== i) })}>
                Quitar a {p.nombre}
              </Button>
            </li>
          ))}
        </ul>
        {disponibles.length > 0 ? (
          <div className="edicion-contenido__agregar ff-campo--completo">
            <Campo id="ec-integrante" label="Agregar del personal activo">
              <select id="ec-integrante" value={nuevoIntegrante} onChange={(e) => setNuevoIntegrante(e.target.value)}>
                <option value="">Seleccione…</option>
                {disponibles.map((p) => <option key={p.id} value={p.id}>{p.cargo ? `${p.nombre} · ${CARGOS[p.cargo] ?? p.cargo}` : p.nombre}</option>)}
              </select>
            </Campo>
            <Button type="button" variant="secondary" disabled={nuevoIntegrante === ''} onClick={() => {
              const persona = disponibles.find((p) => p.id === nuevoIntegrante);
              if (!persona) return;
              cambiar({ personal: [...f.personal, { personalId: persona.id, nombre: persona.nombre, cargo: persona.cargo }] });
              setNuevoIntegrante('');
            }}>
              Agregar
            </Button>
          </div>
        ) : null}
      </Bloque>

      {requiereClaveSupervisor ? (
        <Campo id="ec-clave-confirmacion" label="Confirme su contraseña de Supervisor" error={errores.claveConfirmacion} obligatorio>
          <input
            {...ariaError('ec-clave-confirmacion', errores.claveConfirmacion)}
            type="password"
            autoComplete="current-password"
            required
            disabled={guardar.isPending}
            value={claveConfirmacion}
            onChange={(ev) => {
              setClaveConfirmacion(ev.target.value);
              setLocales((prev) => {
                if (!('claveConfirmacion' in prev)) return prev;
                const next = { ...prev };
                delete next.claveConfirmacion;
                return next;
              });
              guardar.reset();
            }}
          />
        </Campo>
      ) : null}

      {servidor.general || Object.keys(locales).length > 0 ? (
        <p className="documento-error" role="alert">{servidor.general ?? 'Revise los campos marcados.'}</p>
      ) : null}

      <div className="edicion-contenido__acciones">
        <Button type="submit" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar correcciones'}</Button>
        <Button type="button" variant="secondary" onClick={onCancelar} disabled={guardar.isPending}>Cancelar</Button>
      </div>
    </form>
  );
}
