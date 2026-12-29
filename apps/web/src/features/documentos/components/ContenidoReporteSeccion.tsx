import type { ReactNode } from 'react';
import {
  EstadoVisitaEstacionSchema,
  LEYENDA_ESTADO_VISITA,
  LEYENDA_TIPO_DISPOSITIVO,
  estadoVisitaDeEstacion,
  tipoDispositivoDeEstacion,
  type ColorAura,
  type ContenidoReporteRoedores,
  type TendenciaAura,
} from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
import { useContenidoReporte } from '../api/use-documentos';
import { bloque, BloqueInforme, campos, CARGOS, conUnidad, etiquetaDrt, lista, vientoConUnidad } from './bloques-contenido';
import { CargandoDocumentos, ErrorLecturaDocumentos } from './EstadoConsultaDocumentos';
import { ImagenInformeMiniatura } from './ImagenInformeMiniatura';
import './contenido-informe.css';

type Estacion = ContenidoReporteRoedores['planos'][number]['estaciones'][number];

const ESTADOS = EstadoVisitaEstacionSchema.options;
const AURA: Record<ColorAura, string> = { SIN_COLOR: 'Sin aura', VERDE: 'Verde', AMARILLO: 'Amarilla', NARANJA: 'Naranja', ROJO: 'Roja' };
const TENDENCIA: Record<TendenciaAura, string> = { SUBE: 'sube', BAJA: 'baja', IGUAL: 'igual' };
const SIN_DATO = '—';
/** El mismo límite que aplica el PDF del reporte. */
const MAXIMO_FOTOS_PDF = 12;

const gramos = (valor: number | undefined) => (valor === undefined ? SIN_DATO : `${valor} g`);

