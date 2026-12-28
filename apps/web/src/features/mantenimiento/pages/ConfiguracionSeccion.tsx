import { useEffect, useState, type FormEvent } from 'react';
import type { ConfiguracionSistema } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { SelectorArchivo } from '../../../shared/ui/molecules/SelectorArchivo';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import type { Errores } from '../../cliente-expediente/model/validaciones';
import { useActualizarConfiguracion, useConfiguracionSistema } from '../api/use-configuracion';
import { ErrorLectura } from '../components/ErrorLectura';
import { enfocarCampoInvalido } from '../components/enfocar-campo-invalido';
import { LicenciaSanitaria } from '../components/LicenciaSanitaria';
import { actualizacionDeConfiguracion, camposDeErrorConfiguracion, datosDeConfiguracion, type DatosConfiguracion } from '../model/configuracion-mapper';
import { validarConfiguracion, validarFirma } from '../model/validaciones';

const NOTA_ANEXOS =
  'La ficha técnica y la MSDS se adjuntan al informe cuando se registra el consumo del insumo. El Administrador puede cargar por separado el PDF de la licencia sanitaria.';

interface FormularioProps {
  configuracion: ConfiguracionSistema;
}

/**
 * Director Técnico (decisión C7): se carga una sola vez y el sistema estampa su firma y CIP en cada PDF al
 * aprobarse, sin un cuarto usuario. El número de resolución sanitaria se muestra en los documentos.
 */
function FormularioConfiguracion({ configuracion }: FormularioProps) {
  const guardar = useActualizarConfiguracion();
  const [datos, setDatos] = useState<DatosConfiguracion>(() => datosDeConfiguracion(configuracion));
  const [intentado, setIntentado] = useState(false);
  const [errorFirma, setErrorFirma] = useState<string | null>(null);
  const [nombreFirma, setNombreFirma] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosConfiguracion>>([]);
  const errorServidor = guardar.error ? camposDeErrorConfiguracion(guardar.error) : null;
  useEffect(() => setCorregidos([]), [guardar.error]);

  const errores = validarConfiguracion(datos);
  const delServidor: Errores<keyof DatosConfiguracion> = {};
  for (const campo of Object.keys(errorServidor?.campos ?? {}) as Array<keyof DatosConfiguracion>) {
    if (!corregidos.includes(campo)) delServidor[campo] = errorServidor?.campos[campo];
  }
  const visibles = { ...(intentado ? errores : {}), ...delServidor };

  function set<K extends keyof DatosConfiguracion>(campo: K, valor: DatosConfiguracion[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
    setAviso(null);
  }

  function cargarFirma(archivo: File) {
    const problema = validarFirma(archivo);
    setErrorFirma(problema);
    if (problema) return;
    const lector = new FileReader();
    lector.onload = () => {
      set('directorFirma', typeof lector.result === 'string' ? lector.result : null);
      setNombreFirma(archivo.name);
    };
    lector.readAsDataURL(archivo);
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (guardar.isPending) return;
    setIntentado(true);
    if (Object.keys(errores).length > 0) {
      enfocarCampoInvalido(e.currentTarget);
      return;
    }
    guardar.mutate(actualizacionDeConfiguracion(datos), {
      onSuccess: () => {
        const mensaje = 'Configuración actualizada. El Director Técnico se estampará en los próximos documentos que se aprueben.';
        setAviso(mensaje);
        toast.exito(mensaje);
      },
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  return (
    <form className="mant-director" onSubmit={enviar} noValidate>
      {aviso ? (
        <p className="mant-aviso mant-aviso--ok" role="status">
          {aviso}
        </p>
      ) : null}
      {errorServidor?.general ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {errorServidor.general}
        </p>
      ) : null}
      <Bloque titulo="Firma estampada en los PDF">
        <Campo id="dir-nombre" label="Nombre completo" error={visibles.directorNombre} obligatorio>
          <input {...ariaError('dir-nombre', visibles.directorNombre)} type="text" required value={datos.directorNombre} onChange={(e) => set('directorNombre', e.target.value)} placeholder="Ej.: Ing. Nombre Apellido" />
        </Campo>
        <Campo id="dir-cip" label="N° de CIP" error={visibles.directorCip} ayuda="Colegio de Ingenieros del Perú, solo números." obligatorio>
          <input
            {...ariaError('dir-cip', visibles.directorCip)}
            maxLength={7}
            type="text"
            inputMode="numeric"
            required
            className="ff-campo__mono"
            value={datos.directorCip}
            onChange={(e) => set('directorCip', e.target.value.replace(/\D/g, ''))}
            placeholder="Ej.: 00000"
          />
        </Campo>
        <Campo id="dir-firma" label="Firma gráfica" error={errorFirma ?? visibles.directorFirma} ayuda="Imagen PNG o JPG con fondo claro, de hasta 1 MB." ancho="completo">
          <SelectorArchivo
            {...ariaError('dir-firma', errorFirma ?? visibles.directorFirma)}
            accept="image/png,image/jpeg"
            tieneArchivo={Boolean(datos.directorFirma)}
            nombreActual={datos.directorFirma ? nombreFirma ?? 'Firma guardada' : null}
            textoElegir="Elegir imagen"
            textoReemplazar="Reemplazar firma"
            textoVacio="Sin firma cargada"
            onElegir={cargarFirma}
            acciones={
              datos.directorFirma ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    set('directorFirma', null);
                    setNombreFirma(null);
                  }}
                >
                  Quitar firma
                </Button>
              ) : null
            }
            vistaPrevia={
              datos.directorFirma ? <img className="mant-director__firma sa__miniatura" src={datos.directorFirma} alt="Firma cargada del Director Técnico" /> : null
            }
          />
        </Campo>
      </Bloque>
      <Bloque titulo="Resolución sanitaria">
        <Campo id="dir-resolucion" label="Resolución sanitaria de GAFER" error={visibles.resolucionSanitaria} ancho="completo" obligatorio>
          <input {...ariaError('dir-resolucion', visibles.resolucionSanitaria)} type="text" required value={datos.resolucionSanitaria} onChange={(e) => set('resolucionSanitaria', e.target.value)} placeholder="Ej.: 0000-2024-DESA/MINSA" />
        </Campo>
      </Bloque>
      <p className="mant-director__nota">{NOTA_ANEXOS}</p>
      <div className="mant-director__acciones">
        <Button type="submit" variant="primary" disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando…' : 'Guardar configuración'}
        </Button>
      </div>
    </form>
  );
}

