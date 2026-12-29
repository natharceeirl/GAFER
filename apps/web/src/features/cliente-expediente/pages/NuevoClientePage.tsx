import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { AltaFormLayout } from '../components/AltaForm';
import { BotonIcono } from '../../../shared/ui/atoms/BotonIcono';
import { Button } from '../../../shared/ui/atoms/Button';
import { InputTelefono } from '../../../shared/ui/atoms/InputTelefono';
import { DialogoNuevoTexto } from '../../../shared/ui/molecules/DialogoNuevoTexto';
import { Bloque, Campo, Opciones, ariaError } from '../../../shared/ui/molecules/FormFields';
import { ANTICIPACION_ALERTA_POR_DEFECTO } from '../model/cliente-mapper';
import { LARGO_MAXIMO_CLAVE_CAMPO, LARGO_MAXIMO_VALOR_CAMPO, type CampoAdicional } from '../model/campos-adicionales';
import { normalizarCodigo, validarCliente, type DatosCliente, type Errores } from '../model/validaciones';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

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
  { clave: 'telefonosAdicionales', etiqueta: 'Teléfono adicional', grupo: 'Teléfonos adicionales' },
  { clave: 'correosAdicionales', etiqueta: 'Correo adicional', grupo: 'Correos adicionales' },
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
  /** Teléfonos y correos de los que ya se salió: muestran su error sin esperar a registrar. */
  const [revisados, setRevisados] = useState<readonly string[]>([]);
  const [agregandoGiro, setAgregandoGiro] = useState(false);
  const base = inicial ?? INICIAL;
  const cambioPendiente = anticipacion !== anticipacionInicial ||
    (Object.keys(datos) as Array<keyof DatosCliente>).some((campo) => {
      const actual = datos[campo];
      return actual !== base[campo] && !(base[campo] === undefined && Array.isArray(actual) && actual.length === 0);
    });
  useEffect(() => onCambioPendiente?.(cambioPendiente), [onCambioPendiente, cambioPendiente]);
  useAvisarCambios(cambioPendiente);

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosCliente>>([]);
  useEffect(() => setCorregidos([]), [erroresServidor]);

  const errores = validarCliente(datos, { edicion });
  const delServidor: Errores<keyof DatosCliente> = {};
  for (const campo of Object.keys(erroresServidor) as Array<keyof DatosCliente>) {
    if (!corregidos.includes(campo)) delServidor[campo] = erroresServidor[campo];
  }
  const visibles: Partial<Record<string, string>> = {
    ...(intentado ? errores : Object.fromEntries(Object.entries(errores).filter(([campo]) => revisados.includes(campo)))),
    ...delServidor,
  };
  const aviso = errorGeneral ?? (Object.values(delServidor).filter(Boolean).join(' ') || null);

  const girosOpciones = datos.giro !== '' && !giros.includes(datos.giro) ? [datos.giro, ...giros] : giros;
  const anticipaciones = ANTICIPACIONES.includes(anticipacion) ? ANTICIPACIONES : [...ANTICIPACIONES, anticipacion].sort((a, b) => a - b);

  function set<K extends keyof DatosCliente>(campo: K, valor: DatosCliente[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
  }

  /** Al salir de un campo con contenido se revisa; uno vacío recién se reclama al registrar. */
  function revisar(campo: string, valor: string) {
    if (valor.trim() !== '') setRevisados((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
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
      code={edicion ? `FICHA DE CLIENTE · ${datos.codigoCorto}` : 'ALTA DE CLIENTE'}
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
      <div className="alta-columnas">
        <div className="alta-columna">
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
                    tamano="chico"
                    aria-haspopup="dialog"
                    disabled={enviando}
                    onClick={(evento) => { evento.currentTarget.focus(); setAgregandoGiro(true); }}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Nuevo giro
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
        </div>
        <div className="alta-columna">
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
              <InputTelefono
                {...ariaError('cli-contacto-telefono', visibles.contactoTelefono)}
                required
                value={datos.contactoTelefono}
                onCambiar={(valor) => set('contactoTelefono', valor)}
                onBlur={() => revisar('contactoTelefono', datos.contactoTelefono)}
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
                onBlur={() => revisar('contactoCorreo', datos.contactoCorreo)}
                placeholder="Ej.: contacto@empresa.pe"
              />
            </Campo>
            {CONTACTOS_ADICIONALES.map(({ clave, etiqueta, grupo }) => {
              const valores = datos[clave] ?? [];
              return (
                <div key={clave} className="alta-adicionales" role="group" aria-label={grupo}>
                  {valores.map((valor, i) => {
                    const id = `cli-${clave}-${i}`;
                    const label = `${etiqueta} ${i + 1}`;
                    const ruta = `${clave}.${i}`;
                    const error = visibles[ruta];
                    const cambiar = (nuevo: string) => set(clave, valores.map((actual, j) => (j === i ? nuevo : actual)));
                    const atributos = { ...ariaError(id, error), value: valor, onBlur: () => revisar(ruta, valor) };
                    return (
                      <Campo key={id} id={id} label={label} error={error}>
                        <div className="alta-adicionales__fila">
                          {clave === 'telefonosAdicionales' ? (
                            <InputTelefono {...atributos} onCambiar={cambiar} placeholder="Ej.: 900000000" />
                          ) : (
                            <input {...atributos} type="email" onChange={(e) => cambiar(e.target.value)} placeholder="Ej.: contacto@empresa.pe" />
                          )}
                          <BotonIcono
                            icono={Trash2}
                            etiqueta={`Quitar ${label.toLowerCase()}`}
                            onClick={() => {
                              set(clave, valores.filter((_, j) => j !== i));
                              // Al quitar una fila cambian las posiciones: las restantes se revisan otra vez al salir de ellas.
                              setRevisados((prev) => prev.filter((r) => !r.startsWith(`${clave}.`)));
                            }}
                          />
                        </div>
                      </Campo>
                    );
                  })}
                  <Button type="button" variant="secondary" tamano="chico" onClick={() => set(clave, [...valores, ''])}>
                    <Plus size={16} aria-hidden="true" />
                    Agregar {etiqueta.toLowerCase()}
                  </Button>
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
                  <BotonIcono
                    icono={Trash2}
                    etiqueta={`Quitar campo ${campo.clave.trim() || i + 1}`}
                    onClick={() => set('camposAdicionales', campos.filter((_, j) => j !== i))}
                  />
                </div>
              </div>
            ))}
            <div className="ff-campo ff-campo--completo">
              <Button
                type="button"
                variant="secondary"
                tamano="chico"
                className="alta-form__agregar"
                onClick={() => set('camposAdicionales', [...campos, { clave: '', valor: '' }])}
              >
                <Plus size={16} aria-hidden="true" />
                Agregar campo
              </Button>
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
        </div>
      </div>
    </AltaFormLayout>
  );

  return (
    <>
      {formulario}
      {agregandoGiro && onAgregarGiro ? (
        <DialogoNuevoTexto
          titulo="Nuevo giro"
          etiqueta="Nombre del giro"
          mensajeVacio="Ingrese el nombre del giro."
          textoGuardar="Guardar giro"
          onGuardar={async (giro) => { await onAgregarGiro(giro); set('giro', giro); }}
          onCerrar={() => setAgregandoGiro(false)}
        />
      ) : null}
    </>
  );
}
