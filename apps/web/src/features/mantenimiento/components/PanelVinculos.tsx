import { useId, useState } from 'react';
import { NOMBRES_TIPO_SERVICIO, TipoServicioSchema, type CatalogoTexto, type TipoServicio, type VinculoItemCatalogo } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { useActualizarVinculosCatalogo } from '../api/use-catalogos-texto';
import { toast } from '../../../shared/lib/toast';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const nombresServicios = (v: VinculoItemCatalogo | undefined) => (v?.servicios ?? []).map((t) => NOMBRES_TIPO_SERVICIO[t]);

/** Servicios y hallazgos vinculados a un texto, para poder buscarlos. */
export const textosVinculo = (v: VinculoItemCatalogo | undefined): string[] => [...nombresServicios(v), ...(v?.hallazgos ?? [])];

/** Dónde se ofrece un texto: sus servicios (o «Todos los servicios») y, en una acción, los hallazgos a los que responde. */
export function ChipsVinculo({ vinculo, conHallazgos }: { vinculo: VinculoItemCatalogo | undefined; conHallazgos: boolean }) {
  const servicios = nombresServicios(vinculo);
  const hallazgos = vinculo?.hallazgos ?? [];
  return (
    <div className="mant-chips">
      {servicios.length ? servicios.map((s) => <span key={s} className="mant-chip">{s}</span>) : <span className="mant-chips__todos">Todos los servicios</span>}
      {conHallazgos && hallazgos.length > 0 && (
        <span className="mant-chips__hallazgos">
          Responde a: {hallazgos.join(', ')}
        </span>
      )}
    </div>
  );
}

interface PanelVinculosProps {
  catalogo: CatalogoTexto;
  item: string;
  /** Hallazgos que se pueden vincular (solo en acciones correctivas); `null` en hallazgos. */
  hallazgos: readonly string[] | null;
  /** Tarjeta del catálogo: al abrir otra acción pregunta si hay marcas sin guardar. */
  ambito: string;
  onCerrar: () => void;
}

const alternar = <T,>(lista: readonly T[], valor: T) => (lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]);

/**
 * §7.7 — en qué tipos de servicio se ofrece un hallazgo o una acción correctiva y, en una acción, a qué hallazgos
 * responde. Sin nada marcado, el texto se ofrece siempre.
 */
export function PanelVinculos({ catalogo, item, hallazgos, ambito, onCerrar }: PanelVinculosProps) {
  const actual = catalogo.vinculos?.[item];
  const [servicios, setServicios] = useState<TipoServicio[]>(actual?.servicios ?? []);
  const [marcados, setMarcados] = useState<string[]>(actual?.hallazgos ?? []);
  useCambiosSinGuardar([[...servicios].sort(), [...marcados].sort()], ambito);
  const guardar = useActualizarVinculosCatalogo();
  const id = useId();

  function enviar() {
    const vinculo: VinculoItemCatalogo = {
      ...(servicios.length ? { servicios: TipoServicioSchema.options.filter((t) => servicios.includes(t)) } : {}),
      ...(marcados.length ? { hallazgos: marcados } : {}),
    };
    const otros = Object.fromEntries(Object.entries(catalogo.vinculos ?? {}).filter(([texto]) => texto !== item));
    const vinculos = Object.keys(vinculo).length ? { ...otros, [item]: vinculo } : otros;
    guardar.mutate({ id: catalogo.id, vinculos }, {
      onSuccess: () => {
        toast.exito(`Servicios donde aparece «${item}» guardados.`);
        onCerrar();
      },
    });
  }

  return (
    <div className="dialogo-estado" role="group" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="dialogo-estado__titulo">
        Dónde se ofrece «{item}»
      </p>
      <p className="mant-barra__texto">Sin marcar ninguno, se ofrece en todos los servicios.</p>
      <fieldset className="mant-vinculos">
        <legend>Tipos de servicio</legend>
        {TipoServicioSchema.options.map((t) => (
          <label key={t}>
            <input type="checkbox" checked={servicios.includes(t)} onChange={() => setServicios(alternar(servicios, t))} />
            {` ${t} — ${NOMBRES_TIPO_SERVICIO[t]}`}
          </label>
        ))}
      </fieldset>
      {hallazgos ? (
        <fieldset className="mant-vinculos">
          <legend>Hallazgos a los que responde</legend>
          {hallazgos.length === 0 ? <p className="mant-barra__texto">No hay hallazgos en el catálogo.</p> : null}
          {hallazgos.map((h) => (
            <label key={h}>
              <input type="checkbox" checked={marcados.includes(h)} onChange={() => setMarcados(alternar(marcados, h))} />
              {` ${h}`}
            </label>
          ))}
        </fieldset>
      ) : null}
      {guardar.error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {mensajeDeError(guardar.error)}
        </p>
      ) : null}
      <div className="dialogo-estado__acciones">
        <Button type="button" onClick={enviar} disabled={guardar.isPending}>
          Guardar
        </Button>
        <Button type="button" variant="secondary" onClick={onCerrar} disabled={guardar.isPending}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
