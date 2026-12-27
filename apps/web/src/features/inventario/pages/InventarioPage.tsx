import { useMemo, useState, type FormEvent } from 'react';
import type { AlertaInventario, StockInsumo } from '@gafer/contracts';
import { PackagePlus } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaLocal } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import type { Rol } from '../../auth/model/roles';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useAlertasInventario, useRegistrarEntrada, useStock } from '../api/use-inventario';
import { aEntradaStock, formatearCantidad, puedeGestionarInventario, validarEntrada, type DatosEntrada } from '../model/entradas';
import { CeldaUmbral } from '../components/CeldaUmbral';
import { TablaMovimientos } from '../components/TablaMovimientos';
import './inventario-page.css';

interface InventarioPageProps {
  rol: Rol;
  /** Abre Mantenimiento › Insumos con el alta de un insumo nuevo; solo la recibe quien puede crear insumos (Administrador). */
  onRegistrarInsumo?: () => void;
}

type AlertaSinConversion = Extract<AlertaInventario, { tipo: 'CONSUMO_SIN_CONVERSION' }>;
type AlertaInsuficiente = Extract<AlertaInventario, { tipo: 'STOCK_INSUFICIENTE' }>;

type CampoEntrada = keyof DatosEntrada;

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

const entradaVacia = (): DatosEntrada => ({ insumoId: '', lote: '', cantidad: '', fecha: fechaLocal(), proveedor: '' });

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
  const [soloStockBajo, setSoloStockBajo] = useState(false);
  const [entrada, setEntrada] = useState<DatosEntrada>(entradaVacia);
  const [intentado, setIntentado] = useState(false);
  /** Campos que el usuario ya dejó: su error se muestra sin esperar a que intente registrar. */
  const [tocados, setTocados] = useState<Partial<Record<CampoEntrada, boolean>>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);

  const insumos = useMemo(() => stock.data ?? [], [stock.data]);
  const opcionesInsumos = useMemo(() => insumos.map((s) => ({ valor: s.insumoId, etiqueta: s.nombreComercial })), [insumos]);
  const filas = useMemo(() => (soloStockBajo ? insumos.filter((s) => s.bajoUmbral || s.stockInsuficiente) : insumos), [insumos, soloStockBajo]);
  const stockBajo = (alertas.data?.items ?? []).filter((a) => a.tipo === 'STOCK_BAJO');
  const insuficientes = (alertas.data?.items ?? []).filter((a): a is AlertaInsuficiente => a.tipo === 'STOCK_INSUFICIENTE');
  const sinConversion = (alertas.data?.items ?? []).filter((a): a is AlertaSinConversion => a.tipo === 'CONSUMO_SIN_CONVERSION');
  const camposServidor = registrar.error instanceof ErrorApi ? registrar.error.campos : {};
  const errores = {
    ...camposServidor,
    ...Object.fromEntries(Object.entries(validarEntrada(entrada)).filter(([campo]) => intentado || tocados[campo as CampoEntrada])),
  };
  const elegido = insumos.find((s) => s.insumoId === entrada.insumoId);
  const gestiona = puedeGestionarInventario(rol);
  const registrarInsumo = gestiona ? onRegistrarInsumo : undefined;
  const tocar = (campo: CampoEntrada) => setTocados((prev) => (prev[campo] ? prev : { ...prev, [campo]: true }));

  function set<K extends keyof DatosEntrada>(campo: K, valor: DatosEntrada[K]) {
    setEntrada((prev) => ({ ...prev, [campo]: valor }));
    setAviso(null);
    setErrorEnvio(null);
    if (registrar.isError) registrar.reset();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(validarEntrada(entrada)).length > 0 || !elegido) return;
    setAviso(null);
    setErrorEnvio(null);
    const cuerpo = aEntradaStock(entrada);
    registrar.mutate(cuerpo, {
      onSuccess: () => {
        const mensaje = `Entrada registrada: ${formatearCantidad(cuerpo.cantidad)} ${elegido.unidadMedida} de ${elegido.nombreComercial}, lote ${cuerpo.lote}.`;
        setAviso(mensaje);
        toast.exito(mensaje);
        setEntrada(entradaVacia());
        setIntentado(false);
        setTocados({});
      },
      onError: (err) => {
        const mensaje = mensajeDeError(err);
        setErrorEnvio(mensaje);
        toast.error(mensaje);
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
      />

      <div className="inv-page__body">
        {insuficientes.length > 0 ? (
          <p className="inv-error" role="status">
            Stock insuficiente en {insuficientes.length === 1 ? '1 insumo' : `${insuficientes.length} insumos`}:{' '}
            {insuficientes.map((a) => `${a.nombreComercial} (faltan ${formatearCantidad(a.faltante)} ${a.unidadMedida})`).join(', ')}. Los
            servicios cerrados consumieron más de lo registrado: registre las entradas pendientes.
          </p>
        ) : null}

        {stockBajo.length > 0 ? (
          <p className="inv-alerta" role="status">
            {stockBajo.length === 1 ? '1 insumo está' : `${stockBajo.length} insumos están`} en o por debajo del umbral mínimo:{' '}
            {stockBajo.map((a) => a.nombreComercial).join(', ')}.
          </p>
        ) : null}

        {sinConversion.length > 0 ? (
          <div className="inv-alerta" role="status">
            <p className="inv-alerta__titulo">Consumos sin descontar por la unidad registrada (pendientes de ajuste):</p>
            <ul>
              {sinConversion.map((a) => (
                <li key={`${a.inspeccionId}-${a.insumoId}-${a.lote ?? ''}`}>
                  {a.nombreComercial}: {formatearCantidad(a.cantidadRegistrada)} {a.unidadRegistrada ?? ''}
                  {a.lote ? ` (lote ${a.lote})` : ''} — {a.motivo}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {gestiona && insumos.length > 0 ? (
          <form className="inv-entrada" onSubmit={enviar} noValidate>
            {aviso ? (
              <p className="inv-aviso" role="status">
                {aviso}
              </p>
            ) : null}
            {errorEnvio ? (
              <p className="inv-error" role="alert">
                {errorEnvio}
              </p>
            ) : null}
            <Bloque titulo="Registrar entrada de stock">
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
                <AyudaProductoNuevo onRegistrarInsumo={registrarInsumo} />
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
                <input
                  {...ariaError('inv-fecha', errores.fecha)}
                  type="date"
                  required
                  value={entrada.fecha}
                  onChange={(e) => set('fecha', e.target.value)}
                  onBlur={() => tocar('fecha')}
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
            </Bloque>
            <div className="inv-entrada__acciones">
              <Button type="submit" variant="primary" disabled={registrar.isPending}>
                <PackagePlus size={16} aria-hidden="true" />
                Registrar entrada
              </Button>
            </div>
          </form>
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
        <TablaMovimientos insumos={insumos} />
      </div>
    </div>
  );
}
