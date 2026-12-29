import { useEffect, useState, type ReactNode } from 'react';
import { DISTRITOS_AREQUIPA, MONTO_MAXIMO, esClienteVarios } from '@gafer/contracts';
import { AltaFormLayout } from '../components/AltaForm';
import { SelectorDistrito } from '../components/SelectorDistrito';
import { InputTelefono } from '../../../shared/ui/atoms/InputTelefono';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { validarProyecto, type DatosProyecto, type Errores } from '../model/validaciones';
import type { ClienteFila } from '../model/cliente-fila';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  cliente: ClienteFila;
  /** Nombres de las demás sedes del cliente (en edición, sin la sede que se edita). */
  nombresExistentes: string[];
  /** Con `inicial` el formulario edita una sede ya registrada. */
  inicial?: DatosProyecto;
  /** Operación en curso: se deshabilitan los botones. */
  enviando?: boolean;
  /** Errores por campo devueltos por el servidor (400/409). */
  erroresServidor?: Errores<keyof DatosProyecto>;
  /** Error del servidor que no corresponde a un campo. */
  errorGeneral?: string | null;
  avisoContextual?: string;
  controles?: ReactNode;
  /** Catálogo «Distritos»; sin él se ofrecen los de la provincia de Arequipa. */
  distritos?: readonly string[];
  onAgregarDistrito?: (distrito: string) => Promise<void>;
  onRegistrar: (datos: DatosProyecto) => void;
  onCancelar?: () => void;
}

const SIN_ERRORES: Errores<keyof DatosProyecto> = {};

const INICIAL: DatosProyecto = {
  nombre: '',
  direccion: '',
  distrito: '',
  provincia: 'Arequipa',
  departamento: 'Arequipa',
  contactoNombre: '',
  contactoCargo: '',
  contactoTelefono: '',
  observaciones: '',
  montoPresupuestado: '',
  moneda: 'PEN',
};

/**
 * Alta y edición de proyecto (sede) — spec §7.2. Un cliente puede tener varias sedes activas a la vez.
 * El estado no se elige aquí: la sede nace activa y se activa o desactiva desde el expediente.
 */
