import { useState } from 'react';
import type { Equipo, Insumo, Personal, Proveedor } from '@gafer/contracts';
import { BookOpen, Building2, FlaskConical, SlidersHorizontal, Tags, Truck, Users, Wrench } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import type { Rol } from '../../auth/model/roles';
import { CatalogosTextoSeccion } from './CatalogosTextoSeccion';
import { CamposFormularioSeccion } from './CamposFormularioSeccion';
import { EtiquetasCatalogoSeccion } from './EtiquetasCatalogoSeccion';
import { useEtiquetasCatalogo } from '../api/use-formulario-configurable';
import { EmpresaFirmaSeccion } from './EmpresaFirmaSeccion';
import { EquipoFormulario } from './EquipoFormulario';
import { EquiposSeccion } from './EquiposSeccion';
import { InsumoFormulario } from './InsumoFormulario';
import { InsumosSeccion } from './InsumosSeccion';
import { PersonalFormulario } from './PersonalFormulario';
import { PersonalSeccion } from './PersonalSeccion';
import { ProveedorFormulario } from './ProveedorFormulario';
import { ProveedoresSeccion } from './ProveedoresSeccion';
import './mantenimiento-page.css';
import { confirmarSalida } from '../../../shared/lib/cambios-sin-guardar';

const SECCIONES = {
  insumos: { etiqueta: 'Insumos', Icono: FlaskConical },
  equipos: { etiqueta: 'Equipos', Icono: Wrench },
  proveedores: { etiqueta: 'Proveedores', Icono: Truck },
  personal: { etiqueta: 'Personal', Icono: Users },
  empresa: { etiqueta: 'Empresa y firma', Icono: Building2 },
  catalogos: { etiqueta: 'Catálogos de texto', Icono: BookOpen },
  etiquetas: { etiqueta: 'Etiquetas de códigos', Icono: Tags },
  campos: { etiqueta: 'Campos del formulario', Icono: SlidersHorizontal },
} as const;

type SeccionId = keyof typeof SECCIONES;

/**
 * Administrador tiene acceso completo a Mantenimiento; Supervisor solo edita catálogos de texto
 * (observaciones, recomendaciones) y lee la firma y la resolución de los PDF — spec §7 y tabla de roles §12.
 * El orden es el de la navegación: cada rol abre en su primera sección.
 */
const SECCIONES_POR_ROL: Record<Rol, SeccionId[]> = {
  ADMINISTRADOR: ['insumos', 'equipos', 'proveedores', 'personal', 'empresa', 'catalogos', 'etiquetas', 'campos'],
  // §7.7 y §12: el Supervisor edita los catálogos de texto (hallazgos, acciones, observaciones, recomendaciones, giros…).
  // Las etiquetas de códigos de insumos y equipos y los campos de cada bloque (§4) son del Administrador.
  SUPERVISOR: ['catalogos', 'empresa'],
};

interface MantenimientoPageProps {
  rol: Rol;
  /** Sección con la que abre (por ejemplo, equipos desde la alerta de mantenimiento); si el rol no la ve, la primera. */
  seccionInicial?: SeccionId;
  /** Abre directamente el alta de un insumo (desde la ayuda de Inventario); solo para quien ve la sección de insumos. */
  nuevoInsumo?: boolean;
  /** Cambia cada vez que se elige Mantenimiento en el menú: cierra el formulario abierto y vuelve a la lista de la sección. */
  visita?: number;
}

/** Formulario abierto en lugar de la pantalla: alta (sin registro) o edición (con el registro elegido). */
type Formulario =
  | { tipo: 'insumo'; insumo?: Insumo }
  | { tipo: 'equipo'; equipo?: Equipo }
  | { tipo: 'proveedor'; proveedor?: Proveedor }
  | { tipo: 'persona'; persona?: Personal };

