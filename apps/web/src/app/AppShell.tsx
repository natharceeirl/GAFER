import { useEffect, useRef, useState } from 'react';
import type { EstadoDocumento, UsuarioSesion } from '@gafer/contracts';
import {
  Building2, Calendar, FileText, LayoutDashboard, LogOut, MapPin, Package, PanelLeftClose, PanelLeftOpen, ShieldCheck,
  UserCog, Wrench, type LucideIcon,
} from 'lucide-react';
import { useSesion } from '../shared/api/sesion';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { LogoGafer } from '../shared/ui/atoms/LogoGafer';
import { BotonTema } from '../shared/ui/atoms/BotonTema';
import { ConfirmDialog } from '../shared/ui/molecules/ConfirmDialog';
import { ToastContainer } from '../shared/ui/molecules/ToastContainer';
import { hayCambiosSinGuardar } from '../shared/lib/cambios-sin-guardar';
import { useCoincideMedia } from '../shared/lib/use-coincide-media';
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
import { MenuAngosto } from './MenuAngosto';
import { MiCuentaModal } from './MiCuentaModal';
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
const GRUPOS_MENU: Array<{
  titulo: string;
  soloAdministrador?: boolean;
  opciones: Array<{ id: Pantalla; etiqueta: string; Icono: LucideIcon }>;
}> = [
  {
    titulo: 'Operación',
    opciones: [
      { id: 'DASHBOARD', etiqueta: 'Panel de control', Icono: LayoutDashboard },
      { id: 'PROGRAMACION', etiqueta: 'Programación', Icono: Calendar },
      { id: 'CLIENTES', etiqueta: 'Clientes', Icono: Building2 },
      { id: 'DOCUMENTOS', etiqueta: 'Documentos', Icono: FileText },
      { id: 'MAPA_MURINO', etiqueta: 'Mapa Murino', Icono: MapPin },
    ],
  },
  {
    titulo: 'Gestión',
    opciones: [
      { id: 'INVENTARIO', etiqueta: 'Inventario', Icono: Package },
      { id: 'MANTENIMIENTO', etiqueta: 'Mantenimiento', Icono: Wrench },
    ],
  },
  {
    titulo: 'Control',
    soloAdministrador: true,
    opciones: [{ id: 'AUDITORIA', etiqueta: 'Auditoría', Icono: ShieldCheck }],
  },
];

const NOMBRE_PANTALLA = Object.fromEntries(GRUPOS_MENU.flatMap((g) => g.opciones.map((o) => [o.id, o.etiqueta]))) as Record<Pantalla, string>;

/** El mismo ancho con que `app-shell.css` pasa al desplazamiento de la página. */
const PANTALLA_ANGOSTA = '(max-width: 720px)';

export function AppShell() {
  const usuarioSesion = useSesion((s) => s.usuario);

  return (
    <>
      {usuarioSesion ? (
        // La clave reinicia el armazón al cambiar de usuario, con su propia preferencia de barra.
        <ShellConSesion key={usuarioSesion.usuario} usuarioSesion={usuarioSesion} />
      ) : <LoginPage />}
      <ToastContainer />
    </>
  );
}