export function NuevoProyectoPage({
  cliente,
  nombresExistentes,
  inicial,
  enviando = false,
  erroresServidor = SIN_ERRORES,
  errorGeneral = null,
  avisoContextual,
  controles,
  distritos = DISTRITOS_AREQUIPA,
  onAgregarDistrito,
  onRegistrar,
  onCancelar,
}: Props) {
  const edicion = inicial !== undefined;
  const [datos, setDatos] = useState<DatosProyecto>(inicial ?? INICIAL);
  useCambiosSinGuardar(datos);
  const [intentado, setIntentado] = useState(false);
  /** Ya se salió del teléfono con algo escrito: muestra su error sin esperar a registrar. */
  const [telefonoRevisado, setTelefonoRevisado] = useState(false);

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosProyecto>>([]);
  useEffect(() => setCorregidos([]), [erroresServidor]);

  /** Spec §7.1: las sedes del cliente VARIOS son personas naturales y llevan su DNI. */
  const personaNatural = esClienteVarios(cliente);
  const errores = validarProyecto(datos, nombresExistentes, { edicion, personaNatural });
  const delServidor: Errores<keyof DatosProyecto> = {};
  for (const campo of Object.keys(erroresServidor) as Array<keyof DatosProyecto>) {
    if (!corregidos.includes(campo)) delServidor[campo] = erroresServidor[campo];
  }
  const visibles: Errores<keyof DatosProyecto> = {
    ...(intentado ? errores : telefonoRevisado && errores.contactoTelefono ? { contactoTelefono: errores.contactoTelefono } : {}),
    ...delServidor,
  };
  const aviso = errorGeneral ?? (Object.values(delServidor).filter(Boolean).join(' ') || null);

  function set<K extends keyof DatosProyecto>(campo: K, valor: DatosProyecto[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
  }

  function registrar() {
    setIntentado(true);
    if (enviando || Object.keys(errores).length > 0) return;
    onRegistrar(datos);
  }

  return (
    <AltaFormLayout
      code={edicion ? `SEDE · ${cliente.codigoCorto} · ${inicial.nombre}` : `ALTA DE SEDE · ${cliente.codigoCorto}`}
      title={edicion ? 'Editar sede' : 'Nueva sede'}
      meta={
        edicion
          ? `${cliente.razonSocial} · los cambios aplican a los servicios de esta sede`
          : `${cliente.razonSocial} · la sede agrupa los servicios que se ejecutan en esa ubicación`
      }
      textoConfirmar={edicion ? 'Guardar sede' : 'Registrar sede'}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={enviando}
      errorGeneral={aviso}
      avisoContextual={avisoContextual}
      controles={controles}
      onSubmit={registrar}
      onCancelar={onCancelar}
    >
      <div className="alta-columnas">
        <div className="alta-columna">
          <Bloque titulo="Sede">
            {personaNatural ? (
              <Campo
                id="pro-dni"
                label="DNI de la persona natural"
                obligatorio
                error={visibles.dniPersona}
                ayuda="Las personas naturales se registran como sedes del cliente VARIOS, con su DNI."
              >
                <input
                  {...ariaError('pro-dni', visibles.dniPersona)}
                  required
                  className="ff-campo__mono"
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={datos.dniPersona ?? ''}
                  onChange={(e) => set('dniPersona', e.target.value.replace(/\D/g, ''))}
                  placeholder="Ej.: 45891234"
                />
              </Campo>
            ) : null}
            <Campo
              id="pro-nombre"
              label="Nombre de la sede o local"
              obligatorio
              error={visibles.nombre}
              ayuda="Identificador corto de la sucursal o local (4 a 20 caracteres en mayúsculas, sin espacios, ej. SEDE_PRINCIPAL, PLANTA_SUR, LOCAL_MIRAFLORES)."
              ancho="completo"
            >
              <input
                {...ariaError('pro-nombre', visibles.nombre)}
                required
                className="ff-campo__mono"
                type="text"
                maxLength={20}
                value={datos.nombre}
                onChange={(e) => set('nombre', e.target.value.toUpperCase().replace(/\s+/g, '_'))}
                placeholder="Ej.: PLANTA_NORTE"
              />
            </Campo>
            <Campo
              id="pro-direccion"
              label="Dirección de la sede"
              obligatorio
              error={visibles.direccion}
              ayuda="Donde se ejecuta el servicio; puede ser distinta de la dirección fiscal."
              ancho="completo"
            >
              <input
                {...ariaError('pro-direccion', visibles.direccion)}
                required
                type="text"
                value={datos.direccion}
                onChange={(e) => set('direccion', e.target.value)}
                placeholder="Ej.: Av. Industrial 456"
              />
            </Campo>
            <SelectorDistrito
              id="pro-distrito"
              distritos={distritos}
              valor={datos.distrito}
              error={visibles.distrito}
              onCambiar={(v) => set('distrito', v)}
              onAgregar={onAgregarDistrito}
            />
            <Campo id="pro-provincia" label="Provincia" obligatorio error={visibles.provincia}>
              <input
                {...ariaError('pro-provincia', visibles.provincia)}
                required
                type="text"
                value={datos.provincia}
                onChange={(e) => set('provincia', e.target.value)}
              />
            </Campo>
            <Campo id="pro-departamento" label="Departamento" obligatorio error={visibles.departamento}>
              <input
                {...ariaError('pro-departamento', visibles.departamento)}
                required
                type="text"
                value={datos.departamento}
                onChange={(e) => set('departamento', e.target.value)}
              />
            </Campo>
          </Bloque>
        </div>
        <div className="alta-columna">
          <Bloque titulo="Contacto en la sede">
            <Campo id="pro-contacto-nombre" label="Nombre" obligatorio error={visibles.contactoNombre}>
              <input
                {...ariaError('pro-contacto-nombre', visibles.contactoNombre)}
                required
                type="text"
                value={datos.contactoNombre}
                onChange={(e) => set('contactoNombre', e.target.value)}
                placeholder="Ej.: Nombre Apellido"
              />
            </Campo>
            <Campo id="pro-contacto-cargo" label="Cargo" obligatorio error={visibles.contactoCargo}>
              <input
                {...ariaError('pro-contacto-cargo', visibles.contactoCargo)}
                required
                type="text"
                value={datos.contactoCargo}
                onChange={(e) => set('contactoCargo', e.target.value)}
                placeholder="Ej.: Jefe de Planta"
              />
            </Campo>
            <Campo id="pro-contacto-telefono" label="Teléfono" obligatorio error={visibles.contactoTelefono}>
              <InputTelefono
                {...ariaError('pro-contacto-telefono', visibles.contactoTelefono)}
                required
                value={datos.contactoTelefono}
                onCambiar={(v) => set('contactoTelefono', v)}
                onBlur={() => setTelefonoRevisado(datos.contactoTelefono.trim() !== '')}
                placeholder="Ej.: 054000000"
              />
            </Campo>
            <Campo
              id="pro-observaciones"
              label="Observaciones de la sede (opcional)"
              ayuda="Opcional: completar solo si el local exige EPP específico, horarios o restricciones de acceso."
              ancho="completo"
            >
              <textarea
                id="pro-observaciones"
                value={datos.observaciones}
                onChange={(e) => set('observaciones', e.target.value)}
                placeholder="Ej. Ingreso por puerta lateral; coordinar con vigilancia"
              />
            </Campo>
          </Bloque>

          <Bloque titulo="Presupuesto y Monto (Opcional)">
            <Campo
              id="pro-monto-presupuestado"
              label="Monto presupuestado (opcional)"
              error={visibles.montoPresupuestado}
              ayuda="Monto referencial del proyecto. Puede dejarse vacío si la facturación es externa."
            >
              <input
                {...ariaError('pro-monto-presupuestado', visibles.montoPresupuestado)}
                type="number"
                min={0}
                max={MONTO_MAXIMO}
                step="0.01"
                inputMode="decimal"
                value={datos.montoPresupuestado ?? ''}
                onChange={(e) => set('montoPresupuestado', e.target.value)}
                placeholder="0.00"
              />
            </Campo>
            <Campo id="pro-moneda" label="Moneda" error={visibles.moneda}>
              <select
                {...ariaError('pro-moneda', visibles.moneda)}
                value={datos.moneda ?? 'PEN'}
                onChange={(e) => set('moneda', e.target.value)}
              >
                <option value="PEN">Soles (PEN S/)</option>
                <option value="USD">Dólares (USD $)</option>
              </select>
            </Campo>
          </Bloque>
        </div>
      </div>
    </AltaFormLayout>
  );
}
