import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { AltaFormLayout } from '../components/AltaForm';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo, Opciones, ariaError } from '../../../shared/ui/molecules/FormFields';
import '../../../shared/ui/molecules/confirm-dialog.css';
import { ANTICIPACION_ALERTA_POR_DEFECTO } from '../model/cliente-mapper';
import { LARGO_MAXIMO_CLAVE_CAMPO, LARGO_MAXIMO_VALOR_CAMPO, type CampoAdicional } from '../model/campos-adicionales';
import { normalizarCodigo, validarCliente, type DatosCliente, type Errores } from '../model/validaciones';

interface Props {
  giros: string[];
  /** Con `inicial` el formulario edita la ficha: código corto y RUC quedan fijos (§2). */
  inicial?: DatosCliente;
  anticipacionInicial?: number;
  /** Operación en curso: se deshabilitan los botones. */
  enviando?: boolean;
  /** Errores por campo devueltos por el servidor (400/409). */
  erroresServidor?: Errores<keyof DatosCliente>;
  /** Error del servidor que no corresponde a un campo. */
  errorGeneral?: string | null;
  onRegistrar: (datos: DatosCliente, anticipacionAlertaDias: number) => void;
  onAgregarGiro?: (nuevoGiro: string) => Promise<void>;
  onCancelar?: () => void;
  onCambioPendiente?: (pendiente: boolean) => void;
}

const ANTICIPACIONES = [15, 30, 45, 60, 90];
const SIN_ERRORES: Errores<keyof DatosCliente> = {};
const CONTACTOS_ADICIONALES = [
  { clave: 'telefonosAdicionales', etiqueta: 'Teléfono adicional', tipo: 'tel', maxLength: 11 },
  { clave: 'correosAdicionales', etiqueta: 'Correo adicional', tipo: 'email', maxLength: undefined },
] as const;

const INICIAL: DatosCliente = {
  razonSocial: '',
  ruc: '',
  codigoCorto: '',
  direccionFiscal: '',
  giro: '',
  contactoNombre: '',
  contactoCargo: '',
  contactoTelefono: '',
  contactoCorreo: '',
  estado: 'ACTIVO',
};

function DialogoNuevoGiro({ onGuardar, onCerrar }: { onGuardar: (giro: string) => Promise<void>; onCerrar: () => void }) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<string>();
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;
    const disparador = document.activeElement;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    campo.current?.focus();
    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador instanceof HTMLElement && disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, []);

  function cerrar() {
    if (!guardando) onCerrar();
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    const giro = nombre.trim();
    if (!giro) {
      setError('Ingrese el nombre del giro.');
      campo.current?.focus();
      return;
    }
    setError(undefined);
    setGuardando(true);
    try {
      await onGuardar(giro);
      onCerrar();
    } catch (motivo) {
      setError(mensajeDeError(motivo));
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="confirm-dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      onCancel={(evento) => { evento.preventDefault(); cerrar(); }}
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault();
          cerrar();
        }
      }}
      onClick={(evento) => { if (evento.target === evento.currentTarget) cerrar(); }}
    >
      <form className="confirm-dialog__panel alta-form__giro-dialogo" onSubmit={guardar} noValidate aria-busy={guardando}>
        <div className="alta-form__giro-encabezado">
          <h2 id={`${id}-titulo`} className="confirm-dialog__titulo">Nuevo giro</h2>
          <Button type="button" variant="secondary" aria-label="Cerrar" disabled={guardando} onClick={cerrar}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
        <Campo id={`${id}-nombre`} label="Nombre del giro" obligatorio error={error}>
          <input
            {...ariaError(`${id}-nombre`, error)}
            ref={campo}
            type="text"
            required
            readOnly={guardando}
            value={nombre}
            onChange={(evento) => { setNombre(evento.target.value); setError(undefined); }}
          />
        </Campo>
        <div className="confirm-dialog__acciones">
          <Button type="button" variant="secondary" disabled={guardando} onClick={cerrar}>Cancelar</Button>
          <Button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar giro'}</Button>
        </div>
      </form>
    </dialog>
  );
}

