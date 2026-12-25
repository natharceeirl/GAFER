import { useState, type FormEvent } from 'react';
import {
  BloqueFormularioSchema,
  NOMBRES_BLOQUE_FORMULARIO,
  NOMBRES_TIPO_CAMPO,
  NOMBRES_TIPO_SERVICIO,
  TipoCampoPersonalizadoSchema,
  TipoServicioSchema,
  type BloqueFormulario,
  type CampoPersonalizado,
  type TipoCampoPersonalizado,
  type TipoServicio,
} from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo } from '../../../shared/ui/molecules/FormFields';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarCampoPersonalizado, useCamposPersonalizados, useCrearCampoPersonalizado } from '../api/use-formulario-configurable';
import { ErrorLectura } from '../components/ErrorLectura';

interface Borrador {
  etiqueta: string;
  tipoServicio: TipoServicio | '';
  bloque: BloqueFormulario;
  tipo: TipoCampoPersonalizado;
  requerido: boolean;
  opciones: string;
}

const VACIO: Borrador = { etiqueta: '', tipoServicio: '', bloque: 'DIAGNOSTICO', tipo: 'TEXTO', requerido: false, opciones: '' };

function FilaCampo({ campo }: { campo: CampoPersonalizado }) {
  const actualizar = useActualizarCampoPersonalizado();
  return (
    <tr className={campo.activo ? undefined : 'mant-fila--inactiva'}>
      <td>{campo.etiqueta}</td>
      <td>{NOMBRES_BLOQUE_FORMULARIO[campo.bloque]}</td>
      <td>{campo.tipoServicio ? NOMBRES_TIPO_SERVICIO[campo.tipoServicio] : 'Todos los servicios'}</td>
      <td>
        {NOMBRES_TIPO_CAMPO[campo.tipo]}
        {campo.tipo === 'LISTA' ? `: ${campo.opciones.join(', ')}` : ''}
      </td>
      <td>{campo.requerido ? 'Sí' : 'No'}</td>
      <td>{campo.activo ? 'Activo' : 'Inactivo'}</td>
      <td>
        <button
          type="button"
          className="mant-enlace"
          aria-label={`${campo.activo ? 'Desactivar' : 'Activar'} ${campo.etiqueta}`}
          onClick={() => actualizar.mutate({ id: campo.id, cambios: { activo: !campo.activo } })}
          disabled={actualizar.isPending}
        >
          {campo.activo ? 'Desactivar' : 'Activar'}
        </button>
      </td>
    </tr>
  );
}

/**
 * §4.5 — "El Administrador puede crear campos requeridos en cada bloque". La app los descarga y los pide en el paso del
 * bloque, también sin señal. Editarlos o desactivarlos no cambia lo ya registrado: cada inspección guarda el nombre y
 * el valor de entonces.
 */
export function CamposFormularioSeccion() {
  const campos = useCamposPersonalizados();
  const crear = useCrearCampoPersonalizado();
  const [borrador, setBorrador] = useState<Borrador>(VACIO);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const cambiar = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setBorrador({ ...borrador, [k]: v });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setErrorLocal(null);
    crear.reset();
    const opciones = borrador.opciones.split('\n').map((o) => o.trim()).filter(Boolean);
    if (!borrador.etiqueta.trim()) return setErrorLocal('Ingrese el nombre del campo.');
    if (borrador.tipo === 'LISTA' && opciones.length === 0) return setErrorLocal('Una lista necesita al menos una opción.');
    crear.mutate(
      {
        tipoServicio: borrador.tipoServicio || null,
        bloque: borrador.bloque,
        etiqueta: borrador.etiqueta.trim(),
        tipo: borrador.tipo,
        requerido: borrador.requerido,
        opciones: borrador.tipo === 'LISTA' ? opciones : [],
        orden: (campos.data ?? []).filter((c) => c.bloque === borrador.bloque).length,
      },
      { onSuccess: () => setBorrador(VACIO) },
    );
  }

  if (campos.isPending) return <EstadoCargando mensaje="Cargando campos…" />;
  if (campos.isError) return <ErrorLectura error={campos.error} recurso="los campos del formulario" onReintentar={() => void campos.refetch()} />;

  const error = errorLocal ?? (crear.error ? mensajeDeError(crear.error) : null);
  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">
        Campos adicionales que el técnico llena en el bloque elegido del formulario de campo. Los cambios valen para las visitas nuevas; lo ya
        registrado no cambia.
      </p>
      {campos.data.length === 0 ? (
        <p className="mant-barra__texto">Aún no hay campos agregados al formulario.</p>
      ) : (
        <table className="mant-tabla">
          <thead>
            <tr>
              <th>Campo</th>
              <th>Bloque</th>
              <th>Servicio</th>
              <th>Tipo</th>
              <th>Obligatorio</th>
              <th>Estado</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {campos.data.map((c) => (
              <FilaCampo key={c.id} campo={c} />
            ))}
          </tbody>
        </table>
      )}

      <form className="mant-campo-nuevo" onSubmit={enviar} noValidate>
        <Bloque titulo="Nuevo campo">
          <Campo id="campo-nuevo-etiqueta" label="Nombre del campo" ancho="completo">
            <input
              id="campo-nuevo-etiqueta"
              type="text"
              value={borrador.etiqueta}
              maxLength={120}
              onChange={(e) => cambiar('etiqueta', e.target.value)}
            />
          </Campo>
          <Campo id="campo-nuevo-bloque" label="Bloque">
            <select id="campo-nuevo-bloque" value={borrador.bloque} onChange={(e) => cambiar('bloque', e.target.value as BloqueFormulario)}>
              {BloqueFormularioSchema.options.map((b) => (
                <option key={b} value={b}>
                  {NOMBRES_BLOQUE_FORMULARIO[b]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id="campo-nuevo-servicio" label="Tipo de servicio">
            <select
              id="campo-nuevo-servicio"
              value={borrador.tipoServicio}
              onChange={(e) => cambiar('tipoServicio', e.target.value as TipoServicio | '')}
            >
              <option value="">Todos los servicios</option>
              {TipoServicioSchema.options.map((t) => (
                <option key={t} value={t}>
                  {NOMBRES_TIPO_SERVICIO[t]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id="campo-nuevo-tipo" label="Tipo de dato">
            <select id="campo-nuevo-tipo" value={borrador.tipo} onChange={(e) => cambiar('tipo', e.target.value as TipoCampoPersonalizado)}>
              {TipoCampoPersonalizadoSchema.options.map((t) => (
                <option key={t} value={t}>
                  {NOMBRES_TIPO_CAMPO[t]}
                </option>
              ))}
            </select>
          </Campo>
          <label className="mant-campo-nuevo__obligatorio">
            <input type="checkbox" checked={borrador.requerido} onChange={(e) => cambiar('requerido', e.target.checked)} />
            Obligatorio
          </label>
          {borrador.tipo === 'LISTA' ? (
            <Campo id="campo-nuevo-opciones" label="Opciones (una por línea)" ancho="completo">
              <textarea id="campo-nuevo-opciones" rows={4} value={borrador.opciones} onChange={(e) => cambiar('opciones', e.target.value)} />
            </Campo>
          ) : null}
        </Bloque>
        {error ? (
          <p className="mant-aviso mant-aviso--error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mant-campo-nuevo__acciones">
          <Button type="submit" disabled={crear.isPending}>
            Agregar campo
          </Button>
        </div>
      </form>
    </div>
  );
}