function Tabla({ nombre, columnas, filas }: { nombre: string; columnas: string[]; filas: ReactNode[][] }) {
  return (
    <div className="contenido-informe__tabla" role="region" aria-label={nombre} tabIndex={0}>
      <table>
        <thead>
          <tr>{columnas.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i}>{fila.map((celda, j) => (j === 0 ? <th key={j} scope="row">{celda}</th> : <td key={j}>{celda}</td>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Las frases de «Situación actual» del PDF. */
function situacionActual(d: ContenidoReporteRoedores): string[] {
  const estaciones = d.planos.flatMap((p) => p.estaciones);
  const conConsumo = estaciones.filter((e) => e.estacion.colorIcono === 'ROJO').length;
  const repuesto = (d.estadisticas?.insumos ?? []).reduce((suma, i) => suma + i.cantidadRepuestaGramos, 0);
  return [
    `Se ejecutó el monitoreo de ${estaciones.length === 1 ? 'la estación' : `las ${estaciones.length} estaciones`} de control.`,
    conConsumo === 0
      ? 'No se evidencia consumo de cebo en las estaciones de control.'
      : `Se evidencia consumo en ${conConsumo === 1 ? 'una estación' : `${conConsumo} estaciones`} de control.`,
    ...(repuesto > 0 ? [`Se repusieron ${repuesto} g de cebo en total.`] : []),
  ];
}

function filaEstacion(e: Estacion, fechaVisita: string, conAura: boolean): ReactNode[] {
  const ultima = e.historial.at(-1);
  const inspeccion = ultima?.fecha === fechaVisita ? ultima : undefined;
  const estado = estadoVisitaDeEstacion(e.estacion);
  const consumo = e.historial.length === 0
    ? 'Instalada'
    : !inspeccion || estado === 'SIN_INSPECCION'
      ? SIN_DATO
      : inspeccion.porcentajeConsumo !== undefined ? `${inspeccion.porcentajeConsumo}%` : inspeccion.huboConsumo ? 'Sí' : '0%';
  return [
    `E-${e.estacion.numero}`,
    LEYENDA_TIPO_DISPOSITIVO[tipoDispositivoDeEstacion(e.estacion)].texto,
    etiquetaDrt(inspeccion?.tipoCebo ?? null) ?? SIN_DATO,
    gramos(inspeccion?.cantidadGramos),
    consumo,
    LEYENDA_ESTADO_VISITA[estado].texto,
    ...(conAura ? [`${AURA[e.estacion.colorAura]}${e.tendencia ? ` (${TENDENCIA[e.tendencia]})` : ''}`] : []),
    inspeccion?.observaciones ?? '',
  ];
}

function contenido(d: ContenidoReporteRoedores, id: string, hoy: string, momento: (iso: string) => string) {
  const v = d.visita;
  const e = d.estadisticas;
  const fecha = (valor: string) => fechaCorta(valor, hoy);
  const conAura = d.presentacion?.aura ?? true;
  const variosPlanos = d.planos.length > 1;
  const hora = [v?.servicio.horaInicio, v?.servicio.horaFin].filter(Boolean).map((h) => h!.slice(0, 5)).join(' a ');
  const fotos = v?.imagenes.filter((i) => i.tipo === 'PHOTO') ?? [];
  const firmas = v?.imagenes.filter((i) => i.id === 'firma-tecnico') ?? [];
  const galeria = (imagenes: typeof fotos) => imagenes.length > 0 && (
    <ul className="contenido-informe__galeria">
      {imagenes.map((imagen) => <ImagenInformeMiniatura key={imagen.id} documentoId={id} imagen={imagen} momento={momento} />)}
    </ul>
  );
  const historial = d.planos.flatMap((p) => p.estaciones.flatMap((estacion) => estacion.historial.map((h) => [
    `${variosPlanos ? `${p.nombre} · ` : ''}E-${estacion.estacion.numero}`,
    fecha(h.fecha),
    etiquetaDrt(h.tipoCebo ?? null) ?? SIN_DATO,
    h.huboConsumo ? `Sí${h.porcentajeConsumo !== undefined ? ` (${h.porcentajeConsumo}%)` : ''}` : 'No',
    gramos(h.cantidadReposicion ?? h.cantidadRepuesta),
    h.observaciones ?? '',
  ])));
  const productos = (v?.insumos ?? []).map((i) => [
    i.nombre ?? SIN_DATO, i.registroDigesa ?? SIN_DATO, i.lote ?? SIN_DATO, i.vencimiento ? fecha(i.vencimiento) : SIN_DATO,
    i.cantidad === null ? SIN_DATO : (i.unidad ? conUnidad(i.cantidad, i.unidad) : i.cantidad),
  ]);

  const bloques = [
    bloque(
      'Resumen de estaciones',
      <Tabla
        nombre="Resumen de estaciones"
        columnas={['Plano', 'Estaciones', ...ESTADOS.map((x) => LEYENDA_ESTADO_VISITA[x].texto)]}
        filas={d.planos.map((p) => [
          p.nombre,
          p.estaciones.length,
          ...ESTADOS.map((x) => p.estaciones.filter((est) => estadoVisitaDeEstacion(est.estacion) === x).length),
        ])}
      />,
      d.planosSinRegistro.length > 0 && <p className="documento-meta">Planos sin estaciones registradas en esta visita: {d.planosSinRegistro.join(', ')}.</p>,
      <p className="documento-meta">El mapa y los gráficos se ven en la vista previa del PDF.</p>,
    ),
    bloque('Estado por estación', d.planos.map((p) => (
      <div key={p.planoId}>
        {variosPlanos ? <h4>{p.nombre}</h4> : null}
        <Tabla
          nombre={`Estaciones de ${p.nombre}`}
          columnas={['Estación', 'Tipo', 'Cebo', 'Cantidad', 'Consumo', 'Estado', ...(conAura ? ['Aura'] : []), 'Observaciones']}
          filas={p.estaciones.map((est) => filaEstacion(est, d.fechaVisita, conAura))}
        />
      </div>
    ))),
    bloque(
      'Insumos utilizados',
      e && e.insumos.length > 0 && (
        <Tabla
          nombre="Cebo repuesto en las estaciones"
          columnas={['Rodenticida', 'Lote', 'Vencimiento', 'Estaciones', 'Total repuesto']}
          filas={e.insumos.map((i) => [
            etiquetaDrt(i.rodenticida), i.lote ?? SIN_DATO, i.vencimiento ? fecha(i.vencimiento) : SIN_DATO, i.estaciones, gramos(i.cantidadRepuestaGramos),
          ])}
        />
      ),
      productos.length > 0 && (
        <div>
          <h4>Productos declarados al cierre</h4>
          <Tabla nombre="Productos declarados al cierre" columnas={['Producto', 'Reg. DIGESA', 'Lote', 'Vencimiento', 'Cantidad']} filas={productos} />
        </div>
      ),
    ),
    bloque('Observaciones y recomendaciones', v && lista(v.observaciones, 'Observaciones'), v && lista(v.recomendaciones, 'Recomendaciones'),
      v?.conformidad.observacionesCliente && <div><h4>Observaciones del cliente</h4><p>{v.conformidad.observacionesCliente}</p></div>,
      lista(d.accionesPendientes.map((a) => `${a.recomendacion} (recomendada desde el ${fecha(a.desde)}; ${a.visitas} visitas)`), 'Acciones pendientes del cliente')),
    bloque('Historial de consumos', historial.length > 0 && (
      <details>
        <summary>Ver las últimas inspecciones de cada estación</summary>
        <Tabla nombre="Historial de consumos" columnas={['Estación', 'Fecha', 'Cebo', 'Consumo', 'Repuesto', 'Observaciones']} filas={historial} />
      </details>
    )),
    bloque('Personal', v && lista(v.personal.map(({ nombre, cargo }) => (cargo ? `${nombre} · ${CARGOS[cargo] ?? cargo}` : nombre)))),
    bloque('Panel fotográfico', galeria(fotos), fotos.length > MAXIMO_FOTOS_PDF && (
      <p className="documento-meta">El PDF incluye {MAXIMO_FOTOS_PDF}: primero las de estaciones con consumo o daños.</p>
    )),
    bloque('Firma del técnico', galeria(firmas)),
  ].filter((seccion) => seccion !== null);

  return (
    <>
      <BloqueInforme
        titulo="Datos de la inspección"
        hijos={[
          <div key="datos">{campos([
            ['Fecha de la visita', fecha(d.fechaVisita)],
            ['Hora', hora || null],
            ['N° de visita', e ? `${e.visitaAcumulada}${e.cumplimiento ? ` de ${e.cumplimiento.programadas} programadas` : ''}` : null],
            ['Período de los datos', `${fecha(d.periodo.desde)} a ${fecha(d.periodo.hasta)}`],
            ['Temperatura', conUnidad(v?.condicionesAmbientales.temperatura ?? null, '°C')],
            ['Humedad relativa', conUnidad(v?.condicionesAmbientales.humedad ?? null, '%')],
            ['Viento', vientoConUnidad(v?.condicionesAmbientales.viento ?? null)],
          ])}</div>,
          <div key="situacion">{lista(situacionActual(d), 'Situación actual')}</div>,
        ]}
      />
      {v ? null : <p className="documento-meta">La visita no tiene una inspección registrada: el reporte solo lleva las estaciones y el mapa.</p>}
      {bloques.map((seccion, i) => <BloqueInforme key={seccion.titulo} {...seccion} numero={i + 1} />)}
    </>
  );
}

/** Contenido del reporte de roedores, como lo imprimirá su PDF. Es de lectura: los textos se corrigen en el informe de la visita. */
export function ContenidoReporteSeccion({ id, hoy, momento }: { id: string; hoy: string; momento: (iso: string) => string }) {
  const consulta = useContenidoReporte(id);
  return (
    <section className="documento-seccion contenido-informe" aria-labelledby="contenido-reporte-titulo">
      <h2 id="contenido-reporte-titulo">Contenido del reporte</h2>
      {consulta.isPending ? <CargandoDocumentos mensaje="Cargando contenido del reporte…" /> : null}
      {consulta.isError ? (
        <ErrorLecturaDocumentos error={consulta.error} recurso="el contenido del reporte" onReintentar={() => void consulta.refetch()} />
      ) : null}
      {consulta.data ? contenido(consulta.data, id, hoy, momento) : null}
    </section>
  );
}
