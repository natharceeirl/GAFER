import { useState } from 'react';
import type { EstadoDocumento } from '@gafer/contracts';
import { useSesion } from '../shared/api/sesion';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { LogoGafer } from '../shared/ui/atoms/LogoGafer';
import { BotonTema } from '../shared/ui/atoms/BotonTema';
import { useBarraLateral } from '../shared/lib/barra-lateral';
import { NOMBRE_ROL, type Rol } from '../features/auth/model/roles';
import { DashboardPage } from '../features/estadisticas/pages/DashboardPage';
import { ClientesModule } from '../features/cliente-expediente/pages/ClientesModule';
import { BandejaAprobacionPage } from '../features/documentos/pages/BandejaAprobacionPage';
import { DocumentoDetailPage } from '../features/documentos/pages/DocumentoDetailPage';
import { MapaMurinoPage, type SeleccionMapa } from '../features/mapa-murino/pages/MapaMurinoPage';
import { MantenimientoPage } from '../features/mantenimiento/pages/MantenimientoPage';
import { InventarioPage } from '../features/inventario/pages/InventarioPage';
import { ProgramacionPage } from '../features/programacion/pages/ProgramacionPage';
import type { PreseleccionVisita } from '../features/programacion/model/programacion';
import { AuditoriaPage } from '../features/auditoria/pages/AuditoriaPage';
import './app-shell.css';

type Pantalla =
  | 'DASHBOARD'
  | 'PROGRAMACION'
  | 'CLIENTES'
  | 'DOCUMENTOS'
  | 'MAPA_MURINO'
  | 'MANTENIMIENTO'
  | 'INVENTARIO'
  | 'AUDITORIA';

/**
 * Backoffice web para Administrador y Supervisor (§16). El técnico y el
 * formulario de campo viven solo en la app Android (decisiones C10 y C11);
 * Mantenimiento e Inventario se restringen por rol dentro de cada pantalla.
 */
const PANTALLAS: Array<{ id: Pantalla; etiqueta: string }> = [
  { id: 'DASHBOARD', etiqueta: 'Panel de control' },
  { id: 'PROGRAMACION', etiqueta: 'Programación' },
  { id: 'CLIENTES', etiqueta: 'Clientes' },
  { id: 'DOCUMENTOS', etiqueta: 'Documentos' },
  { id: 'MAPA_MURINO', etiqueta: 'Mapa Murino' },
  { id: 'MANTENIMIENTO', etiqueta: 'Mantenimiento' },
  { id: 'INVENTARIO', etiqueta: 'Inventario' },
  { id: 'AUDITORIA', etiqueta: 'Auditoría' },
];

/** La bitácora de auditoría es exclusiva del Administrador (decisión C6). */
const SOLO_ADMINISTRADOR: Pantalla[] = ['AUDITORIA'];

export function AppShell() {
  const usuarioSesion = useSesion((s) => s.usuario);

  if (!usuarioSesion) return <LoginPage />;

  /** El rol sale de la sesión del API; la web solo admite Administrador y Supervisor (§16). */
  const sesion = { rol: usuarioSesion.cargo as Rol, usuario: usuarioSesion.usuario };

  // La clave reinicia el armazón al cambiar de usuario: pantalla inicial y su propia preferencia de barra.
  return <ShellConSesion key={sesion.usuario} rol={sesion.rol} usuario={sesion.usuario} />;
}

