import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AlertaInventario, StockInsumo } from '@gafer/contracts';
import { AlertCircle, AlertTriangle, ChevronDown, Info, PackagePlus, X } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import type { Rol } from '../../auth/model/roles';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useAlertasInventario, useRegistrarEntrada, useStock } from '../api/use-inventario';
import { aEntradaStock, formatearCantidad, loteVencido, puedeGestionarInventario, validarEntrada, type DatosEntrada } from '../model/entradas';
import { CeldaUmbral } from '../components/CeldaUmbral';
import { TablaMovimientos } from '../components/TablaMovimientos';
import './inventario-page.css';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';

interface InventarioPageProps {
  rol: Rol;
  /** Abre Mantenimiento › Insumos con el alta de un insumo nuevo; solo la recibe quien puede crear insumos (Administrador). */
  onRegistrarInsumo?: () => void;
}

type AlertaSinConversion = Extract<AlertaInventario, { tipo: 'CONSUMO_SIN_CONVERSION' }>;
type AlertaInsuficiente = Extract<AlertaInventario, { tipo: 'STOCK_INSUFICIENTE' }>;

type CampoEntrada = keyof DatosEntrada;
const PESTANAS = ['stock', 'movimientos'] as const;
type Pestana = (typeof PESTANAS)[number];

/**
 * El producto solo se elige de la lista: un insumo nuevo exige registro DIGESA, ficha técnica, MSDS y resolución
 * (spec §7.4), así que se da de alta en Mantenimiento › Insumos, exclusivo del Administrador.
 */
function AyudaProductoNuevo({ onRegistrarInsumo }: { onRegistrarInsumo?: () => void }) {
  if (!onRegistrarInsumo) {
    return <p className="inv-ayuda">¿El producto no está en la lista? Pida al Administrador que lo registre en Mantenimiento › Insumos.</p>;
  }
  return (
    <p className="inv-ayuda">
      ¿El producto no está en la lista? Regístrelo en{' '}
      <button type="button" className="inv-ayuda__enlace" onClick={onRegistrarInsumo}>
        Mantenimiento › Insumos
      </button>
      .
    </p>
  );
}

const entradaVacia = (): DatosEntrada => ({ insumoId: '', lote: '', cantidad: '', fecha: fechaLocal(), fechaVencimiento: '', proveedor: '' });

function estadoStock(s: StockInsumo) {
  if (s.stockInsuficiente) return 'Stock insuficiente';
  if (s.umbralMinimo === null) return '—';
  return s.bajoUmbral ? 'Reponer' : 'Ok';
}