function ShellConSesion({ usuarioSesion }: { usuarioSesion: UsuarioSesion }) {
  const { usuario } = usuarioSesion;
  const rol = usuarioSesion.cargo as Rol;
  const nombre = [usuarioSesion.nombres.trim(), usuarioSesion.apellidos.trim()].filter(Boolean).join(' ');
  const iniciales = (nombre
    ? nombre.split(/\s+/).slice(0, 2).map((parte) => parte[0]).join('')
    : usuario.slice(0, 2)).toLocaleUpperCase('es');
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
  const [seccionMantenimiento, setSeccionMantenimiento] = useState<'equipos' | 'insumos' | 'personal' | undefined>(undefined);
  const [nuevoInsumo, setNuevoInsumo] = useState(false);
  // Mantenimiento lee su sección inicial al montarse, incluso si el atajo se usa desde la misma pantalla.
  const [aperturaPersonal, setAperturaPersonal] = useState(0);
  /** Cada elección del menú vuelve a la lista de la pantalla, aunque ya se esté en ella. */
  const [visita, setVisita] = useState(0);
  /** Salida pedida con cambios sin guardar: espera la confirmación. */
  const [salida, setSalida] = useState<{ continuar: () => void } | null>(null);
  const [disparadorCuenta, setDisparadorCuenta] = useState<HTMLButtonElement | null>(null);
  /** El resumen del alta rápida abre Programación con el cliente, la sede y el servicio recién creados. */
  const [preseleccionVisita, setPreseleccionVisita] = useState<PreseleccionVisita | undefined>(undefined);
  const barra = useBarraLateral(usuario);
  const angosto = useCoincideMedia(PANTALLA_ANGOSTA);
  const etiquetaPlegar = barra.oculta ? 'Mostrar menú' : 'Ocultar menú';
  const IconoPlegar = barra.oculta ? PanelLeftOpen : PanelLeftClose;
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    stageRef.current?.scrollTo?.({ top: 0 });
    // En pantallas angostas el documento se encarga del desplazamiento.
    if (stageRef.current && getComputedStyle(stageRef.current).overflowY === 'visible') {
      document.scrollingElement?.scrollTo?.({ top: 0 });
    }
  }, [pantalla, documentoAbierto, clienteAbierto, aperturaPersonal, visita]);

  useEffect(() => {
    if (aperturaPersonal > 0) stageRef.current?.focus({ preventScroll: true });
  }, [aperturaPersonal]);

  const gruposVisibles = GRUPOS_MENU.filter((grupo) => !grupo.soloAdministrador || rol === 'ADMINISTRADOR');

  /** Lo que lleva a otra parte pasa por aquí: con un formulario a medias, primero pregunta. */
  function salirDeLaPantalla(continuar: () => void) {
    if (hayCambiosSinGuardar()) setSalida({ continuar });
    else continuar();
  }

  function navegar(destino: Pantalla) {
    setVisita((visitas) => visitas + 1);
    setPantalla(destino);
    setDocumentoAbierto(null);
    setEditarContenido(false);
    setFiltroDocumentos(undefined);
    setClienteAbierto(null);
    setSeccionMantenimiento(undefined);
    setNuevoInsumo(false);
    setPreseleccionVisita(undefined);
  }

  function abrirPersonal() {
    setDisparadorCuenta(null);
    salirDeLaPantalla(() => {
      navegar('MANTENIMIENTO');
      setSeccionMantenimiento('personal');
      setAperturaPersonal((aperturas) => aperturas + 1);
    });
  }

  function abrirDocumento(id: string, editar = false) {
    setPantalla('DOCUMENTOS');
    setDocumentoAbierto(id);
    setEditarContenido(editar);
  }

  /** Navegación, cuenta, tema y cierre de sesión: la misma lista en la barra lateral y en el panel de pantallas angostas. */
  const opcionesDelMenu = (plegado: boolean, alElegir?: () => void, origenCuenta?: HTMLButtonElement | null) => (
      <div id="menu-principal-opciones" className="app-shell__opciones">
        <div className="app-shell__grupos">
          {gruposVisibles.map(({ titulo, opciones }) => (
            <div className="app-shell__grupo" key={titulo}>
              <p className="app-shell__grupo-titulo" hidden={plegado}>{titulo}</p>
              <ul className="app-shell__nav" role="list" aria-label={titulo}>
                {opciones.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={
                        pantalla === item.id ? 'app-shell__nav-btn app-shell__nav-btn--activo' : 'app-shell__nav-btn'
                      }
                      aria-current={pantalla === item.id ? 'page' : undefined}
                      aria-label={item.etiqueta}
                      title={plegado ? item.etiqueta : undefined}
                      onClick={() => {
                        alElegir?.();
                        salirDeLaPantalla(() => navegar(item.id));
                      }}
                    >
                      <item.Icono size={18} aria-hidden="true" />
                      <span hidden={plegado}>{item.etiqueta}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="app-shell__sesion">
          <button
            type="button"
            className="app-shell__cuenta-btn"
            aria-label="Mi cuenta"
            aria-haspopup="dialog"
            title="Mi cuenta"
            onClick={(evento) => {
              alElegir?.();
              setDisparadorCuenta(origenCuenta ?? evento.currentTarget);
            }}
          >
            <span className="app-shell__avatar" aria-hidden="true">{iniciales}</span>
            {!plegado ? (
              <>
                <span className="app-shell__sesion-usuario">
                  <span className="app-shell__sesion-nombre">{usuario}</span>
                  <span className="app-shell__sesion-rol">{NOMBRE_ROL[rol]}</span>
                </span>
                <UserCog size={16} aria-hidden="true" />
              </>
            ) : null}
          </button>
          <BotonTema soloIcono={plegado} />
          <button
            type="button"
            className="app-shell__salir"
            aria-label="Cerrar sesión"
            title={plegado ? 'Cerrar sesión' : undefined}
            onClick={cerrarSesion}
          >
            <LogOut size={16} aria-hidden="true" />
            <span hidden={plegado}>Cerrar sesión</span>
          </button>
        </div>
      </div>
  );

  return (
    <div className={barra.oculta && !angosto ? 'app-shell app-shell--barra-oculta' : 'app-shell'}>
      {angosto ? (
        <MenuAngosto seccion={NOMBRE_PANTALLA[pantalla]}>
          {(cerrar, botonMenu) => (
            <nav aria-label="Menú principal" className="app-panel__nav">{opcionesDelMenu(false, cerrar, botonMenu)}</nav>
          )}
        </MenuAngosto>
      ) : (
        <nav id="menu-principal" className="app-shell__rail" aria-label="Menú principal">
          <div className="app-shell__cabecera">
            {!barra.oculta ? <LogoGafer ancho={124} /> : null}
            <button
              type="button"
              className="app-shell__plegar"
              aria-label={etiquetaPlegar}
              aria-expanded={!barra.oculta}
              aria-controls="menu-principal-opciones"
              title={etiquetaPlegar}
              onClick={barra.alternar}
            >
              <IconoPlegar size={18} aria-hidden="true" />
            </button>
          </div>

          {opcionesDelMenu(barra.oculta)}
        </nav>
      )}

      <main className="app-shell__stage" ref={stageRef} tabIndex={-1} key={`${pantalla}:${documentoAbierto ?? ''}`}>
        {pantalla === 'DASHBOARD' ? (
          <DashboardPage
            rol={rol}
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
              rol === 'ADMINISTRADOR'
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
            key={visita}
            rol={rol}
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
              rol={rol}
              onVolver={() => {
                setDocumentoAbierto(null);
                setEditarContenido(false);
              }}
              onAbrirDocumento={(id) => abrirDocumento(id)}
              editarContenidoAlAbrir={editarContenido}
              onCorregirInforme={(id) => abrirDocumento(id, true)}
            />
          ) : (
            <BandejaAprobacionPage onAbrirDocumento={(id) => abrirDocumento(id)} filtroInicial={filtroDocumentos} />
          )
        ) : null}
        {pantalla === 'MAPA_MURINO' ? <MapaMurinoPage seleccion={mapaSeleccion} onSeleccionar={setMapaSeleccion} rol={rol} onAbrirDocumento={(id) => abrirDocumento(id)} /> : null}
        {pantalla === 'MANTENIMIENTO' ? (
          <MantenimientoPage key={aperturaPersonal} visita={visita} rol={rol} seccionInicial={seccionMantenimiento} nuevoInsumo={nuevoInsumo} />
        ) : null}
        {pantalla === 'INVENTARIO' ? (
          <InventarioPage
            rol={rol}
            onRegistrarInsumo={
              rol === 'ADMINISTRADOR'
                ? () => {
                    setSeccionMantenimiento('insumos');
                    setNuevoInsumo(true);
                    setPantalla('MANTENIMIENTO');
                  }
                : undefined
            }
          />
        ) : null}
        {pantalla === 'AUDITORIA' && rol === 'ADMINISTRADOR' ? <AuditoriaPage /> : null}
      </main>
      <ConfirmDialog
        abierto={salida !== null}
        titulo="Hay cambios sin guardar"
        mensaje="Si sale de esta pantalla se perderá lo que escribió."
        etiquetaConfirmar="Descartar cambios"
        etiquetaCancelar="Seguir editando"
        variante="peligro"
        onCancelar={() => setSalida(null)}
        onConfirmar={() => {
          setSalida(null);
          salida?.continuar();
        }}
      />
      {disparadorCuenta ? (
        <MiCuentaModal
          usuario={usuarioSesion}
          rol={rol}
          nombre={nombre}
          disparador={disparadorCuenta}
          onCerrar={() => setDisparadorCuenta(null)}
          onAbrirPersonal={abrirPersonal}
        />
      ) : null}
    </div>
  );
}
