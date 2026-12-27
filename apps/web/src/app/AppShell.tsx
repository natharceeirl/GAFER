import { useEffect, useRef, useState } from 'react';
import type { EstadoDocumento } from '@gafer/contracts';
import {
  Building2, Calendar, FileText, LayoutDashboard, LogOut, MapPin, Package, PanelLeftClose, PanelLeftOpen, ShieldCheck,
  Wrench, type LucideIcon,
} from 'lucide-react';
import { useSesion } from '../shared/api/sesion';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { LogoGafer } from '../shared/ui/atoms/LogoGafer';
import { BotonTema } from '../shared/ui/atoms/BotonTema';
import { ToastContainer } from '../shared/ui/molecules/ToastContainer';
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
const PANTALLAS: Array<{ id: Pantalla; etiqueta: string; Icono: LucideIcon }> = [
  { id: 'DASHBOARD', etiqueta: 'Panel de control', Icono: LayoutDashboard },
  { id: 'PROGRAMACION', etiqueta: 'Programación', Icono: Calendar },
  { id: 'CLIENTES', etiqueta: 'Clientes', Icono: Building2 },
  { id: 'DOCUMENTOS', etiqueta: 'Documentos', Icono: FileText },
  { id: 'MAPA_MURINO', etiqueta: 'Mapa Murino', Icono: MapPin },
  { id: 'MANTENIMIENTO', etiqueta: 'Mantenimiento', Icono: Wrench },
  { id: 'INVENTARIO', etiqueta: 'Inventario', Icono: Package },
  { id: 'AUDITORIA', etiqueta: 'Auditoría', Icono: ShieldCheck },
];

/** La bitácora de auditoría es exclusiva del Administrador (decisión C6). */
const SOLO_ADMINISTRADOR: Pantalla[] = ['AUDITORIA'];

export function AppShell() {
  const usuarioSesion = useSesion((s) => s.usuario);

  return (
    <>
      {usuarioSesion ? (
        // La clave reinicia el armazón al cambiar de usuario, con su propia preferencia de barra.
        <ShellConSesion key={usuarioSesion.usuario} rol={usuarioSesion.cargo as Rol} usuario={usuarioSesion.usuario} />
      ) : <LoginPage />}
      <ToastContainer />
    </>
  );
}

function ShellConSesion(sesion: { rol: Rol; usuario: string }) {
  const cerrarSesion = useSesion((s) => s.cerrar);
  const [pantalla, setPantalla] = useState<Pantalla>('DASHBOARD');
  const [documentoAbierto, setDocumentoAbierto] = useState<string | null>(null);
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
  const etiquetaPlegar = barra.oculta ? 'Mostrar menú' : 'Ocultar menú';
  const IconoPlegar = barra.oculta ? PanelLeftOpen : PanelLeftClose;
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    stageRef.current?.scrollTo?.({ top: 0 });
    // En pantallas angostas el documento se encarga del desplazamiento.
    if (stageRef.current && getComputedStyle(stageRef.current).overflowY === 'visible') {
      document.scrollingElement?.scrollTo?.({ top: 0 });
    }
  }, [pantalla, documentoAbierto, clienteAbierto]);

  const pantallasVisibles = PANTALLAS.filter((p) => sesion.rol === 'ADMINISTRADOR' || !SOLO_ADMINISTRADOR.includes(p.id));

  function abrirDocumento(id: string) {
    setPantalla('DOCUMENTOS');
    setDocumentoAbierto(id);
  }

  return (
    <div className={barra.oculta ? 'app-shell app-shell--barra-oculta' : 'app-shell'}>
      <nav id="menu-principal" className="app-shell__rail" aria-label="Menú principal">
        <button
          type="button"
          className="app-shell__plegar"
          aria-label={etiquetaPlegar}
          aria-expanded={!barra.oculta}
          aria-controls="menu-principal-opciones"
          title={barra.oculta ? etiquetaPlegar : undefined}
          onClick={barra.alternar}
        >
          <IconoPlegar size={18} aria-hidden="true" />
          <span hidden={barra.oculta}>{etiquetaPlegar}</span>
        </button>

        <div id="menu-principal-opciones" className="app-shell__opciones">
          {!barra.oculta ? <LogoGafer ancho={148} /> : null}
          <ul className="app-shell__nav">
            {pantallasVisibles.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={
                    pantalla === item.id ? 'app-shell__nav-btn app-shell__nav-btn--activo' : 'app-shell__nav-btn'
                  }
                  aria-current={pantalla === item.id ? 'page' : undefined}
                  aria-label={item.etiqueta}
                  title={barra.oculta ? item.etiqueta : undefined}
                  onClick={() => {
                    setPantalla(item.id);
                    setDocumentoAbierto(null);
                    setFiltroDocumentos(undefined);
                    setClienteAbierto(null);
                    setSeccionMantenimiento(undefined);
                    setNuevoInsumo(false);
                    setPreseleccionVisita(undefined);
                  }}
                >
                  <item.Icono size={18} aria-hidden="true" />
                  <span hidden={barra.oculta}>{item.etiqueta}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="app-shell__sesion">
            <div className="app-shell__sesion-usuario">
              <span className="app-shell__sesion-nombre">{sesion.usuario}</span>
              <span className="app-shell__sesion-rol">{NOMBRE_ROL[sesion.rol]}</span>
            </div>
            <BotonTema soloIcono={barra.oculta} />
            <button
              type="button"
              className="app-shell__salir"
              aria-label="Cerrar sesión"
              title={barra.oculta ? 'Cerrar sesión' : undefined}
              onClick={cerrarSesion}
            >
              <LogOut size={16} aria-hidden="true" />
              <span hidden={barra.oculta}>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </nav>

      <main className="app-shell__stage" ref={stageRef} key={`${pantalla}:${documentoAbierto ?? ''}`}>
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
              onVolver={() => setDocumentoAbierto(null)}
              onAbrirDocumento={setDocumentoAbierto}
            />
          ) : (
            <BandejaAprobacionPage onAbrirDocumento={setDocumentoAbierto} filtroInicial={filtroDocumentos} />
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
      </main>
    </div>
  );
}
