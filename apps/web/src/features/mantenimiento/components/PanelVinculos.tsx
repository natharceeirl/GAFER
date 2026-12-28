import { useId, useState } from 'react';
import { NOMBRES_TIPO_SERVICIO, TipoServicioSchema, type CatalogoTexto, type TipoServicio, type VinculoItemCatalogo } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { useActualizarVinculosCatalogo } from '../api/use-catalogos-texto';
import { toast } from '../../../shared/lib/toast';

/** Resumen de un vínculo junto al texto: "Solo en: DRT, DSS · Para: Roedores vivos". */
export function resumenVinculo(v: VinculoItemCatalogo | undefined): string | null {
  const partes = [
    v?.servicios?.length ? `Solo en: ${v.servicios.join(', ')}` : null,
    v?.hallazgos?.length ? `Para: ${v.hallazgos.join(', ')}` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

interface PanelVinculosProps {
  catalogo: CatalogoTexto;
  item: string;
  /** Hallazgos que se pueden vincular (solo en acciones correctivas); `null` en hallazgos. */
  hallazgos: readonly string[] | null;
  onCerrar: () => void;
}

const alternar = <T,>(lista: readonly T[], valor: T) => (lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]);

/**
 * §7.7 — en qué tipos de servicio se ofrece un hallazgo o una acción correctiva y, en una acción, a qué hallazgos
 * responde. Sin nada marcado, el texto se ofrece siempre.
 */
export function PanelVinculos({ catalogo, item, hallazgos, onCerrar }: PanelVinculosProps) {
  const actual = catalogo.vinculos?.[item];
  const [servicios, setServicios] = useState<TipoServicio[]>(actual?.servicios ?? []);
  const [marcados, setMarcados] = useState<string[]>(actual?.hallazgos ?? []);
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