function columnasStock(gestiona: boolean): ColumnaTabla<StockInsumo>[] {
  return [
    { id: 'producto', etiqueta: 'Producto', render: (s) => s.nombreComercial, valorOrden: (s) => s.nombreComercial },
    {
      id: 'cantidad',
      etiqueta: 'Cantidad disponible',
      valorOrden: (s) => s.cantidadDisponible,
      alineacion: 'der',
      render: (s) => (
        <span className={s.stockInsuficiente ? 'inv-tabla__negativo' : undefined}>
          {formatearCantidad(s.cantidadDisponible)} {s.unidadMedida}
          {s.stockInsuficiente ? (
            <span className="inv-tabla__faltante">
              Faltan {formatearCantidad(-s.cantidadDisponible)} {s.unidadMedida} por registrar entradas
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'lotes',
      etiqueta: 'Lotes activos',
      valorOrden: (s) => s.lotes?.length ?? 0,
      render: (s) => {
        if (!s.lotes || s.lotes.length === 0) return '—';
        return (
          <ul className="inv-lotes" role="list">
            {s.lotes.map((l) => (
              <li key={l.lote}>
                <span className="inv-lotes__codigo">{l.lote}</span> · {formatearCantidad(l.cantidadDisponible)} {s.unidadMedida}
                {l.fechaVencimiento ? <span className="inv-lotes__vence">vence {l.fechaVencimiento}</span> : null}
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      id: 'umbral',
      etiqueta: 'Umbral mínimo',
      valorOrden: (s) => s.umbralMinimo,
      render: (s) => gestiona
        ? <CeldaUmbral key={`${s.insumoId}-${s.umbralMinimo ?? ''}`} stock={s} />
        : s.umbralMinimo === null ? 'Sin umbral' : `${formatearCantidad(s.umbralMinimo)} ${s.unidadMedida}`,
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      valorOrden: estadoStock,
      render: (s) => {
        const estado = estadoStock(s);
        const clase = estado === 'Ok' ? 'inv-estado--ok' : estado === '—' ? '' : 'inv-estado--reponer';
        return <span className={`inv-estado ${clase}`}>{estado}</span>;
      },
    },
    {
      id: 'movimiento',
      etiqueta: 'Último movimiento',
      valorOrden: (s) => s.ultimoMovimiento ? Date.parse(s.ultimoMovimiento) : null,
      render: (s) => s.ultimoMovimiento?.slice(0, 10) ?? '—',
    },
  ];
}

/**
 * Inventario (Fase 5): entradas y umbrales del Administrador; consulta y alertas para el Supervisor (decisión C5).
 * El consumo se descuenta solo al cerrar cada servicio (GAF-78).
 */
export function InventarioPage({ rol, onRegistrarInsumo }: InventarioPageProps) {
  const stock = useStock();
  const alertas = useAlertasInventario();
  const registrar = useRegistrarEntrada();
  const [pestana, setPestana] = useState<Pestana>('stock');
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [entradaAbierta, setEntradaAbierta] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const origenEntrada = useRef<HTMLButtonElement | null>(null);
  const barraPestanas = useRef<HTMLDivElement>(null);
  const [entrada, setEntrada] = useState<DatosEntrada>(entradaVacia);
  const [intentado, setIntentado] = useState(false);
  /** Campos que el usuario ya dejó: su error se muestra sin esperar a que intente registrar. */
  const [tocados, setTocados] = useState<Partial<Record<CampoEntrada, boolean>>>({});

  const insumos = useMemo(() => stock.data ?? [], [stock.data]);
  const opcionesInsumos = useMemo(() => insumos.map((s) => ({ valor: s.insumoId, etiqueta: s.nombreComercial })), [insumos]);
  const filas = useMemo(() => (soloStockBajo ? insumos.filter((s) => s.bajoUmbral || s.stockInsuficiente) : insumos), [insumos, soloStockBajo]);
  const stockBajo = (alertas.data?.items ?? []).filter((a) => a.tipo === 'STOCK_BAJO');
  const insuficientes = (alertas.data?.items ?? []).filter((a): a is AlertaInsuficiente => a.tipo === 'STOCK_INSUFICIENTE');
  const primerInsuficiente = insuficientes[0];
  const insuficienteRegistrable = insuficientes.find((a) => insumos.some((s) => s.insumoId === a.insumoId));
  const sinConversion = (alertas.data?.items ?? []).filter((a): a is AlertaSinConversion => a.tipo === 'CONSUMO_SIN_CONVERSION');
  const camposServidor = registrar.error instanceof ErrorApi ? registrar.error.campos : {};
  const errores = {
    ...camposServidor,
    ...Object.fromEntries(Object.entries(validarEntrada(entrada)).filter(([campo]) => intentado || tocados[campo as CampoEntrada])),
  };
  const [confirmandoVencido, setConfirmandoVencido] = useState(false);
  const vencido = loteVencido(entrada.fechaVencimiento, fechaLocal());
  const elegido = insumos.find((s) => s.insumoId === entrada.insumoId);
  const gestiona = puedeGestionarInventario(rol);
  const puedeRegistrar = gestiona && insumos.length > 0;
  const registrarInsumo = gestiona ? onRegistrarInsumo : undefined;
  const tocar = (campo: CampoEntrada) => setTocados((prev) => (prev[campo] ? prev : { ...prev, [campo]: true }));

  function cambiarPestana(destino: Pestana) {
    if (destino === pestana) return;
    setPestana(destino);
    document.querySelector('.app-shell__stage')?.scrollTo?.({ top: 0 });
  }

  function navegarPestanas(e: KeyboardEvent<HTMLDivElement>) {
    let destino: Pestana;
    switch (e.key) {
      case 'Home': destino = 'stock'; break;
      case 'End': destino = 'movimientos'; break;
      case 'ArrowLeft':
      case 'ArrowRight': destino = pestana === 'stock' ? 'movimientos' : 'stock'; break;
      default: return;
    }
    e.preventDefault();
    barraPestanas.current?.querySelector<HTMLButtonElement>(`#inv-tab-${destino}`)?.focus();
    cambiarPestana(destino);
  }

  function reiniciarEntrada(insumoId = '') {
    setEntrada({ ...entradaVacia(), insumoId });
    setIntentado(false);
    setTocados({});
  }

  function abrirEntrada(origen: HTMLButtonElement, insumoId?: string) {
    const modal = dialogo.current;
    if (!modal || modal.open || registrar.isPending) return;
    origenEntrada.current = origen;
    reiniciarEntrada(insumoId);
    registrar.reset();
    setEntradaAbierta(true);
    modal.showModal();
    modal.querySelector('button')?.focus();
  }

  function cerrarEntrada() {
    const modal = dialogo.current;
    if (!modal?.open) return;
    modal.close();
    setEntradaAbierta(false);
    const origen = origenEntrada.current;
    if (origen?.isConnected && !origen.disabled) origen.focus();
    else barraPestanas.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    origenEntrada.current = null;
  }

  function set<K extends keyof DatosEntrada>(campo: K, valor: DatosEntrada[K]) {
    setEntrada((prev) => ({ ...prev, [campo]: valor }));
    if (registrar.isError) registrar.reset();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (registrar.isPending) return;
    setIntentado(true);
    if (Object.keys(validarEntrada(entrada)).length > 0 || !elegido) return;
    if (vencido) setConfirmandoVencido(true);
    else registrarEntrada();
  }

  function registrarEntrada() {
    if (registrar.isPending || !elegido) return;
    const cuerpo = aEntradaStock(entrada);
    registrar.mutate(cuerpo, {
      onSuccess: () => {
        const mensaje = `Entrada registrada: ${formatearCantidad(cuerpo.cantidad)} ${elegido.unidadMedida} de ${elegido.nombreComercial}, lote ${cuerpo.lote}.`;
        toast.exito(mensaje);
        reiniciarEntrada();
        cerrarEntrada();
      },
    });
  }

  return (
    <div className="inv-page">
      <TicketHeader
        code={insuficientes.length > 0 ? `${insuficientes.length} sin stock suficiente` : `${stockBajo.length} bajo umbral`}
        title="Inventario"
        meta={
          gestiona
            ? 'Entradas de stock y umbrales del Administrador · descuento automático por servicio cerrado en la app'
            : 'Consulta y alertas · las entradas de stock las registra el Administrador'
        }
        action={puedeRegistrar ? (
          <Button type="button" aria-haspopup="dialog" disabled={registrar.isPending} onClick={(e) => abrirEntrada(e.currentTarget)}>
            + Registrar entrada
          </Button>
        ) : null}
        subnav={(
          <div className="inv-pestanas" ref={barraPestanas} role="tablist" aria-label="Inventario" onKeyDown={navegarPestanas}>
            {PESTANAS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="inv-pestana"
                id={`inv-tab-${id}`}
                aria-controls={`inv-panel-${id}`}
                aria-selected={pestana === id}
                tabIndex={pestana === id ? 0 : -1}
                onClick={() => cambiarPestana(id)}
              >
                {id === 'stock' ? `Stock actual (${insumos.length})` : 'Movimientos recientes'}
              </button>
            ))}
          </div>
        )}
      />

      <div className="inv-page__body" role="tabpanel" id="inv-panel-stock" aria-labelledby="inv-tab-stock" hidden={pestana !== 'stock'} tabIndex={0}>
        {primerInsuficiente || stockBajo.length > 0 || sinConversion.length > 0 ? (
          <div className="inv-alertas">
            {primerInsuficiente ? (
              <div className="inv-alerta inv-alerta--insuficiente">
                <div className="inv-alerta__fila">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>
                    {insuficientes.length === 1
                      ? `Stock insuficiente en 1 insumo: ${primerInsuficiente.nombreComercial} (faltan ${formatearCantidad(primerInsuficiente.faltante)} ${primerInsuficiente.unidadMedida})`
                      : `Stock insuficiente en ${insuficientes.length} insumos`}
                  </span>
                  {puedeRegistrar && insuficienteRegistrable ? (
                    <button
                      type="button"
                      className="inv-alerta__accion"
                      aria-haspopup="dialog"
                      disabled={registrar.isPending}
                      onClick={(e) => abrirEntrada(e.currentTarget, insuficienteRegistrable.insumoId)}
                    >
                      Registrar entrada
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {stockBajo.length > 0 ? (
              <div className="inv-alerta inv-alerta--bajo">
                <div className="inv-alerta__fila">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>{stockBajo.length === 1 ? '1 insumo está' : `${stockBajo.length} insumos están`} en o por debajo del umbral mínimo</span>
                  <button type="button" className="inv-alerta__accion" onClick={() => setSoloStockBajo(!soloStockBajo)}>
                    {soloStockBajo ? 'Mostrar todos' : 'Ver solo stock bajo'}
                  </button>
                </div>
              </div>
            ) : null}
            {sinConversion.length > 0 ? (
              <details className="inv-alerta inv-alerta--consumos">
                <summary className="inv-alerta__fila inv-alerta__resumen">
                  <Info size={16} aria-hidden="true" />
                  <span>Consumos sin descontar ({sinConversion.length})</span>
                  <ChevronDown size={16} aria-hidden="true" className="inv-alerta__chevron" />
                </summary>
                <ul>
                  {sinConversion.map((a) => (
                    <li key={`${a.inspeccionId}-${a.insumoId}-${a.lote ?? ''}`}>
                      {a.nombreComercial}: {formatearCantidad(a.cantidadRegistrada)} {a.unidadRegistrada ?? ''}
                      {a.lote ? ` (lote ${a.lote})` : ''} — {a.motivo}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}

        <label className="inv-filtro">
          <input type="checkbox" checked={soloStockBajo} onChange={(e) => setSoloStockBajo(e.target.checked)} />
          Solo stock bajo
        </label>

        {stock.isPending ? (
          <EstadoCargando mensaje="Cargando inventario…" />
        ) : stock.isError ? (
          <EstadoError mensaje={mensajeDeError(stock.error)} onReintentar={() => void stock.refetch()} />
        ) : insumos.length === 0 ? (
          soloStockBajo ? (
            <p className="inv-empty">Ningún insumo por debajo de su umbral mínimo ni con stock insuficiente.</p>
          ) : (
            <div className="inv-empty">
              <p>No hay insumos activos en el catálogo.</p>
              <AyudaProductoNuevo onRegistrarInsumo={registrarInsumo} />
            </div>
          )
        ) : (
          <DataTable
            ariaLabel="Stock de insumos"
            filas={filas}
            clave={(s) => s.insumoId}
            columnas={columnasStock(gestiona)}
            busqueda={{
              placeholder: 'Buscar en el stock…',
              textoBusqueda: (s) => [s.nombreComercial, s.unidadMedida, estadoStock(s), s.ultimoMovimiento?.slice(0, 10)].join(' '),
            }}
            mensajeVacio={filas.length === 0
              ? 'Ningún insumo por debajo de su umbral mínimo ni con stock insuficiente.'
              : 'Ningún insumo coincide con la búsqueda.'}
          />
        )}
      </div>
      <div className="inv-page__body" role="tabpanel" id="inv-panel-movimientos" aria-labelledby="inv-tab-movimientos" hidden={pestana !== 'movimientos'} tabIndex={0}>
        <TablaMovimientos insumos={insumos} />
      </div>

      {puedeRegistrar ? (
        <dialog
          ref={dialogo}
          className="inv-dialogo"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-dialogo-titulo"
          onCancel={(e) => {
            e.preventDefault();
            cerrarEntrada();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) cerrarEntrada();
          }}
        >
          <div className="inv-dialogo__panel">
            <div className="inv-dialogo__cabecera">
              <h2 id="inv-dialogo-titulo">Registrar entrada de stock</h2>
              <button type="button" className="inv-dialogo__cerrar" aria-label="Cerrar" onClick={cerrarEntrada}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            {entradaAbierta ? (
              <form className="inv-entrada" onSubmit={enviar} noValidate>
                {registrar.isError ? <p className="inv-error" role="alert">{mensajeDeError(registrar.error)}</p> : null}
                <div className="inv-entrada__campos">
                  <Campo id="inv-producto" label="Producto" error={errores.insumoId} ancho="completo" obligatorio>
                    <div onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) tocar('insumoId');
                    }}>
                      <Combobox
                        id="inv-producto"
                        ariaLabel="Producto"
                        ariaInvalid={Boolean(errores.insumoId)}
                        opciones={opcionesInsumos}
                        valor={entrada.insumoId}
                        onChange={(valor) => set('insumoId', valor)}
                        placeholder="Busque y seleccione el producto…"
                        mensajeVacio="Ningún producto coincide con la búsqueda."
                      />
                    </div>
                    <AyudaProductoNuevo onRegistrarInsumo={registrarInsumo && (() => {
                      cerrarEntrada();
                      registrarInsumo();
                    })} />
                  </Campo>
                  <Campo id="inv-lote" label="Lote" error={errores.lote} obligatorio>
                    <input
                      {...ariaError('inv-lote', errores.lote)}
                      type="text"
                      required
                      className="ff-campo__mono"
                      value={entrada.lote}
                      onChange={(e) => set('lote', e.target.value.toUpperCase())}
                      onBlur={() => tocar('lote')}
                      placeholder="L-0001"
                    />
                  </Campo>
                  <Campo id="inv-cantidad" label="Cantidad" error={errores.cantidad} obligatorio>
                    <div className="ff-sufijo">
                      <input
                        {...ariaError('inv-cantidad', errores.cantidad)}
                        type="number"
                        required
                        min={0}
                        inputMode="decimal"
                        value={entrada.cantidad}
                        onChange={(e) => set('cantidad', e.target.value)}
                        onBlur={() => tocar('cantidad')}
                        placeholder="0"
                      />
                      <span>{elegido?.unidadMedida ?? '—'}</span>
                    </div>
                  </Campo>
                  <Campo id="inv-fecha" label="Fecha de ingreso" error={errores.fecha} obligatorio>
                    <CampoFecha
                      {...ariaError('inv-fecha', errores.fecha)}
                      required
                      valor={entrada.fecha}
                      atajos={['hoy']}
                      onCambiar={(fecha) => set('fecha', fecha)}
                      onBlur={() => tocar('fecha')}
                    />
                  </Campo>
                  <Campo id="inv-vencimiento" label="Vencimiento del lote" error={errores.fechaVencimiento} obligatorio>
                    <CampoFecha
                      {...ariaError('inv-vencimiento', errores.fechaVencimiento)}
                      required
                      valor={entrada.fechaVencimiento}
                      atajos={['mas30', 'mas1Anio']}
                      onCambiar={(fecha) => set('fechaVencimiento', fecha)}
                      onBlur={() => tocar('fechaVencimiento')}
                    />
                  </Campo>
                  <Campo id="inv-proveedor" label="Proveedor" error={errores.proveedor} obligatorio>
                    <input
                      {...ariaError('inv-proveedor', errores.proveedor)}
                      type="text"
                      required
                      value={entrada.proveedor}
                      onChange={(e) => set('proveedor', e.target.value)}
                      onBlur={() => tocar('proveedor')}
                      placeholder="Nombre del proveedor"
                    />
                  </Campo>
                </div>
                {vencido ? (
                  <div className="inv-vencido" role="alert">
                    <AlertTriangle size={22} aria-hidden="true" />
                    <div>
                      <strong>Lote vencido</strong>
                      <span>Este lote venció el {fechaCorta(entrada.fechaVencimiento, '')}. Un producto vencido no debe usarse en un servicio. Revise la fecha antes de registrarlo.</span>
                    </div>
                  </div>
                ) : null}
                <div className="inv-entrada__acciones">
                  <Button type="submit" variant="primary" disabled={registrar.isPending}>
                    <PackagePlus size={16} aria-hidden="true" />
                    Registrar entrada
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        </dialog>
      ) : null}
      <ConfirmDialog
        abierto={confirmandoVencido}
        titulo={`El lote ${entrada.lote.trim()} ya está vencido`}
        mensaje={`Venció el ${fechaCorta(entrada.fechaVencimiento, '')}. Si lo registra, sumará ${entrada.cantidad} ${elegido?.unidadMedida ?? ''} al stock disponible de ${elegido?.nombreComercial ?? ''}. ¿Desea registrarlo de todos modos?`}
        etiquetaConfirmar="Registrar de todos modos"
        etiquetaCancelar="Revisar la fecha"
        variante="peligro"
        onCancelar={() => setConfirmandoVencido(false)}
        onConfirmar={() => {
          setConfirmandoVencido(false);
          registrarEntrada();
        }}
      />
    </div>
  );
}