/** Alta y edición de la ficha del cliente — spec §3 y §7.1. Solo el Administrador llega acá (§12). */
export function NuevoClientePage({
  giros,
  inicial,
  anticipacionInicial = ANTICIPACION_ALERTA_POR_DEFECTO,
  enviando = false,
  erroresServidor = SIN_ERRORES,
  errorGeneral = null,
  onRegistrar,
  onAgregarGiro,
  onCancelar,
  onCambioPendiente,
}: Props) {
  const edicion = inicial !== undefined;
  const [datos, setDatos] = useState<DatosCliente>(inicial ?? INICIAL);
  const [anticipacion, setAnticipacion] = useState(anticipacionInicial);
  const [intentado, setIntentado] = useState(false);
  const [agregandoGiro, setAgregandoGiro] = useState(false);
  const base = inicial ?? INICIAL;
  const cambioPendiente = anticipacion !== anticipacionInicial ||
    (Object.keys(datos) as Array<keyof DatosCliente>).some((campo) => {
      const actual = datos[campo];
      return actual !== base[campo] && !(base[campo] === undefined && Array.isArray(actual) && actual.length === 0);
    });
  useEffect(() => onCambioPendiente?.(cambioPendiente), [onCambioPendiente, cambioPendiente]);

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosCliente>>([]);
  useEffect(() => setCorregidos([]), [erroresServidor]);

  const errores = validarCliente(datos, { edicion });
  const delServidor: Errores<keyof DatosCliente> = {};
  for (const campo of Object.keys(erroresServidor) as Array<keyof DatosCliente>) {
    if (!corregidos.includes(campo)) delServidor[campo] = erroresServidor[campo];
  }
  const visibles = { ...(intentado ? errores : {}), ...delServidor };
  const aviso = errorGeneral ?? (Object.values(delServidor).filter(Boolean).join(' ') || null);

  const girosOpciones = datos.giro !== '' && !giros.includes(datos.giro) ? [datos.giro, ...giros] : giros;
  const anticipaciones = ANTICIPACIONES.includes(anticipacion) ? ANTICIPACIONES : [...ANTICIPACIONES, anticipacion].sort((a, b) => a - b);

  function set<K extends keyof DatosCliente>(campo: K, valor: DatosCliente[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
  }

  const campos = datos.camposAdicionales ?? [];
  function setCampo(i: number, cambio: Partial<CampoAdicional>) {
    set(
      'camposAdicionales',
      campos.map((c, j) => (j === i ? { ...c, ...cambio } : c)),
    );
  }

  function registrar() {
    setIntentado(true);
    if (enviando || Object.keys(errores).length > 0) return;
    onRegistrar(
      {
        ...datos,
        razonSocial: datos.razonSocial.trim(),
        direccionFiscal: datos.direccionFiscal.trim(),
        contactoCorreo: datos.contactoCorreo.trim(),
      },
      anticipacion,
    );
  }

  const formulario = (
    <AltaFormLayout
      code={edicion ? `FICHA DE CLIENTE · ${datos.codigoCorto} · §3` : 'ALTA DE CLIENTE · §7.1'}
      title={edicion ? 'Editar ficha del cliente' : 'Nuevo cliente'}
      meta={
        edicion
          ? 'Mantenimiento · solo Administrador · los documentos ya emitidos no cambian'
          : 'Mantenimiento · solo Administrador · el cliente queda listo para crearle sedes y servicios'
      }
      textoConfirmar={edicion ? 'Guardar ficha' : 'Registrar cliente'}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={enviando}
      errorGeneral={aviso}
      onSubmit={registrar}
      onCancelar={onCancelar}
    >
      <Bloque titulo="Datos de la empresa">
        <Campo id="cli-razon" label="Razón social" obligatorio error={visibles.razonSocial} ancho="completo">
          <input
            {...ariaError('cli-razon', visibles.razonSocial)}
            required
            type="text"
            value={datos.razonSocial}
            onChange={(e) => set('razonSocial', e.target.value)}
            placeholder="Ej.: Empresa Demo S.A.C."
            autoComplete="organization"
          />
        </Campo>
        <Campo
          id="cli-ruc"
          label="RUC"
          obligatorio={!edicion}
          error={edicion ? undefined : visibles.ruc}
          ayuda={
            edicion ? 'No se puede cambiar una vez registrado.' : '11 dígitos. Las personas naturales se registran como sede del cliente VARIOS.'
          }
        >
          <input
            {...ariaError('cli-ruc', edicion ? undefined : visibles.ruc)}
            required={!edicion}
            className="ff-campo__mono"
            type="text"
            inputMode="numeric"
            maxLength={11}
            disabled={edicion}
            value={datos.ruc}
            onChange={(e) => set('ruc', e.target.value.replace(/\D/g, ''))}
            placeholder="Ej.: 20000000001"
          />
        </Campo>
        <Campo
          id="cli-codigo"
          label="Código corto"
          obligatorio={!edicion}
          error={edicion ? undefined : visibles.codigoCorto}
          ayuda={
            edicion
              ? 'No se puede cambiar: arma la numeración de todos sus documentos.'
              : '3 a 20 caracteres en mayúsculas (letras, números, _ o -). Se usa en la numeración: INFORME-CÓDIGO-N°-AÑO.'
          }
        >
          <input
            {...ariaError('cli-codigo', edicion ? undefined : visibles.codigoCorto)}
            required={!edicion}
            className="ff-campo__mono"
            type="text"
            maxLength={20}
            disabled={edicion}
            value={datos.codigoCorto}
            onChange={(e) => set('codigoCorto', normalizarCodigo(e.target.value))}
            placeholder="Ej.: DEMO"
          />
        </Campo>
        <Campo id="cli-direccion" label="Dirección fiscal" obligatorio error={visibles.direccionFiscal} ancho="completo">
          <input
            {...ariaError('cli-direccion', visibles.direccionFiscal)}
            required
            type="text"
            value={datos.direccionFiscal}
            onChange={(e) => set('direccionFiscal', e.target.value)}
            placeholder="Ej.: Av. Principal 123, distrito, provincia"
          />
        </Campo>
        <Campo id="cli-giro" label="Giro del negocio" obligatorio error={visibles.giro} ayuda="Se edita en Mantenimiento → Catálogos de texto.">
          <div className="alta-form__giro">
            <select {...ariaError('cli-giro', visibles.giro)} required value={datos.giro} onChange={(e) => set('giro', e.target.value)}>
              <option value="">Seleccione un giro…</option>
              {girosOpciones.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            {onAgregarGiro ? (
              <Button
                type="button"
                variant="secondary"
                aria-haspopup="dialog"
                disabled={enviando}
                onClick={(evento) => { evento.currentTarget.focus(); setAgregandoGiro(true); }}
              >
                + Nuevo giro
              </Button>
            ) : null}
          </div>
        </Campo>
        {edicion ? (
          <Opciones
            nombre="Estado"
            valor={datos.estado}
            opciones={[
              { valor: 'ACTIVO', etiqueta: 'Activo' },
              { valor: 'INACTIVO', etiqueta: 'Inactivo' },
            ]}
            onCambiar={(v) => set('estado', v)}
          />
        ) : null}
      </Bloque>

      <Bloque titulo="Contacto principal">
        <Campo id="cli-contacto-nombre" label="Nombre" obligatorio error={visibles.contactoNombre}>
          <input
            {...ariaError('cli-contacto-nombre', visibles.contactoNombre)}
            required
            type="text"
            value={datos.contactoNombre}
            onChange={(e) => set('contactoNombre', e.target.value)}
            placeholder="Ej.: Nombre Apellido"
          />
        </Campo>
        <Campo id="cli-contacto-cargo" label="Cargo" obligatorio error={visibles.contactoCargo}>
          <input
            {...ariaError('cli-contacto-cargo', visibles.contactoCargo)}
            required
            type="text"
            value={datos.contactoCargo}
            onChange={(e) => set('contactoCargo', e.target.value)}
            placeholder="Ej.: Jefe de Calidad"
          />
        </Campo>
        <Campo id="cli-contacto-telefono" label="Teléfono" obligatorio error={visibles.contactoTelefono}>
          <input
            {...ariaError('cli-contacto-telefono', visibles.contactoTelefono)}
            required
            type="tel"
            inputMode="tel"
            maxLength={11}
            value={datos.contactoTelefono}
            onChange={(e) => set('contactoTelefono', e.target.value)}
            placeholder="Ej.: 900000000"
          />
        </Campo>
        <Campo id="cli-contacto-correo" label="Correo" obligatorio error={visibles.contactoCorreo}>
          <input
            {...ariaError('cli-contacto-correo', visibles.contactoCorreo)}
            required
            type="email"
            value={datos.contactoCorreo}
            onChange={(e) => set('contactoCorreo', e.target.value)}
            placeholder="Ej.: contacto@empresa.pe"
          />
        </Campo>
        {CONTACTOS_ADICIONALES.map(({ clave, etiqueta, tipo, maxLength }) => {
          const valores = datos[clave] ?? [];
          return (
            <div key={clave} className="ff-campo">
              {valores.map((valor, i) => {
                const id = `cli-${clave}-${i}`;
                const label = `${etiqueta} ${i + 1}`;
                const error = (visibles as Record<string, string | undefined>)[`${clave}.${i}`];
                return (
                  <Campo key={id} id={id} label={label} error={error}>
                    <input
                      {...ariaError(id, error)}
                      type={tipo}
                      maxLength={maxLength}
                      value={valor}
                      onChange={(e) => set(clave, valores.map((actual, j) => (j === i ? e.target.value : actual)))}
                    />
                    <div>
                      <button type="button" className="alta-enlace" aria-label={`Quitar ${label.toLowerCase()}`} onClick={() => set(clave, valores.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    </div>
                  </Campo>
                );
              })}
              <div>
                <button type="button" className="alta-enlace" onClick={() => set(clave, [...valores, ''])}>
                  Agregar {etiqueta.toLowerCase()}
                </button>
              </div>
            </div>
          );
        })}
      </Bloque>

      <Bloque titulo="Campos adicionales (opcional)" error={visibles.camposAdicionales}>
        <p className="ff-campo ff-campo--completo">Datos propios de este cliente que no tienen un campo fijo (por ejemplo, sector o turno de atención).</p>
        {campos.map((campo, i) => (
          <div key={i} className="ff-campo ff-campo--completo">
            <div className="alta-campo-extra__fila">
              <input
                type="text"
                aria-label={`Nombre del campo ${i + 1}`}
                placeholder="Nombre del campo"
                maxLength={LARGO_MAXIMO_CLAVE_CAMPO}
                value={campo.clave}
                onChange={(e) => setCampo(i, { clave: e.target.value })}
              />
              <input
                type="text"
                aria-label={`Valor del campo ${i + 1}`}
                placeholder="Valor"
                maxLength={LARGO_MAXIMO_VALOR_CAMPO}
                value={campo.valor}
                onChange={(e) => setCampo(i, { valor: e.target.value })}
              />
              <button
                type="button"
                className="alta-enlace"
                aria-label={`Quitar campo ${campo.clave.trim() || i + 1}`}
                onClick={() => set('camposAdicionales', campos.filter((_, j) => j !== i))}
              >
                Quitar
              </button>
            </div>
          </div>
        ))}
        <div className="ff-campo ff-campo--completo">
          <button type="button" className="alta-enlace" onClick={() => set('camposAdicionales', [...campos, { clave: '', valor: '' }])}>
            Agregar campo
          </button>
        </div>
      </Bloque>

      <Bloque titulo="Alertas de vencimiento">
        <Campo
          id="cli-anticipacion"
          label="Avisar el vencimiento del certificado con"
          ayuda="La alerta aparece en el expediente y en el Panel de control con esta anticipación."
        >
          <select id="cli-anticipacion" value={anticipacion} onChange={(e) => setAnticipacion(Number(e.target.value))}>
            {anticipaciones.map((d) => (
              <option key={d} value={d}>
                {d} días de anticipación
              </option>
            ))}
          </select>
        </Campo>
      </Bloque>
    </AltaFormLayout>
  );

  return (
    <>
      {formulario}
      {agregandoGiro && onAgregarGiro ? (
        <DialogoNuevoGiro
          onGuardar={async (giro) => { await onAgregarGiro(giro); set('giro', giro); }}
          onCerrar={() => setAgregandoGiro(false)}
        />
      ) : null}
    </>
  );
}
