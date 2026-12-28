import { useState, type FormEvent } from 'react';
import { RucSchema, TelefonoSchema } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo, LeyendaObligatorios, ariaError } from '../../../shared/ui/molecules/FormFields';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarConfiguracion, useConfiguracionSistema } from '../api/use-configuracion';
import { ErrorLectura } from '../components/ErrorLectura';
import { enfocarCampoInvalido } from '../components/enfocar-campo-invalido';

const AVISO_GUARDADO = 'Datos de la empresa guardados.';

const CAMPOS = [
  { clave: 'razonSocial', etiqueta: 'Razón social', modo: 'text', maxLength: undefined },
  { clave: 'ruc', etiqueta: 'RUC', modo: 'numeric', maxLength: 11 },
  { clave: 'direccion', etiqueta: 'Dirección', modo: 'text', maxLength: undefined },
  { clave: 'telefono', etiqueta: 'Teléfono', modo: 'tel', maxLength: 9 },
] as const;

function FormularioEmpresa({ empresa }: { empresa: unknown }) {
  const crudo = empresa && typeof empresa === 'object' ? empresa as Record<string, unknown> : {};
  const texto = (valor: unknown) => typeof valor === 'string' ? valor.trim() : '';
  const [datos, setDatos] = useState(() => ({
    razonSocial: texto(crudo.razonSocial),
    ruc: texto(crudo.ruc),
    direccion: texto(crudo.direccion),
    telefono: texto(crudo.telefono),
  }));
  const [intentado, setIntentado] = useState(false);
  const guardar = useActualizarConfiguracion();
  const ruc = RucSchema.safeParse(datos.ruc.trim());
  const telefono = datos.telefono.trim();
  const telefonoValido = TelefonoSchema.safeParse(telefono);
  const errores = {
    razonSocial: datos.razonSocial.trim() ? undefined : 'Ingrese la razón social',
    ruc: ruc.success ? undefined : ruc.error.issues[0].message,
    direccion: undefined,
    telefono: !telefono || telefonoValido.success ? undefined : telefonoValido.error.issues[0].message,
  };

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardar.isPending) return;
    setIntentado(true);
    if (errores.razonSocial || !ruc.success || errores.telefono) {
      enfocarCampoInvalido(evento.currentTarget);
      return;
    }
    guardar.mutate({ parametros: { empresa: {
      razonSocial: datos.razonSocial.trim(),
      ruc: ruc.data,
      direccion: datos.direccion.trim(),
      telefono,
    } } }, {
      onSuccess: () => toast.exito(AVISO_GUARDADO),
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  return (
    <form className="mant-director" onSubmit={enviar} noValidate>
      {guardar.isSuccess && <p className="mant-aviso mant-aviso--ok" role="status">{AVISO_GUARDADO}</p>}
      {guardar.isError && <p className="mant-aviso mant-aviso--error" role="alert">{mensajeDeError(guardar.error)}</p>}
      <LeyendaObligatorios />
      <Bloque titulo="Datos de la empresa">
        {CAMPOS.map(({ clave, etiqueta, modo, maxLength }) => {
          const id = `empresa-${clave}`;
          const requerido = clave === 'razonSocial' || clave === 'ruc';
          const error = intentado ? errores[clave] : undefined;
          return (
            <Campo key={clave} id={id} label={etiqueta} error={error} obligatorio={requerido}>
              <input
                {...ariaError(id, error)}
                type={modo === 'tel' ? 'tel' : 'text'}
                inputMode={modo}
                maxLength={maxLength}
                required={requerido}
                value={datos[clave]}
                onChange={(evento) => {
                  setDatos({ ...datos, [clave]: evento.target.value });
                  if (guardar.isSuccess || guardar.isError) guardar.reset();
                }}
              />
            </Campo>
          );
        })}
      </Bloque>
      <div className="mant-director__acciones">
        <Button type="submit" variant="primary" disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando…' : 'Guardar datos de la empresa'}
        </Button>
      </div>
    </form>
  );
}

export function EmpresaSeccion() {
  const configuracion = useConfiguracionSistema();

  if (configuracion.isPending) return <EstadoCargando mensaje="Cargando datos de la empresa…" />;
  if (configuracion.isError) return <ErrorLectura error={configuracion.error} recurso="los datos de la empresa" onReintentar={() => void configuracion.refetch()} />;

  return <FormularioEmpresa empresa={configuracion.data.parametros?.empresa} />;
}
