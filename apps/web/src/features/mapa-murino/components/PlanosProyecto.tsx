import { useId, useState } from 'react';
import { LIMITES_MAPA } from '@gafer/contracts';
import { MapPin } from 'lucide-react';
import { Button } from '../../../shared/ui/atoms/Button';
import { usePlanos } from '../api/use-mapa';
import { puedeCrearPlanos } from '../model/mapa-mapper';
import { CargandoMapa, ErrorLecturaMapa } from './EstadoConsultaMapa';
import { GenerarReporteRoedores, type VisitaElegida } from './GenerarReporteRoedores';
import { MapaDelPlano } from './MapaDelPlano';
import { NuevoPlanoForm } from './NuevoPlanoForm';

interface Props {
  proyectoId: string;
  rol: string;
  /** GAF-102: capa opcional del aura y quién la activa o desactiva. */
  aura?: boolean;
  onCambiarAura?: (aura: boolean) => void;
  /** Visita que se muestra al abrir cada plano, si la tiene (spec §4: la del reporte a corregir). */
  visitaInicialId?: string;
}

/** Planos de una sede (hasta 20, §5.1): pestañas para elegir uno y, para la gestión, el alta de uno nuevo. */
export function PlanosProyecto({ proyectoId, rol, aura = true, onCambiarAura, visitaInicialId }: Props) {
  const planos = usePlanos(proyectoId);
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [visitaVista, setVisitaVista] = useState<VisitaElegida | null>(null);
  const tituloVacio = useId();
  const gestiona = puedeCrearPlanos(rol);

  if (planos.isPending) return <CargandoMapa mensaje="Cargando planos…" />;
  if (planos.isError) return <ErrorLecturaMapa error={planos.error} recurso="los planos" onReintentar={() => planos.refetch()} />;

  const lista = planos.data;
  const activo = lista.find((p) => p.id === planoId) ?? lista[0] ?? null;
  const lleno = lista.length >= LIMITES_MAPA.planosPorProyecto;

  if (!activo && !creando) {
    return (
      <section className="mapa-vacio" aria-labelledby={tituloVacio}>
        <MapPin size={28} aria-hidden="true" />
        <div className="mapa-vacio__texto">
          <h2 id={tituloVacio}>Esta sede todavía no tiene planos</h2>
          <p>Sube una imagen o plano base para ubicar estaciones de control de roedores.</p>
        </div>
        {gestiona ? (
          <Button type="button" onClick={() => setCreando(true)}>
            Nuevo plano
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <>
      {activo ? (
        <div className="mapa-planos-barra">
          <nav className="mapa-planos" aria-label="Planos del proyecto">
            {lista.map((p) => (
              <button
                type="button"
                key={p.id}
                className={p.id === activo.id ? 'mapa-planos__item mapa-planos__item--activo' : 'mapa-planos__item'}
                aria-current={p.id === activo.id ? 'true' : undefined}
                disabled={creando}
                onClick={() => {
                  if (p.id !== activo.id) setVisitaVista(null);
                  setPlanoId(p.id);
                }}
              >
                {p.nombre}
              </button>
            ))}
            {gestiona ? (
              <button
                type="button"
                className="mapa-planos__item"
                onClick={() => {
                  setVisitaVista(null);
                  setCreando(true);
                }}
                disabled={lleno || creando}
                title={lleno ? `La sede ya tiene ${LIMITES_MAPA.planosPorProyecto} planos, el máximo permitido.` : undefined}
              >
                + Plano
              </button>
            ) : null}
            <span className="mapa-base__limite tabular">
              {lista.length}/{LIMITES_MAPA.planosPorProyecto} planos
            </span>
          </nav>
          <GenerarReporteRoedores proyectoId={proyectoId} rol={rol} visita={visitaVista} incluirAura={aura} />
        </div>
      ) : null}

      {creando ? (
        <NuevoPlanoForm
          proyectoId={proyectoId}
          onCreado={(plano) => {
            setPlanoId(plano.id);
            setCreando(false);
          }}
          onCancelar={() => setCreando(false)}
        />
      ) : activo ? (
        <MapaDelPlano
          key={activo.id}
          plano={activo}
          proyectoId={proyectoId}
          gestiona={gestiona}
          onVisitaVista={setVisitaVista}
          aura={aura}
          onCambiarAura={onCambiarAura}
          visitaInicialId={visitaInicialId}
        />
      ) : null}
    </>
  );
}
