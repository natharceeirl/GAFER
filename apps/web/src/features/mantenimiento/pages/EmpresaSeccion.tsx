import { useState, type FormEvent } from 'react';
import { RucSchema } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarConfiguracion, useConfiguracionSistema } from '../api/use-configuracion';
import { ErrorLectura } from '../components/ErrorLectura';

const CAMPOS = [
  { clave: 'razonSocial', etiqueta: 'Razón social', modo: 'text' },
  { clave: 'ruc', etiqueta: 'RUC', modo: 'numeric' },
  { clave: 'direccion', etiqueta: 'Dirección', modo: 'text' },
  { clave: 'telefono', etiqueta: 'Teléfono', modo: 'tel' },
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
  const errores = {
    razonSocial: datos.razonSocial.trim() ? undefined : 'Ingrese la razón social',
    ruc: ruc.success ? undefined : ruc.error.issues[0].message,
  };

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    setIntentado(true);
    if (guardar.isPending || errores.razonSocial || !ruc.success) return;
    guardar.mutate({ parametros: { empresa: {
      razonSocial: datos.razonSocial.trim(),
      ruc: ruc.data,
      direccion: datos.direccion.trim(),
      telefono: datos.telefono.trim(),
    } } });
  }

  return (
    <form className="mant-director" onSubmit={enviar} noValidate>
      {guardar.isSuccess && <p className="mant-aviso mant-aviso--ok" role="status">Datos de la empresa guardados.</p>}
      {guardar.isError && <p className="mant-aviso mant-aviso--error" role="alert">{mensajeDeError(guardar.error)}</p>}
      <Bloque titulo="Datos de la empresa">
        {CAMPOS.map(({ clave, etiqueta, modo }) => {
          const id = `empresa-${clave}`;
          const requerido = clave === 'razonSocial' || clave === 'ruc';
          const error = intentado && requerido ? errores[clave] : undefined;
          return (
            <Campo key={clave} id={id} label={etiqueta} error={error}>
              <input
                {...ariaError(id, error)}
                type="text"
                inputMode={modo}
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
