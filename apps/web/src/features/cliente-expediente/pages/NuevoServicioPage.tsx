import { useEffect, useState } from 'react';
import { LARGO_MAXIMO_OBSERVACIONES, MONTO_MAXIMO, type Equipo, type FrecuenciaServicio, type Insumo, type TipoServicio } from '@gafer/contracts';
import { AltaFormLayout } from '../components/AltaForm';
import { EstadoCargando, EstadoError } from '../components/EstadoConsulta';
import { fechaLocal } from '../../../shared/lib/fecha';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { Bloque, Campo, Opciones, ariaError } from '../../../shared/ui/molecules/FormFields';
import { FRECUENCIAS, TIPOS_SERVICIO, etiquetaTipoServicio } from '../model/catalogos-servicio';
import { validarServicio, type DatosServicio, type Errores } from '../model/validaciones';
import type { ClienteFila } from '../model/cliente-fila';
import type { ProyectoExpediente } from '../model/proyecto-mapper';
import { etiquetaEstadoOperativo, etiquetaTipoEquipo } from '../../mantenimiento/model/catalogos-etiquetas';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

type GuardarServicio = (datos: DatosServicio) => void;

type Props = {
  cliente: ClienteFila;
  proyecto: ProyectoExpediente;
  insumos: Insumo[];
  equipos: Equipo[];
  /** Con `inicial` el formulario edita un servicio ya contratado: el tipo queda fijo. */
  inicial?: DatosServicio;
  /** Los catálogos de insumos y equipos se están leyendo del API. */
  cargandoCatalogos?: boolean;
  /** Motivo por el que no se pudieron leer los catálogos (por ejemplo, falta de permiso). */
  errorCatalogos?: string | null;
  onReintentarCatalogos?: () => void;
  /** Operación en curso: se deshabilitan los botones. */
  enviando?: boolean;
  /** Errores por campo devueltos por el servidor (400). */
  erroresServidor?: Errores<keyof DatosServicio>;
  /** Error del servidor que no corresponde a un campo. */
  errorGeneral?: string | null;
  avisoContextual?: string | null;
  onGuardarVarios?: (servicios: DatosServicio[]) => void;
  onCancelar?: () => void;
} & (
  | { onGuardar: GuardarServicio; onRegistrar?: GuardarServicio }
  | { onGuardar?: undefined; onRegistrar: GuardarServicio }
);

const SIN_ERRORES: Errores<keyof DatosServicio> = {};
const DIA_MS = 24 * 60 * 60 * 1000;

/** B2: de dónde sale la dosis referencial y para qué la usa el técnico. */
const AYUDA_DOSIS = 'Se toma del catálogo del insumo; ajústela si este servicio usa otra. El técnico la ve como referencia.';

const INICIAL: DatosServicio = {
  tipo: '',
  frecuencia: '',
  areaTotal: '',
  areaTratar: '',
  insumos: [],
  dosis: {},
  equipos: [],
  requiereCertificado: null,
  vigenciaDias: '',
  monto: '',
  moneda: 'PEN',
};

function detalleInsumo(insumo: Insumo) {
  return `${insumo.principioActivo} · ${insumo.concentracion} · DIGESA ${insumo.registroDigesa}${insumo.estado === 'INACTIVO' ? ' · inactivo' : ''}`;
}

function detalleEquipo(equipo: Equipo) {
  return `${equipo.codigoInterno} · ${etiquetaTipoEquipo(equipo.tipo)} · ${etiquetaEstadoOperativo(equipo.estadoOperativo)}`;
}

/**
 * Alta y edición de servicio por proyecto — spec §7.3. Define qué se hace, con qué
 * frecuencia y con qué insumos y equipos; eso es lo que después se precarga
 * en el formulario de campo del técnico (§8.2).
 */
