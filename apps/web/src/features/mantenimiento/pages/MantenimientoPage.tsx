import { useState } from 'react';
import type { Equipo, Insumo, Personal } from '@gafer/contracts';
import { BookOpen, Building2, FlaskConical, Settings, SlidersHorizontal, Tags, Users, Wrench } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import type { Rol } from '../../auth/model/roles';
import { CatalogosTextoSeccion } from './CatalogosTextoSeccion';
import { CamposFormularioSeccion } from './CamposFormularioSeccion';
import { EtiquetasCatalogoSeccion } from './EtiquetasCatalogoSeccion';
import { useEtiquetasCatalogo } from '../api/use-formulario-configurable';
import { ConfiguracionSeccion } from './ConfiguracionSeccion';
import { EmpresaSeccion } from './EmpresaSeccion';
import { EquipoFormulario } from './EquipoFormulario';
import { EquiposSeccion } from './EquiposSeccion';
import { InsumoFormulario } from './InsumoFormulario';
import { InsumosSeccion } from './InsumosSeccion';
import { PersonalFormulario } from './PersonalFormulario';
import { PersonalSeccion } from './PersonalSeccion';
import './mantenimiento-page.css';

const SECCIONES = {
  insumos: { etiqueta: 'Insumos', Icono: FlaskConical },
  equipos: { etiqueta: 'Equipos', Icono: Wrench },
  personal: { etiqueta: 'Personal', Icono: Users },
  configuracion: { etiqueta: 'Configuración', Icono: Settings },
  empresa: { etiqueta: 'Datos de la empresa', Icono: Building2 },
  catalogos: { etiqueta: 'Catálogos de texto', Icono: BookOpen },
  etiquetas: { etiqueta: 'Etiquetas de códigos', Icono: Tags },
  campos: { etiqueta: 'Campos del formulario', Icono: SlidersHorizontal },
} as const;

type SeccionId = keyof typeof SECCIONES;

/**
 * Administrador tiene acceso completo a Mantenimiento; Supervisor solo edita catálogos de texto
 * (observaciones, recomendaciones) y lee la configuración — spec §7 y tabla de roles §12.
 * El orden es el de la navegación: cada rol abre en su primera sección.
 */
const SECCIONES_POR_ROL: Record<Rol, SeccionId[]> = {
  ADMINISTRADOR: ['insumos', 'equipos', 'personal', 'configuracion', 'empresa', 'catalogos', 'etiquetas', 'campos'],
  // §7.7 y §12: el Supervisor edita los catálogos de texto (hallazgos, acciones, observaciones, recomendaciones, giros…).
  // Las etiquetas de códigos de insumos y equipos y los campos de cada bloque (§4) son del Administrador.
  SUPERVISOR: ['catalogos', 'configuracion'],
};

interface MantenimientoPageProps {
  rol: Rol;
  /** Sección con la que abre (por ejemplo, equipos desde la alerta de mantenimiento); si el rol no la ve, la primera. */
  seccionInicial?: SeccionId;
  /** Abre directamente el alta de un insumo (desde la ayuda de Inventario); solo para quien ve la sección de insumos. */
  nuevoInsumo?: boolean;
}

/** Formulario abierto en lugar de la pantalla: alta (sin registro) o edición (con el registro elegido). */
type Formulario = { tipo: 'insumo'; insumo?: Insumo } | { tipo: 'equipo'; equipo?: Equipo } | { tipo: 'persona'; persona?: Personal };

export function MantenimientoPage({ rol, seccionInicial, nuevoInsumo = false }: MantenimientoPageProps) {
  const seccionesVisibles = SECCIONES_POR_ROL[rol];
  const [seccion, setSeccion] = useState<SeccionId>(
    seccionInicial && seccionesVisibles.includes(seccionInicial) ? seccionInicial : seccionesVisibles[0],
  );
  const [formulario, setFormulario] = useState<Formulario | null>(
    nuevoInsumo && seccionesVisibles.includes('insumos') ? { tipo: 'insumo' } : null,
  );
  const [aviso, setAviso] = useState<string | null>(null);
  // §13: etiquetas editadas de tipos de equipo y presentaciones, para listados y formularios de esta pantalla.
  useEtiquetasCatalogo();

  function cerrarFormulario(mensaje: string | null) {
    setFormulario(null);
    setAviso(mensaje);
  }

  function cambiarSeccion(id: SeccionId) {
    setAviso(null);
    if (id === seccion) return;

    setSeccion(id);
    const stage = document.querySelector('.app-shell__stage');
    stage?.scrollTo?.({ top: 0 });
    if (stage && getComputedStyle(stage).overflowY === 'visible') {
      document.scrollingElement?.scrollTo?.({ top: 0 });
    }
  }

  if (formulario?.tipo === 'insumo') {
    return <InsumoFormulario insumo={formulario.insumo} onTerminar={cerrarFormulario} onCancelar={() => cerrarFormulario(null)} />;
  }
  if (formulario?.tipo === 'equipo') {
    return <EquipoFormulario equipo={formulario.equipo} onTerminar={cerrarFormulario} onCancelar={() => cerrarFormulario(null)} />;
  }
  if (formulario?.tipo === 'persona') {
    return <PersonalFormulario persona={formulario.persona} onTerminar={cerrarFormulario} onCancelar={() => cerrarFormulario(null)} />;
  }

  return (
    <div className="mant-page">
      <TicketHeader
        code="CATÁLOGOS · §7"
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
                  onClick={() => cambiarSeccion(id)}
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
        <div className="mant-contenido">
          {aviso ? (
            <p className="mant-aviso mant-aviso--ok" role="status">
              {aviso}
            </p>
          ) : null}
          {seccion === 'insumos' && <InsumosSeccion onNuevo={() => setFormulario({ tipo: 'insumo' })} onEditar={(insumo) => setFormulario({ tipo: 'insumo', insumo })} />}
          {seccion === 'equipos' && <EquiposSeccion onNuevo={() => setFormulario({ tipo: 'equipo' })} onEditar={(equipo) => setFormulario({ tipo: 'equipo', equipo })} />}
          {seccion === 'personal' && <PersonalSeccion onNuevo={() => setFormulario({ tipo: 'persona' })} onEditar={(persona) => setFormulario({ tipo: 'persona', persona })} />}
          {seccion === 'configuracion' && <ConfiguracionSeccion soloLectura={rol !== 'ADMINISTRADOR'} />}
          {seccion === 'empresa' && rol === 'ADMINISTRADOR' && <EmpresaSeccion />}
          {seccion === 'etiquetas' && <EtiquetasCatalogoSeccion />}
          {seccion === 'campos' && rol === 'ADMINISTRADOR' && <CamposFormularioSeccion />}
          {seccion === 'catalogos' && <CatalogosTextoSeccion />}
        </div>
      </div>
    </div>
  );
}