function ShellConSesion(sesion: { rol: Rol; usuario: string }) {
  const cerrarSesion = useSesion((s) => s.cerrar);
  const [pantalla, setPantalla] = useState<Pantalla>('DASHBOARD');
  const [documentoAbierto, setDocumentoAbierto] = useState<string | null>(null);
  /** Spec §4: el informe se abrió desde su reporte de roedores para corregirlo: entra directo a editar el contenido. */
  const [editarContenido, setEditarContenido] = useState(false);
  const [mapaSeleccion, setMapaSeleccion] = useState<SeleccionMapa | null>(null);
  /** El acceso directo del panel abre Documentos filtrado en «En revisión»; el menú lo abre sin filtro. */
  const [filtroDocumentos, setFiltroDocumentos] = useState<EstadoDocumento | undefined>(undefined);
  /** GAF-69: una alerta del panel abre el expediente de su cliente. */
  const [clienteAbierto, setClienteAbierto] = useState<string | null>(null);
  /**
   * Spec §7.5: la alerta de mantenimiento de equipo abre Mantenimiento en la sección de equipos; la ayuda de Inventario
   * lo abre en insumos con el alta de un insumo nuevo.
   */
  const [seccionMantenimiento, setSeccionMantenimiento] = useState<'equipos' | 'insumos' | undefined>(undefined);
  const [nuevoInsumo, setNuevoInsumo] = useState(false);
  /** El resumen del alta rápida abre Programación con el cliente, la sede y el servicio recién creados. */
  const [preseleccionVisita, setPreseleccionVisita] = useState<PreseleccionVisita | undefined>(undefined);
  const barra = useBarraLateral(sesion.usuario);

  const pantallasVisibles = PANTALLAS.filter((p) => sesion.rol === 'ADMINISTRADOR' || !SOLO_ADMINISTRADOR.includes(p.id));

  function abrirDocumento(id: string, editar = false) {
    setPantalla('DOCUMENTOS');
    setDocumentoAbierto(id);
    setEditarContenido(editar);
  }

  return (
    <div className={barra.oculta ? 'app-shell app-shell--barra-oculta' : 'app-shell'}>
      <nav id="menu-principal" className="app-shell__rail" aria-label="Menú principal">
        <button
          type="button"
          className="app-shell__plegar"
          aria-expanded={!barra.oculta}
          aria-controls="menu-principal-opciones"
          onClick={barra.alternar}
        >
          <span aria-hidden="true">{barra.oculta ? '»' : '«'}</span>
          <span className="app-shell__plegar-texto">{barra.oculta ? 'Mostrar menú' : 'Ocultar menú'}</span>
        </button>

        {/* Con la barra oculta las opciones siguen en el DOM pero `hidden` las saca de la vista y del lector de pantalla. */}
        <div id="menu-principal-opciones" className="app-shell__opciones" hidden={barra.oculta}>
          <LogoGafer ancho={148} />
          <ul className="app-shell__nav">
            {pantallasVisibles.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={
                    pantalla === item.id ? 'app-shell__nav-btn app-shell__nav-btn--activo' : 'app-shell__nav-btn'
                  }
                  onClick={() => {
                    setPantalla(item.id);
                    setDocumentoAbierto(null);
                    setEditarContenido(false);
                    setFiltroDocumentos(undefined);
                    setClienteAbierto(null);
                    setSeccionMantenimiento(undefined);
                    setNuevoInsumo(false);
                    setPreseleccionVisita(undefined);
                  }}
                >
                  {item.etiqueta}
                </button>
              </li>
            ))}
          </ul>

          <div className="app-shell__sesion">
            <div className="app-shell__sesion-usuario">
              <span className="app-shell__sesion-nombre">{sesion.usuario}</span>
              <span className="app-shell__sesion-rol">{NOMBRE_ROL[sesion.rol]}</span>
            </div>
            <BotonTema />
            <button type="button" className="app-shell__salir" onClick={cerrarSesion}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </nav>

      {/* El contenido tiene su propio scroll; la clave lo reinicia al cambiar de pantalla o abrir un documento. */}
      <div className="app-shell__stage" key={`${pantalla}:${documentoAbierto ?? ''}`}>
        {pantalla === 'DASHBOARD' ? (
          <DashboardPage
            rol={sesion.rol}
            onAbrirDocumento={abrirDocumento}
            onAbrirCliente={(clienteId) => {
              setClienteAbierto(clienteId);
              setPantalla('CLIENTES');
            }}
            onAbrirMapa={(clienteId, proyectoId) => {
              setMapaSeleccion({ clienteId, proyectoId });
              setPantalla('MAPA_MURINO');
            }}
            onAbrirInventario={() => setPantalla('INVENTARIO')}
            onAbrirEquipos={
              sesion.rol === 'ADMINISTRADOR'
                ? () => {
                    setSeccionMantenimiento('equipos');
                    setNuevoInsumo(false);
                    setPantalla('MANTENIMIENTO');
                  }
                : undefined
            }
            onVerDocumentosPendientes={() => {
              setFiltroDocumentos('ENVIADO_A_REVISION');
              setDocumentoAbierto(null);
              setPantalla('DOCUMENTOS');
            }}
          />
        ) : null}
        {pantalla === 'PROGRAMACION' ? <ProgramacionPage preseleccion={preseleccionVisita} /> : null}
        {pantalla === 'CLIENTES' ? (
          <ClientesModule
            rol={sesion.rol}
            onAbrirMapaMurino={(clienteId) => {
              setMapaSeleccion({ clienteId });
              setPantalla('MAPA_MURINO');
            }}
            clienteInicial={clienteAbierto}
            onProgramarVisita={(seleccion) => {
              setPreseleccionVisita(seleccion);
              setPantalla('PROGRAMACION');
            }}
          />
        ) : null}
        {pantalla === 'DOCUMENTOS' ? (
          documentoAbierto ? (
            <DocumentoDetailPage
              key={documentoAbierto}
              id={documentoAbierto}
              rol={sesion.rol}
              onVolver={() => {
                setDocumentoAbierto(null);
                setEditarContenido(false);
              }}
              onAbrirDocumento={(id) => abrirDocumento(id)}
              editarContenidoAlAbrir={editarContenido}
              onCorregirInforme={(id) => abrirDocumento(id, true)}
              onAbrirMapaMurino={(seleccion) => {
                setMapaSeleccion(seleccion);
                setPantalla('MAPA_MURINO');
              }}
            />
          ) : (
            <BandejaAprobacionPage onAbrirDocumento={(id) => abrirDocumento(id)} filtroInicial={filtroDocumentos} />
          )
        ) : null}
        {pantalla === 'MAPA_MURINO' ? <MapaMurinoPage seleccion={mapaSeleccion} onSeleccionar={setMapaSeleccion} rol={sesion.rol} /> : null}
        {pantalla === 'MANTENIMIENTO' ? <MantenimientoPage rol={sesion.rol} seccionInicial={seccionMantenimiento} nuevoInsumo={nuevoInsumo} /> : null}
        {pantalla === 'INVENTARIO' ? (
          <InventarioPage
            rol={sesion.rol}
            onRegistrarInsumo={
              sesion.rol === 'ADMINISTRADOR'
                ? () => {
                    setSeccionMantenimiento('insumos');
                    setNuevoInsumo(true);
                    setPantalla('MANTENIMIENTO');
                  }
                : undefined
            }
          />
        ) : null}
        {pantalla === 'AUDITORIA' && sesion.rol === 'ADMINISTRADOR' ? <AuditoriaPage /> : null}
      </div>
    </div>
  );
}
