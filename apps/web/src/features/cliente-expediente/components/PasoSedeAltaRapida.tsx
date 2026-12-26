import { useState, type ReactNode } from 'react';
import { AltaFormLayout } from './AltaForm';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { validarProyecto, type DatosProyecto, type Errores } from '../model/validaciones';
import { NOMBRE_SEDE_PRINCIPAL, sedePrincipalDe, type UbicacionSede } from '../model/alta-rapida';
import type { ClienteFila } from '../model/cliente-fila';
import './pasos-alta-rapida.css';

interface Props {
  cliente: ClienteFila;
  /** Id de la sede PRINCIPAL ya registrada del cliente: se reutiliza en lugar de crear otra. */
  sedePrincipalId: string | null;
  /** Formulario completo de la sede, para las empresas que sí tienen sedes. */
  formularioCompleto: ReactNode;
  enviando: boolean;
  erroresServidor?: Errores<keyof DatosProyecto>;
  errorGeneral?: string | null;
  onRegistrarPrincipal: (datos: DatosProyecto) => void;
  onUsarSede: (sedeId: string) => void;
  onCancelar: () => void;
}

const CAMPOS_UBICACION: Array<keyof UbicacionSede> = ['distrito', 'provincia', 'departamento'];
const ETIQUETAS: Record<keyof UbicacionSede, string> = { distrito: 'Distrito', provincia: 'Provincia', departamento: 'Departamento' };

/**
 * Paso 2 del alta rápida. Si la empresa no tiene sedes, se registra la sede PRINCIPAL con la dirección fiscal y el
 * contacto principal del cliente: solo se piden los datos de ubicación que la ficha del cliente no tiene.
 */
export function PasoSedeAltaRapida({
  cliente,
  sedePrincipalId,
  formularioCompleto,
  enviando,
  erroresServidor = {},
  errorGeneral = null,
  onRegistrarPrincipal,
  onUsarSede,
  onCancelar,
}: Props) {
  const [sinSedes, setSinSedes] = useState(false);
  const [ubicacion, setUbicacion] = useState<UbicacionSede>({ distrito: '', provincia: 'Arequipa', departamento: 'Arequipa' });
  const [intentado, setIntentado] = useState(false);

  const datos = sedePrincipalDe(cliente, ubicacion);
  const errores = validarProyecto(datos, []);
  // Lo que falla fuera de la ubicación viene de la ficha del cliente: ahí no se corrige, se usa el formulario completo.
  const deLaFicha = (Object.keys(errores) as Array<keyof DatosProyecto>).filter((c) => !CAMPOS_UBICACION.includes(c as keyof UbicacionSede));
  const visibles: Errores<keyof DatosProyecto> = { ...(intentado ? errores : {}), ...erroresServidor };
  // Un rechazo del servidor sobre un campo que aquí no se muestra (por ejemplo, el nombre) se muestra arriba.
  const delServidorFuera = (Object.keys(erroresServidor) as Array<keyof DatosProyecto>)
    .filter((c) => !CAMPOS_UBICACION.includes(c as keyof UbicacionSede))
    .map((c) => erroresServidor[c])
    .filter(Boolean)
    .join(' ');
  const general =
    errorGeneral ??
    (delServidorFuera || null) ??
    (intentado && deLaFicha.length > 0
      ? 'Los datos de la ficha del cliente no bastan para la sede (dirección o contacto). Desmarque la opción y registre la sede con el formulario completo.'
      : null);

  function registrar() {
    if (sedePrincipalId) {
      onUsarSede(sedePrincipalId);
      return;
    }
    setIntentado(true);
    if (enviando || Object.keys(errores).length > 0) return;
    onRegistrarPrincipal(datos);
  }

  return (
    <>
      <label className="alta-rapida__opcion">
        <input type="checkbox" checked={sinSedes} onChange={(e) => setSinSedes(e.target.checked)} />
        <span>La empresa no tiene sedes</span>
      </label>
      {sinSedes ? (
        <AltaFormLayout
          code={`ALTA DE PROYECTO · ${cliente.codigoCorto} · §7.2`}
          title="Sede principal"
          meta={`${cliente.razonSocial} · la sede ${NOMBRE_SEDE_PRINCIPAL} agrupa los servicios del local del cliente`}
          textoConfirmar={sedePrincipalId ? `Continuar con la sede ${NOMBRE_SEDE_PRINCIPAL}` : `Registrar sede ${NOMBRE_SEDE_PRINCIPAL}`}
          cantidadErrores={Object.keys(errores).length - deLaFicha.length}
          mostrarErrores={intentado}
          enviando={enviando}
          errorGeneral={general}
          onSubmit={registrar}
          onCancelar={onCancelar}
        >
          <Bloque titulo="Datos tomados del cliente">
            <dl className="alta-rapida__datos">
              <dt>Nombre de la sede</dt>
              <dd className="alta-rapida__mono">{NOMBRE_SEDE_PRINCIPAL}</dd>
              <dt>Dirección</dt>
              <dd>{datos.direccion}</dd>
              <dt>Contacto</dt>
              <dd>
                {[datos.contactoNombre, datos.contactoCargo, datos.contactoTelefono].filter((v) => v.trim() !== '').join(' · ')}
              </dd>
            </dl>
          </Bloque>
          {sedePrincipalId ? (
            <p className="alta-rapida__nota">El cliente ya tiene la sede {NOMBRE_SEDE_PRINCIPAL}: el servicio se registrará en ella.</p>
          ) : (
            <Bloque titulo="Ubicación">
              {CAMPOS_UBICACION.map((campo) => (
                <Campo key={campo} id={`principal-${campo}`} label={ETIQUETAS[campo]} error={visibles[campo]}>
                  <input
                    {...ariaError(`principal-${campo}`, visibles[campo])}
                    type="text"
                    value={ubicacion[campo]}
                    onChange={(e) => setUbicacion((prev) => ({ ...prev, [campo]: e.target.value }))}
                  />
                </Campo>
              ))}
            </Bloque>
          )}
        </AltaFormLayout>
      ) : (
        formularioCompleto
      )}
    </>
  );
}
