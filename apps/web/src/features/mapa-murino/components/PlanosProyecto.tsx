import { useEffect, useState } from 'react';
import { LIMITES_MAPA } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { usePlanos } from '../api/use-mapa';
import { puedeCrearPlanos } from '../model/mapa-mapper';
import { CargandoMapa, ErrorLecturaMapa } from './EstadoConsultaMapa';
import { MapaDelPlano } from './MapaDelPlano';
import { NuevoPlanoForm } from './NuevoPlanoForm';
import type { VisitaElegida } from './GenerarReporteRoedores';

interface Props {
  proyectoId: string;
  rol: string;
  /** Visita que se ve en el mapa del plano activo. */
  onVisitaVista?: (visita: VisitaElegida | null) => void;
  /** GAF-102: capa opcional del aura y quién la activa o desactiva. */
  aura?: boolean;
  onCambiarAura?: (aura: boolean) => void;
  /** Visita que se muestra al abrir cada plano, si la tiene (spec §4: la del reporte a corregir). */
  visitaInicialId?: string;
}

/** Planos de una sede (hasta 20, §5.1): pestañas para elegir uno y, para la gestión, el alta de uno nuevo. */
export function PlanosProyecto({ proyectoId, rol, onVisitaVista, aura = true, onCambiarAura, visitaInicialId }: Props) {
  const planos = usePlanos(proyectoId);
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const gestiona = puedeCrearPlanos(rol);
  const sinMapa = creando || (planos.data !== undefined && planos.data.length === 0);

  // Sin un mapa a la vista no hay visita elegida: el reporte vuelve a tomar la última.
  useEffect(() => {
    if (sinMapa) onVisitaVista?.(null);
  }, [sinMapa, onVisitaVista]);

  if (planos.isPending) return <CargandoMapa mensaje="Cargando planos…" />;
  if (planos.isError) return <ErrorLecturaMapa error={planos.error} recurso="los planos" onReintentar={() => planos.refetch()} />;

  const lista = planos.data;
  const activo = lista.find((p) => p.id === planoId) ?? lista[0] ?? null;
  const lleno = lista.length >= LIMITES_MAPA.planosPorProyecto;

  if (creando) {
    return (
      <NuevoPlanoForm
        proyectoId={proyectoId}
        onCreado={(plano) => {
          setPlanoId(plano.id);
          setCreando(false);
        }}
        onCancelar={() => setCreando(false)}
      />
    );
  }

  if (!activo) {
    return (
      <div className="mapa-vacio">
        <p className="mapa-aviso">Esta sede todavía no tiene planos.</p>
        {gestiona ? (
          <div>
            <Button type="button" onClick={() => setCreando(true)}>
              Nuevo plano
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <nav className="mapa-planos" aria-label="Planos del proyecto">
        {lista.map((p) => (
          <button
            type="button"
            key={p.id}
            className={p.id === activo.id ? 'mapa-planos__item mapa-planos__item--activo' : 'mapa-planos__item'}
            aria-current={p.id === activo.id ? 'true' : undefined}
            onClick={() => setPlanoId(p.id)}
          >
            {p.nombre}
          </button>
        ))}
        {gestiona ? (
          <button
            type="button"
            className="mapa-planos__item"
            onClick={() => setCreando(true)}
            disabled={lleno}
            title={lleno ? `La sede ya tiene ${LIMITES_MAPA.planosPorProyecto} planos, el máximo permitido.` : undefined}
          >
            + Plano
          </button>
        ) : null}
        <span className="mapa-base__limite tabular">
          {lista.length}/{LIMITES_MAPA.planosPorProyecto} planos
        </span>
      </nav>

      <MapaDelPlano
        key={activo.id}
        plano={activo}
        proyectoId={proyectoId}
        gestiona={gestiona}
        onVisitaVista={onVisitaVista}
        aura={aura}
        onCambiarAura={onCambiarAura}
        visitaInicialId={visitaInicialId}
      />
    </>
  );
}