export function MantenimientoPage({ rol, seccionInicial, nuevoInsumo = false, visita = 0 }: MantenimientoPageProps) {
  const seccionesVisibles = SECCIONES_POR_ROL[rol];
  const [seccion, setSeccion] = useState<SeccionId>(
    seccionInicial && seccionesVisibles.includes(seccionInicial) ? seccionInicial : seccionesVisibles[0],
  );
  const [formulario, setFormulario] = useState<Formulario | null>(
    nuevoInsumo && seccionesVisibles.includes('insumos') ? { tipo: 'insumo' } : null,
  );
  /** Registro recién guardado: su lista lo muestra primero y resaltado (0.4). El éxito ya se confirmó con un toast. */
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [visitaAtendida, setVisitaAtendida] = useState(visita);
  if (visita !== visitaAtendida) {
    setVisitaAtendida(visita);
    setFormulario(null);
    setResaltado(null);
  }
  // §13: etiquetas editadas de tipos de equipo y presentaciones, para listados y formularios de esta pantalla.
  useEtiquetasCatalogo();

  function cerrarFormulario(id: string | null) {
    setFormulario(null);
    setResaltado(id);
  }

  function cambiarSeccion(id: SeccionId) {
    setResaltado(null);
    if (id === seccion) return;

    setSeccion(id);
    const stage = document.querySelector('.app-shell__stage');
    stage?.scrollTo?.({ top: 0 });
    if (stage && getComputedStyle(stage).overflowY === 'visible') {
      document.scrollingElement?.scrollTo?.({ top: 0 });
    }
  }

  if (formulario?.tipo === 'insumo') {
    return <InsumoFormulario insumo={formulario.insumo} onTerminar={(_, id) => cerrarFormulario(id)} onCancelar={() => cerrarFormulario(null)} />;
  }
  if (formulario?.tipo === 'equipo') {
    return <EquipoFormulario equipo={formulario.equipo} onTerminar={(_, id) => cerrarFormulario(id)} onCancelar={() => cerrarFormulario(null)} />;
  }
  if (formulario?.tipo === 'proveedor') {
    return <ProveedorFormulario proveedor={formulario.proveedor} onTerminar={cerrarFormulario} onCancelar={() => cerrarFormulario(null)} />;
  }
  if (formulario?.tipo === 'persona') {
    return <PersonalFormulario persona={formulario.persona} onTerminar={(_, id) => cerrarFormulario(id)} onCancelar={() => cerrarFormulario(null)} />;
  }

  return (
    <div className="mant-page">
      <TicketHeader
        code="CATÁLOGOS"
        title="Mantenimiento"
        meta={rol === 'ADMINISTRADOR' ? 'Catálogos editables — acceso completo' : 'Catálogos de texto — acceso de Supervisor'}
        subnav={(
          <nav className="mant-nav" aria-label="Secciones de mantenimiento">
            {seccionesVisibles.map((id) => {
              const { etiqueta, Icono } = SECCIONES[id];
              return (
                <button
                  key={id}
                  type="button"
                  className="mant-nav__item"
                  aria-current={seccion === id ? 'true' : undefined}
                  onClick={() => (id === seccion ? cambiarSeccion(id) : confirmarSalida(() => cambiarSeccion(id)))}
                >
                  <Icono size={16} aria-hidden="true" />
                  {etiqueta}
                </button>
              );
            })}
          </nav>
        )}
      />

      <div className="mant-page__body">
        <div className="mant-contenido" key={visita}>
          {seccion === 'insumos' && <InsumosSeccion resaltarId={resaltado} onNuevo={() => setFormulario({ tipo: 'insumo' })} onEditar={(insumo) => setFormulario({ tipo: 'insumo', insumo })} />}
          {seccion === 'equipos' && <EquiposSeccion resaltarId={resaltado} onNuevo={() => setFormulario({ tipo: 'equipo' })} onEditar={(equipo) => setFormulario({ tipo: 'equipo', equipo })} />}
          {seccion === 'proveedores' && <ProveedoresSeccion resaltarId={resaltado} onNuevo={() => setFormulario({ tipo: 'proveedor' })} onEditar={(proveedor) => setFormulario({ tipo: 'proveedor', proveedor })} />}
          {seccion === 'personal' && <PersonalSeccion resaltarId={resaltado} onNuevo={() => setFormulario({ tipo: 'persona' })} onEditar={(persona) => setFormulario({ tipo: 'persona', persona })} />}
          {seccion === 'empresa' && <EmpresaFirmaSeccion soloLectura={rol !== 'ADMINISTRADOR'} />}
          {seccion === 'etiquetas' && <EtiquetasCatalogoSeccion />}
          {seccion === 'campos' && rol === 'ADMINISTRADOR' && <CamposFormularioSeccion />}
          {seccion === 'catalogos' && <CatalogosTextoSeccion />}
        </div>
      </div>
    </div>
  );
}
