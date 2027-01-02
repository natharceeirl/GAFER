import { useEffect, useRef, useState } from 'react';
import { DISTRITOS_AREQUIPA } from '@gafer/contracts';
import { AltaFormLayout } from './AltaForm';
import { SelectorDistrito } from './SelectorDistrito';
import { NuevoProyectoPage } from '../pages/NuevoProyectoPage';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { validarProyecto, type DatosProyecto, type Errores } from '../model/validaciones';
import { NOMBRE_SEDE_PRINCIPAL, sedePrincipalDe, type UbicacionSede } from '../model/alta-rapida';
import type { ClienteFila } from '../model/cliente-fila';
import './pasos-alta-rapida.css';
import { confirmarSalida, useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  cliente: ClienteFila;
  /** Id de la sede PRINCIPAL ya registrada del cliente: se reutiliza en lugar de crear otra. */
  sedePrincipalId: string | null;
  nombresExistentes: string[];
  avisoContextual: string;
  enviando: boolean;
  erroresServidor?: Errores<keyof DatosProyecto>;
  errorGeneral?: string | null;
  distritos?: readonly string[];
  onAgregarDistrito?: (distrito: string) => Promise<void>;
  onRegistrar: (datos: DatosProyecto) => void;
  onUsarSede: (sedeId: string) => void;
}

const CAMPOS_UBICACION: Array<keyof UbicacionSede> = ['distrito', 'provincia', 'departamento'];
const CAMPOS_TEXTO = [
  { campo: 'provincia', etiqueta: 'Provincia' },
  { campo: 'departamento', etiqueta: 'Departamento' },
] as const;

/**
 * Paso 2 del alta rápida. Si la empresa no tiene sedes, se registra la sede PRINCIPAL con la dirección fiscal y el
 * contacto principal del cliente: solo se piden los datos de ubicación que la ficha del cliente no tiene.
 */
export function PasoSedeAltaRapida({
  cliente,
  sedePrincipalId,
  nombresExistentes,
  avisoContextual,
  enviando,
  erroresServidor = {},
  errorGeneral = null,
  distritos = DISTRITOS_AREQUIPA,
  onAgregarDistrito,
  onRegistrar,
  onUsarSede,
}: Props) {
  const [sinSedes, setSinSedes] = useState(false);
  const [ubicacion, setUbicacion] = useState<UbicacionSede>({ distrito: '', provincia: 'Arequipa', departamento: 'Arequipa' });
  // Con la opción marcada se ven estos campos; sin ella, el formulario completo avisa de los suyos.
  useAvisarCambios(sinSedes && (ubicacion.distrito !== '' || ubicacion.provincia !== 'Arequipa' || ubicacion.departamento !== 'Arequipa'));
  const [intentado, setIntentado] = useState(false);
  const opcionRef = useRef<HTMLInputElement>(null);
  const reenfocarOpcion = useRef(false);
  useEffect(() => {
    if (reenfocarOpcion.current) opcionRef.current?.focus({ preventScroll: true });
    reenfocarOpcion.current = false;
  }, [sinSedes]);

  const datos = sedePrincipalDe(cliente, ubicacion);
  const errores = validarProyecto(datos, []);
  // Lo que falla fuera de la ubicación viene de la ficha del cliente: ahí no se corrige, se usa el formulario completo.
  const deLaFicha = (Object.keys(errores) as Array<keyof DatosProyecto>).filter((c) => !CAMPOS_UBICACION.includes(c as keyof UbicacionSede));
  const visibles: Errores<keyof DatosProyecto> = { ...(intentado ? errores : {}), ...erroresServidor };
  const general =
    errorGeneral ??
    (Object.values(erroresServidor).filter(Boolean).join(' ') || null) ??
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
    onRegistrar(datos);
  }

  const opcion = (
    <label className="alta-rapida__opcion">
      <input
        ref={opcionRef}
        type="checkbox"
        checked={sinSedes}
        disabled={enviando}
        onChange={(e) => {
          const marcada = e.target.checked;
          const cambiar = () => {
            reenfocarOpcion.current = true;
            setSinSedes(marcada);
          };
          // Los datos de ubicación se conservan al desmarcarla; el formulario completo, no.
          if (marcada) confirmarSalida(cambiar, { mensaje: 'Si marca esta opción se perderá lo que escribió de la sede.' });
          else cambiar();
        }}
      />
      <span>La empresa no tiene sedes</span>
    </label>
  );

  if (!sinSedes) {
    return (
      <NuevoProyectoPage
        cliente={cliente}
        nombresExistentes={nombresExistentes}
        enviando={enviando}
        erroresServidor={erroresServidor}
        errorGeneral={errorGeneral}
        avisoContextual={avisoContextual}
        controles={opcion}
        distritos={distritos}
        onAgregarDistrito={onAgregarDistrito}
        onRegistrar={onRegistrar}
      />
    );
  }

  return (
    <AltaFormLayout
      code={`ALTA DE SEDE · ${cliente.codigoCorto}`}
      title="Sede principal"
      meta={`${cliente.razonSocial} · la sede ${NOMBRE_SEDE_PRINCIPAL} agrupa los servicios del local del cliente`}
      textoConfirmar={sedePrincipalId ? `Continuar con la sede ${NOMBRE_SEDE_PRINCIPAL}` : `Registrar sede ${NOMBRE_SEDE_PRINCIPAL}`}
      cantidadErrores={Object.keys(errores).length - deLaFicha.length}
      mostrarErrores={intentado}
      enviando={enviando}
      errorGeneral={general}
      avisoContextual={avisoContextual}
      controles={opcion}
      onSubmit={registrar}
    >
      <div className="alta-columnas">
        <div className="alta-columna">
          <Bloque titulo="Datos tomados del cliente">
            <dl className="alta-rapida__datos">
              <dt>Nombre de la sede o local</dt>
              <dd className="alta-rapida__mono">{NOMBRE_SEDE_PRINCIPAL}</dd>
              <dt>Dirección</dt>
              <dd>{datos.direccion}</dd>
              <dt>Contacto</dt>
              <dd>
                {[datos.contactoNombre, datos.contactoCargo, datos.contactoTelefono].filter((v) => v.trim() !== '').join(' · ')}
              </dd>
            </dl>
          </Bloque>
        </div>
        <div className="alta-columna">
          {sedePrincipalId ? (
            <p className="alta-rapida__nota">El cliente ya tiene la sede {NOMBRE_SEDE_PRINCIPAL}: el servicio se registrará en ella.</p>
          ) : (
            <Bloque titulo="Ubicación">
              <SelectorDistrito
                id="principal-distrito"
                distritos={distritos}
                valor={ubicacion.distrito}
                error={visibles.distrito}
                onCambiar={(distrito) => setUbicacion((prev) => ({ ...prev, distrito }))}
                onAgregar={onAgregarDistrito}
              />
              {CAMPOS_TEXTO.map(({ campo, etiqueta }) => (
                <Campo key={campo} id={`principal-${campo}`} label={etiqueta} obligatorio error={visibles[campo]}>
                  <input
                    {...ariaError(`principal-${campo}`, visibles[campo])}
                    required
                    type="text"
                    value={ubicacion[campo]}
                    onChange={(e) => setUbicacion((prev) => ({ ...prev, [campo]: e.target.value }))}
                  />
                </Campo>
              ))}
            </Bloque>
          )}
        </div>
      </div>
    </AltaFormLayout>
  );
}