export function NuevoServicioPage({
  cliente,
  proyecto,
  insumos,
  equipos,
  inicial,
  cargandoCatalogos = false,
  errorCatalogos = null,
  onReintentarCatalogos = () => {},
  enviando = false,
  erroresServidor = SIN_ERRORES,
  errorGeneral = null,
  avisoContextual,
  onRegistrar,
  onGuardar = onRegistrar,
  onGuardarVarios,
  onCancelar,
}: Props) {
  const edicion = inicial != null;
  const [datos, setDatos] = useState<DatosServicio>(inicial ?? INICIAL);
  const [tipos, setTipos] = useState<TipoServicio[]>([]);
  useCambiosSinGuardar([datos, tipos]);
  const [intentado, setIntentado] = useState(false);

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosServicio>>([]);
  useEffect(() => setCorregidos([]), [erroresServidor]);

  const datosParaGuardar: DatosServicio = edicion ? datos : { ...datos, tipo: tipos[0] ?? '' };
  const errores = validarServicio(datosParaGuardar);
  const delServidor: Errores<keyof DatosServicio> = {};
  for (const campo of Object.keys(erroresServidor) as Array<keyof DatosServicio>) {
    if (!corregidos.includes(campo)) delServidor[campo] = erroresServidor[campo];
  }
  const visibles = { ...(intentado ? errores : {}), ...delServidor };
  const hoyUtc = Date.parse(`${fechaLocal()}T00:00:00Z`);
  const dias = Number(datos.vigenciaDias);
  const vencimiento = new Date(hoyUtc + dias * DIA_MS);
  const fechaVencimiento = datos.vigenciaDias && Number.isInteger(dias) && vencimiento.getUTCFullYear() > 0
    ? vencimiento.toISOString().split('T')[0].replace(/^\+0*/, '')
    : '';

  const opcionesInsumos = insumos
    .filter((i) => i.estado === 'ACTIVO' && !datos.insumos.includes(i.id))
    .map((i) => ({ valor: i.id, etiqueta: i.nombreComercial, detalle: detalleInsumo(i) }));
  const opcionesEquipos = equipos
    .filter((e) => e.estadoOperativo !== 'FUERA_SERVICIO' && !datos.equipos.includes(e.id))
    .map((e) => ({ valor: e.id, etiqueta: e.nombre, detalle: detalleEquipo(e) }));

  function set<K extends keyof DatosServicio>(campo: K, valor: DatosServicio[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
  }

  function alternarTipo(tipo: TipoServicio) {
    setTipos((prev) => prev.includes(tipo) ? prev.filter((t) => t !== tipo) : onGuardarVarios ? [...prev, tipo] : [tipo]);
    setCorregidos((prev) => (prev.includes('tipo') ? prev : [...prev, 'tipo']));
  }

  function alternarInsumo(id: string, dosisCatalogo: string) {
    setDatos((prev) => {
      const elegido = prev.insumos.includes(id);
      const dosis = { ...prev.dosis };
      if (elegido) delete dosis[id];
      else dosis[id] = dosisCatalogo;
      return { ...prev, insumos: elegido ? prev.insumos.filter((x) => x !== id) : [...prev.insumos, id], dosis };
    });
    setCorregidos((prev) => [...new Set([...prev, 'insumos', 'dosis'] as const)]);
  }

  function alternarEquipo(id: string) {
    setDatos((prev) => ({
      ...prev,
      equipos: prev.equipos.includes(id) ? prev.equipos.filter((e) => e !== id) : [...prev.equipos, id],
    }));
    setCorregidos((prev) => (prev.includes('equipos') ? prev : [...prev, 'equipos']));
  }

  function registrar() {
    setIntentado(true);
    if (enviando || Object.keys(errores).length > 0) return;
    if (!edicion && tipos.length > 1 && onGuardarVarios) {
      onGuardarVarios(tipos.map((tipo) => ({ ...datos, tipo })));
      return;
    }
    onGuardar?.(datosParaGuardar);
  }

  const catalogos = cargandoCatalogos ? (
    <EstadoCargando mensaje="Cargando el catálogo de insumos y equipos…" />
  ) : errorCatalogos ? (
    <EstadoError mensaje={`No se pudo cargar el catálogo de insumos y equipos. ${errorCatalogos}`} onReintentar={onReintentarCatalogos} />
  ) : null;

  return (
    <AltaFormLayout
      code={
        edicion
          ? `SERVICIO · ${cliente.codigoCorto} · ${proyecto.nombre} · ${inicial.tipo}`
          : `ALTA DE SERVICIO · ${cliente.codigoCorto} · ${proyecto.nombre}`
      }
      title={edicion ? 'Editar servicio' : 'Nuevo servicio'}
      meta={
        edicion
          ? `${cliente.razonSocial} · sede ${proyecto.nombre} · el tipo de servicio no se puede cambiar`
          : `${cliente.razonSocial} · sede ${proyecto.nombre} · cada servicio lleva su propia numeración de documentos`
      }
      textoConfirmar={edicion ? 'Guardar servicio' : tipos.length > 1 ? 'Registrar servicios' : 'Registrar servicio'}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={enviando}
      errorGeneral={errorGeneral}
      avisoContextual={avisoContextual}
      onSubmit={registrar}
      onCancelar={onCancelar}
    >
      <div className="alta-columnas">
        <div className="alta-columna">
          <Bloque titulo="Servicio contratado">
            {edicion ? (
              <Campo id="ser-tipo" label="Tipo de servicio" error={visibles.tipo}>
                <select {...ariaError('ser-tipo', visibles.tipo)} value={datos.tipo} disabled>
                  {TIPOS_SERVICIO.map(({ id }) => <option key={id} value={id}>{etiquetaTipoServicio(id)}</option>)}
                </select>
              </Campo>
            ) : (
              <div className="ff-campo ff-campo--completo">
                <span className="ff-campo__label" id="ser-tipos-etiqueta">Tipo de servicio (obligatorio)</span>
                <div className="ff-chips" role="group" aria-labelledby="ser-tipos-etiqueta" aria-describedby="ser-tipos-ayuda">
                  {TIPOS_SERVICIO.map(({ id }) => (
                    <label key={id} className="ff-chip alta-servicio__tipo">
                      <input
                        type="checkbox"
                        checked={tipos.includes(id)}
                        disabled={enviando}
                        aria-invalid={Boolean(visibles.tipo) || undefined}
                        aria-describedby={visibles.tipo ? 'ser-tipos-error' : undefined}
                        onChange={() => alternarTipo(id)}
                      />
                      {etiquetaTipoServicio(id)}
                    </label>
                  ))}
                </div>
                <span id="ser-tipos-ayuda" className="ff-campo__ayuda">
                  {onGuardarVarios ? 'Seleccione uno o más tipos. Los servicios seleccionados compartirán los datos de este formulario.' : 'Seleccione un tipo.'}
                </span>
                {visibles.tipo ? <span id="ser-tipos-error" className="ff-campo__error">{visibles.tipo}</span> : null}
              </div>
            )}
            <Campo id="ser-frecuencia" label="Frecuencia" obligatorio error={visibles.frecuencia}>
              <select
                {...ariaError('ser-frecuencia', visibles.frecuencia)}
                required
                value={datos.frecuencia}
                onChange={(e) => set('frecuencia', e.target.value as FrecuenciaServicio | '')}
              >
                <option value="">Seleccione la frecuencia…</option>
                {FRECUENCIAS.map((f) => (
                  <option key={f.codigo} value={f.codigo}>
                    {f.etiqueta}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo id="ser-area-total" label="Área total del local" ayuda="Opcional si el cliente no indicó medidas." error={visibles.areaTotal}>
              <div className="ff-sufijo">
                <input
                  {...ariaError('ser-area-total', visibles.areaTotal)}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={datos.areaTotal}
                  onChange={(e) => set('areaTotal', e.target.value)}
                  placeholder="1200"
                />
                <span>m²</span>
              </div>
            </Campo>
            <Campo id="ser-area-tratar" label="Área a tratar por visita" ayuda="Opcional si el cliente no indicó medidas." error={visibles.areaTratar}>
              <div className="ff-sufijo">
                <input
                  {...ariaError('ser-area-tratar', visibles.areaTratar)}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={datos.areaTratar}
                  onChange={(e) => set('areaTratar', e.target.value)}
                  placeholder="800"
                />
                <span>m²</span>
              </div>
            </Campo>
            <Campo
              id="ser-observaciones"
              label="Observaciones del servicio (opcional)"
              error={visibles.observaciones}
              ayuda="Indicaciones para el técnico; las ve en la app al atender el servicio."
              ancho="completo"
            >
              <textarea
                {...ariaError('ser-observaciones', visibles.observaciones)}
                maxLength={LARGO_MAXIMO_OBSERVACIONES}
                value={datos.observaciones ?? ''}
                onChange={(e) => set('observaciones', e.target.value)}
                placeholder="Ingreso por la puerta 3; coordinar con vigilancia."
              />
            </Campo>
          </Bloque>

          <Bloque titulo="Certificado">
            <Opciones
              nombre="¿Requiere certificado? (obligatorio)"
              valor={datos.requiereCertificado}
              opciones={[
                { valor: true, etiqueta: 'Sí' },
                { valor: false, etiqueta: 'No' },
              ]}
              onCambiar={(v) => set('requiereCertificado', v)}
              error={visibles.requiereCertificado}
            />
            {datos.requiereCertificado ? (
              <div className="alta-servicio__vigencia ff-campo--completo">
                <Campo id="ser-vencimiento" label="Fecha de vencimiento del certificado" obligatorio error={visibles.vigenciaDias}>
                  <CampoFecha
                    {...ariaError('ser-vencimiento', visibles.vigenciaDias)}
                    aria-describedby={visibles.vigenciaDias ? 'ser-vencimiento-error' : 'ser-vigencia-resumen'}
                    required
                    min={fechaLocal(1)}
                    valor={fechaVencimiento}
                    atajos={['mas30', 'mas1Anio']}
                    onCambiar={(valor) => {
                      const fechaUtc = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? Date.parse(`${valor}T00:00:00Z`) : Number.NaN;
                      set('vigenciaDias', Number.isFinite(fechaUtc) ? String((fechaUtc - hoyUtc) / DIA_MS) : '');
                    }}
                  />
                </Campo>
                <div className="alta-servicio__dias">
                  <Campo id="ser-vigencia-dias" label="Días">
                    <input
                      id="ser-vigencia-dias"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      aria-invalid={Boolean(visibles.vigenciaDias) || undefined}
                      aria-describedby={visibles.vigenciaDias ? 'ser-vencimiento-error' : undefined}
                      value={datos.vigenciaDias}
                      onChange={(e) => set('vigenciaDias', e.target.value)}
                    />
                  </Campo>
                </div>
                <span id="ser-vigencia-resumen" className="ff-campo__ayuda ff-campo--completo" role="status">
                  {fechaVencimiento && dias > 0 ? `Equivale a ${dias} ${dias === 1 ? 'día' : 'días'} de vigencia` : ''}
                </span>
              </div>
            ) : null}
          </Bloque>

          <Bloque titulo="Monto y Facturación (Opcional)">
            <Campo
              id="ser-monto"
              label="Monto del servicio (opcional)"
              error={visibles.monto}
              ayuda="Precio o tarifa del servicio. Puede dejarse vacío si la facturación se gestiona externamente."
            >
              <input
                {...ariaError('ser-monto', visibles.monto)}
                type="number"
                min={0}
                max={MONTO_MAXIMO}
                step="0.01"
                inputMode="decimal"
                value={datos.monto ?? ''}
                onChange={(e) => set('monto', e.target.value)}
                placeholder="0.00"
              />
            </Campo>
            <Campo id="ser-moneda" label="Moneda" error={visibles.moneda}>
              <select
                {...ariaError('ser-moneda', visibles.moneda)}
                value={datos.moneda ?? 'PEN'}
                onChange={(e) => set('moneda', e.target.value)}
              >
                <option value="PEN">Soles (PEN S/)</option>
                <option value="USD">Dólares (USD $)</option>
              </select>
            </Campo>
          </Bloque>
        </div>
        <div className="alta-columna">
          <Bloque titulo="Insumos autorizados y dosis">
            {catalogos}
            <Campo
              id="ser-buscar-insumo"
              label="Agregar insumo"
              obligatorio
              ancho="completo"
              error={visibles.insumos}
              ayuda="Seleccione al menos un insumo. La dosis se precarga desde el catálogo y se puede ajustar."
            >
              <Combobox
                id="ser-buscar-insumo"
                ariaLabel="Agregar insumo"
                ariaInvalid={Boolean(visibles.insumos)}
                placeholder="Buscar por nombre, principio activo o registro DIGESA…"
                mensajeVacio="No hay insumos disponibles que coincidan con la búsqueda."
                opciones={opcionesInsumos}
                valor=""
                disabled={cargandoCatalogos && insumos.length === 0}
                onChange={(id) => {
                  const insumo = insumos.find((i) => i.id === id);
                  if (insumo) alternarInsumo(id, insumo.dosisEstandar);
                }}
              />
            </Campo>
            {datos.insumos.length > 0 ? (
              <ul className="ff-checks ff-campo--completo">
                {datos.insumos.map((id) => {
                  const insumo = insumos.find((i) => i.id === id);
                  return (
                    <li key={id} className="ff-check">
                      <input type="checkbox" id={`ser-insumo-${id}`} checked onChange={() => alternarInsumo(id, '')} />
                      <label htmlFor={`ser-insumo-${id}`} className="ff-check__nombre">
                        {insumo?.nombreComercial ?? `Insumo ${id.slice(0, 8)}`}
                      </label>
                      {insumo ? <span className="ff-check__detalle">{detalleInsumo(insumo)}</span> : null}
                      <div className="ff-check__dosis">
                        <Campo
                          id={`ser-dosis-${id}`}
                          label="Dosis referencial para este servicio"
                          ayuda={AYUDA_DOSIS}
                          obligatorio
                        >
                          <input
                            id={`ser-dosis-${id}`}
                            aria-invalid={Boolean(visibles.dosis && !datos.dosis[id]?.trim()) || undefined}
                            aria-describedby={visibles.dosis ? 'ser-dosis-error' : `ser-dosis-${id}-ayuda`}
                            type="text"
                            required
                            value={datos.dosis[id] ?? ''}
                            onChange={(e) => set('dosis', { ...datos.dosis, [id]: e.target.value })}
                          />
                        </Campo>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {visibles.dosis ? (
              <span id="ser-dosis-error" className="ff-campo__error ff-campo--completo">{visibles.dosis}</span>
            ) : null}
          </Bloque>

          <Bloque titulo="Equipos asignados">
            <Campo
              id="ser-buscar-equipo"
              label="Agregar equipo"
              obligatorio
              ancho="completo"
              error={visibles.equipos}
              ayuda="Seleccione al menos un equipo. Los equipos fuera de servicio no se pueden agregar."
            >
              <Combobox
                id="ser-buscar-equipo"
                ariaLabel="Agregar equipo"
                ariaInvalid={Boolean(visibles.equipos)}
                placeholder="Buscar por nombre, código o tipo…"
                mensajeVacio="No hay equipos disponibles que coincidan con la búsqueda."
                opciones={opcionesEquipos}
                valor=""
                disabled={cargandoCatalogos && equipos.length === 0}
                onChange={(id) => {
                  if (id) alternarEquipo(id);
                }}
              />
            </Campo>
            {datos.equipos.length > 0 ? (
              <ul className="ff-checks ff-campo--completo">
                {datos.equipos.map((id) => {
                  const equipo = equipos.find((e) => e.id === id);
                  return (
                    <li key={id} className="ff-check">
                      <input type="checkbox" id={`ser-equipo-${id}`} checked onChange={() => alternarEquipo(id)} />
                      <label htmlFor={`ser-equipo-${id}`} className="ff-check__nombre">
                        {equipo?.nombre ?? `Equipo ${id.slice(0, 8)}`}
                      </label>
                      {equipo ? <span className="ff-check__detalle">{detalleEquipo(equipo)}</span> : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </Bloque>
        </div>
      </div>
    </AltaFormLayout>
  );
}
