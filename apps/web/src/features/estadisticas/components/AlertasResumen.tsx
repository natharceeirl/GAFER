import { useLayoutEffect, useRef, useState } from 'react';
import type { Alerta, CategoriaAlerta } from '@gafer/contracts';
import { BadgeCheck, CalendarClock, FileClock, FilePen, PackageMinus, Rat, Scale, UserX, X, type LucideIcon } from 'lucide-react';
import { fechaCorta, fechasLegibles } from '../../../shared/lib/fecha';
import { agruparAlertas, enlaceDeAlerta, type EnlaceAlerta } from '../model/estadisticas';
import { DataTable } from '../../../shared/ui/molecules/DataTable';

interface Props {
  alertas: Alerta[];
  /** Fecha de hoy (YYYY-MM-DD) para escribir «Hoy»/«Ayer» en las filas. */
  hoy: string;
  onAbrir: (enlace: EnlaceAlerta) => void;
  /** Destinos que el rol no puede abrir: sus alertas se leen, sin enlace. */
  sinAcceso?: ReadonlyArray<EnlaceAlerta['tipo']>;
}

const DESTINO: Record<EnlaceAlerta['tipo'], string> = {
  documento: 'Abrir documento →',
  certificado: 'Ver certificado →',
  mapa: 'Ver mapa →',
  cliente: 'Ver cliente →',
  inventario: 'Ver inventario →',
  equipos: 'Ver equipos →',
};

/** Icono de cada categoría: acompaña al número y no se anuncia, porque el título ya nombra la alerta. */
const ICONO: Record<CategoriaAlerta, LucideIcon> = {
  ESTACION_AURA_ROJA: Rat,
  CERTIFICADO_POR_VENCER: BadgeCheck,
  STOCK_BAJO: PackageMinus,
  EQUIPO_MANTENIMIENTO: CalendarClock,
  DOCUMENTO_PENDIENTE: FileClock,
  CORRECCION_SOLICITADA: FilePen,
  CONSUMO_SIN_CONVERSION: Scale,
  CLIENTE_SIN_SERVICIO: UserX,
};

/**
 * Alertas activas (§11, GAF-74) resumidas en una tarjeta por categoría con alertas: el espacio no crece con la cantidad de alertas.
 * Cada tarjeta abre un panel lateral con las acciones de su categoría.
 */
export function AlertasResumen({ alertas, hoy, onAbrir, sinAcceso = [] }: Props) {
  const todos = agruparAlertas(alertas);
  /** Solo las categorías con alertas llevan tarjeta; las vacías se nombran en una línea discreta. */
  const grupos = todos.filter((g) => g.alertas.length > 0);
  const vacios = todos.filter((g) => g.alertas.length === 0);
  const [abierta, setAbierta] = useState<CategoriaAlerta | null>(null);
  const grupo = grupos.find((g) => g.categoria === abierta);
  const categoriaActiva = grupo?.categoria;
  const dialogo = useRef<HTMLDialogElement>(null);
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const tarjetaActiva = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const panel = dialogo.current;
    if (!panel) {
      if (abierta) setAbierta(null);
      return;
    }

    const tarjeta = tarjetaActiva.current;
    panel.showModal();
    botonCerrar.current?.focus({ preventScroll: true });
    return () => {
      panel.close();
      if (tarjeta?.isConnected) tarjeta.focus({ preventScroll: true });
    };
  }, [abierta, categoriaActiva]);

  function cerrar() {
    setAbierta(null);
  }

  return (
    <div className="alertas">
      <div className="alertas__tarjetas">
        {grupos.map((g) => {
          const Icono = ICONO[g.categoria];
          const expandida = categoriaActiva === g.categoria;
          const clases = [
            'alertas__tarjeta',
            `alertas__tarjeta--${g.tono}`,
            expandida ? 'alertas__tarjeta--abierta' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={g.categoria}
              type="button"
              className={clases}
              aria-expanded={expandida}
              aria-haspopup="dialog"
              aria-controls={expandida ? 'alertas-drawer' : undefined}
              onClick={(e) => {
                tarjetaActiva.current = e.currentTarget;
                setAbierta(g.categoria);
              }}
            >
              <span className="alertas__cifra">
                <b className="tabular">{g.alertas.length}</b>
                <Icono className="alertas__icono" size={26} aria-hidden="true" />
              </span>
              <span>{g.titulo}</span>
            </button>
          );
        })}
      </div>

      {vacios.length > 0 ? <p className="alertas__vacias">Sin alertas en: {vacios.map((g) => g.titulo).join(' · ')}.</p> : null}

      {grupo ? (
        <dialog
          ref={dialogo}
          id="alertas-drawer"
          className={`alertas__drawer alertas__drawer--${grupo.tono}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="alertas-drawer-titulo"
          onCancel={(e) => {
            e.preventDefault();
            cerrar();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) cerrar();
          }}
        >
          <div className="alertas__drawer-cabecera">
            <h3 id="alertas-drawer-titulo">
              {grupo.titulo} <span className="tabular">({grupo.alertas.length})</span>
            </h3>
            <button ref={botonCerrar} type="button" className="alertas__cerrar" onClick={cerrar}>
              <X size={16} aria-hidden="true" />
              Cerrar
            </button>
          </div>
          <DataTable
            filas={grupo.alertas}
            clave={(a) => a.id}
            ariaLabel={grupo.titulo}
            busqueda={grupo.alertas.length > 5 ? { placeholder: 'Buscar en las alertas…', textoBusqueda: (a) => `${fechasLegibles(a.mensaje)} ${a.mensaje}` } : undefined}
            paginacion={{ tamanoInicial: 10 }}
            columnas={[
              {
                id: 'alerta',
                etiqueta: 'Alerta',
                valorOrden: (a) => a.mensaje,
                render: (a) => {
                  const enlace = enlaceDeAlerta(a);
                  if (sinAcceso.includes(enlace.tipo)) {
                    return (
                      <span className="alertas__fila alertas__fila--solo-lectura">
                        <span className="alertas__texto">{fechasLegibles(a.mensaje)}</span>
                      </span>
                    );
                  }
                  return (
                    <button
                      type="button"
                      className="alertas__fila"
                      onClick={() => {
                        cerrar();
                        onAbrir(enlace);
                      }}
                    >
                      <span className="alertas__texto">{fechasLegibles(a.mensaje)}</span>
                      <span className="alertas__ir">{DESTINO[enlace.tipo]}</span>
                    </button>
                  );
                },
              },
              { id: 'fecha', etiqueta: 'Fecha', valorOrden: (a) => a.fecha, render: (a) => <span className="tabular">{fechaCorta(a.fecha, hoy)}</span> },
            ]}
          />
        </dialog>
      ) : null}
    </div>
  );
}