/** Vista de solo lectura del Supervisor: ve lo que se estampa en los PDF, pero no lo modifica. */
function VistaConfiguracion({ configuracion }: FormularioProps) {
  const datos = datosDeConfiguracion(configuracion);
  return (
    <div className="mant-director">
      <p className="mant-nota">Solo el Administrador puede modificarla.</p>
      <Bloque titulo="Firma estampada en los PDF">
        <dl className="mant-lectura">
          <dt>Nombre completo</dt>
          <dd>{datos.directorNombre || '—'}</dd>
          <dt>N° de CIP</dt>
          <dd className="mant-tabla__mono">{datos.directorCip || '—'}</dd>
          <dt>Resolución sanitaria de GAFER</dt>
          <dd>{datos.resolucionSanitaria}</dd>
        </dl>
        {datos.directorFirma ? <img className="mant-director__firma ff-campo--completo" src={datos.directorFirma} alt="Firma del Director Técnico" /> : null}
      </Bloque>
      <p className="mant-director__nota">{NOTA_ANEXOS}</p>
    </div>
  );
}

interface Props {
  /** El Supervisor lee la configuración pero no la modifica. */
  soloLectura?: boolean;
}

export function ConfiguracionSeccion({ soloLectura = false }: Props) {
  const configuracion = useConfiguracionSistema();

  if (configuracion.isPending) return <EstadoCargando mensaje="Cargando configuración…" />;
  if (configuracion.isError) return <ErrorLectura error={configuracion.error} recurso="la configuración" onReintentar={() => void configuracion.refetch()} />;

  if (soloLectura) return <VistaConfiguracion configuracion={configuracion.data} />;

  const empresa = configuracion.data.parametros?.empresa;
  const clave = empresa && typeof empresa === 'object' && 'resolucionSanitariaKey' in empresa
    ? empresa.resolucionSanitariaKey
    : null;
  return (
    <div className="mant-director">
      <FormularioConfiguracion configuracion={configuracion.data} />
      <LicenciaSanitaria claveGuardada={typeof clave === 'string' ? clave : ''} />
    </div>
  );
}
