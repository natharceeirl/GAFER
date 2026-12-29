import { Children, useState, type ReactNode } from 'react';
import { NOMBRES_TIPO_SERVICIO, TipoServicioSchema, type ContenidoInforme } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { useContenidoInforme, useEdicionContenido } from '../api/use-documentos';
import { EdicionContenidoFormulario } from './EdicionContenidoFormulario';
import { CargandoDocumentos, ErrorLecturaDocumentos } from './EstadoConsultaDocumentos';
import { ImagenInformeMiniatura } from './ImagenInformeMiniatura';
import './contenido-informe.css';

const CARGOS: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor de Operaciones',
  TECNICO_OPERADOR: 'Técnico Operador',
};

const ETIQUETAS_DRT: Record<string, string> = {
  EVALUACION: 'Evaluación', INSTALACION: 'Instalación', MONITOREO: 'Monitoreo', EMERGENCIA: 'Emergencia',
  BLOQUE_5G: 'Bloque de 5 g', BLOQUE_10G: 'Bloque de 10 g', PELLETS: 'Pellets', PASTA: 'Pasta', LIQUIDO: 'Líquido',
  NINGUNO: 'Ninguno', OTRO: 'Otro', MECANICA: 'Mecánica', PEGATINA: 'Pegante', JAULA: 'Jaula', NINGUNA: 'Ninguna',
  R_RATTUS: 'Rattus rattus (rata negra)', R_NORVEGICUS: 'Rattus norvegicus (rata parda)', MUS_MUSCULUS: 'Mus musculus (ratón casero)',
  CEBO_RATICIDA: 'Cebo raticida', TRAMPA_MECANICA: 'Trampa mecánica', TRAMPA_GOMA: 'Trampa de goma',
  TRAMPA_GOLPE: 'Trampa de golpe', TRAMPA_CAPTURA: 'Trampa de captura', TRAMPA_SIN_ESPECIFICAR: 'Trampa sin especificar',
  SIN_ACTIVIDAD: 'Sin actividad', SIN_CONSUMO: 'Sin consumo', CON_CONSUMO: 'Con consumo', SIN_ACCESO: 'Sin acceso', EXTRAVIADA: 'Extraviada',
};

function nombreServicio(tipo: string | null): string | null {
  const conocido = TipoServicioSchema.safeParse(tipo);
  return conocido.success ? NOMBRES_TIPO_SERVICIO[conocido.data] : tipo;
}

function etiquetaDrt(codigo: string | null): string | null {
  return codigo === null ? null : ETIQUETAS_DRT[codigo] ?? codigo;
}

function conUnidad(valor: string | number | null, unidad: string): string | null {
  if (valor === null) return null;
  if (typeof valor === 'string' && valor.endsWith(unidad)) return valor;
  return `${valor} ${unidad}`;
}

/** Older reports may hold words ("Leve"): only a plain number takes the unit. */
function vientoConUnidad(valor: string | number | null): string | null {
  if (valor === null) return null;
  return /^\d+([.,]\d+)?$/.test(String(valor).trim()) ? conUnidad(valor, 'km/h') : String(valor);
}

function areaEnM2(valor: number | null | undefined): string | null {
  return valor != null && valor > 0 ? conUnidad(valor, 'm²') : null;
}

function campos(pares: ReadonlyArray<readonly [string, string | number | null]>) {
  const visibles = pares.filter(([, valor]) => valor !== null);
  if (visibles.length === 0) return null;
  return (
    <dl className="documento-datos contenido-informe__datos">
      {visibles.map(([etiqueta, valor], i) => <div key={i}><dt>{etiqueta}</dt><dd>{valor}</dd></div>)}
    </dl>
  );
}

function lista(textos: string[], titulo?: string) {
  if (textos.length === 0) return null;
  return (
    <div>
      {titulo ? <h4>{titulo}</h4> : null}
      <ul>{textos.map((texto, i) => <li key={i}>{texto}</li>)}</ul>
    </div>
  );
}

type BloqueCampo = NonNullable<ContenidoInforme['camposPersonalizados']>[number]['bloque'];

/** §4.5 — campos que agregó el Administrador, en el bloque del informe que les corresponde. */
function camposPersonalizados(d: ContenidoInforme, ...bloques: BloqueCampo[]) {
  return campos((d.camposPersonalizados ?? []).filter((c) => bloques.includes(c.bloque)).map((c) => [c.etiqueta, c.valor] as const));
}

/** §4.12 — cada hallazgo con la zona registrada, si la hay. */
function hallazgosConZona(d: ContenidoInforme['diagnostico']): string[] {
  const zonas = new Map((d.hallazgosZona ?? []).map((z) => [z.hallazgo, z.zona]));
  return d.hallazgos.map((h) => (zonas.get(h) ? `${h} (zona: ${zonas.get(h)})` : h));
}

function bloque(titulo: string, ...nodos: ReactNode[]) {
  const hijos = Children.toArray(nodos);
  return hijos.length ? { titulo, hijos } : null;
}

function BloqueInforme({ titulo, hijos, numero }: NonNullable<ReturnType<typeof bloque>> & { numero?: number }) {
  return (
    <div className="contenido-informe__bloque">
      <h3>{numero === undefined ? titulo : `${numero}. ${titulo}`}</h3>
      {hijos}
    </div>
  );
}

function DetalleServicio({ detalle }: { detalle: NonNullable<ContenidoInforme['detalleServicio']> }) {
  return (
    <div className="contenido-informe__grupo">
      <h4>Detalle del servicio: {nombreServicio(detalle.tipo)}</h4>
      {campos(detalle.campos.map(({ etiqueta, valor }) => [etiqueta, valor]))}
      {detalle.dispositivos.map(({ titulo, filas }) => (
        <div key={titulo}>
          <h5>{titulo}</h5>
          <ul className="contenido-informe__fichas">
            {filas.map((fila, i) => (
              <li key={i}>{campos([['Código', fila.codigo], ['Ubicación', fila.ubicacion], ['Estado', fila.estado], ['Capturas', fila.capturas]])}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function controlRoedores(drt: ContenidoInforme['drt'], fecha: (valor: string | null) => string | null) {
  if (!drt) return null;
  const datos = campos([
    ['Actividad', etiquetaDrt(drt.actividad)],
    // §13: el texto congelado al cierre; un contenido anterior usa el de fábrica.
    ['Tipo de cebo', [drt.tipoCeboEtiqueta ?? etiquetaDrt(drt.tipoCebo), drt.tipoCeboOtro].filter(Boolean).join(': ') || null],
    ['Componente activo', drt.componenteActivo],
    ['Lotes', drt.lotes.map(({ lote, vencimiento }) => vencimiento ? `${lote} (vence ${fecha(vencimiento)})` : lote).join(', ') || null],
    ['Cebos instalados', drt.cebosInstalados], ['Cebos consumidos', drt.cebosConsumidos], ['Cebos repuestos', drt.cebosRepuestos],
    ['Tipo de trampa', etiquetaDrt(drt.tipoTrampa)], ['Trampas instaladas', drt.trampasInstaladas], ['Trampas activadas', drt.trampasActivadas],
  ]);
  const estaciones = drt.estaciones.map((e) => campos([
    ['Estación', e.numero], ['Plano', e.plano], ['Zona', e.zona], ['Tipo', etiquetaDrt(e.tipo)], ['Estado', etiquetaDrt(e.estado)],
    ['Consumo', conUnidad(e.consumoGramos, 'g')], ['Repuesto', conUnidad(e.repuestoGramos, 'g')], ['Observación', e.observacion],
  ])).filter(Boolean);
  if (!datos && estaciones.length === 0) return null;
  return (
    <div className="contenido-informe__grupo">
      <h4>Control de roedores (acta de servicio DRT)</h4>
      {datos}
      {estaciones.length > 0 ? (
        <>
          <h5>Planilla de estaciones de control</h5>
          <ul className="contenido-informe__fichas">
            {estaciones.map((estacion, i) => <li key={i}>{estacion}</li>)}
          </ul>
        </>
      ) : null}
    </div>
  );
}

type Momento = (iso: string) => string;

function informe(d: ContenidoInforme, id: string, hoy: string, momento: Momento) {
  const s = d.servicio;
  const c = d.conformidad;
  const areaTratada = areaEnM2(s.areaTratadaM2);
  const fecha = (valor: string | null) => valor && fechaCorta(valor, hoy);
  const galeria = (tipo: 'PHOTO' | 'SIGNATURE') => {
    const imagenes = d.imagenes.filter((imagen) => imagen.tipo === tipo);
    return imagenes.length ? (
      <ul className="contenido-informe__galeria">
        {imagenes.map((imagen) => <ImagenInformeMiniatura key={imagen.id} documentoId={id} imagen={imagen} momento={momento} />)}
      </ul>
    ) : null;
  };
  const productos = d.insumos.map((i) => campos([
    ['Producto', i.nombre], ['Principio activo', i.principioActivo !== i.nombre ? i.principioActivo : null],
    ['Reg. DIGESA', i.registroDigesa], ['Concentración', i.concentracion],
    ['Dosis', i.dosis], ['Lote', i.lote], ['Vencimiento', fecha(i.vencimiento)],
    ['Cantidad', i.unidad ? conUnidad(i.cantidad, i.unidad) : i.cantidad], ['Zonas', i.zonas],
  ])).filter(Boolean);
  const datosServicio = bloque('Datos del servicio', camposPersonalizados(d, 'IDENTIFICACION'), campos([
    ['Tipo de servicio', nombreServicio(s.tipo)], ['Fecha de ejecución', fecha(s.fecha)],
    ['Hora de inicio', s.horaInicio?.slice(0, 5) ?? null], ['Hora de término', s.horaFin?.slice(0, 5) ?? null],
    ['Área total', areaEnM2(s.areaTotalM2) ?? 'No especificada'],
    ['Área tratada', areaTratada && s.areaSegunContrato ? `${areaTratada} (según contrato)` : areaTratada ?? 'No especificada'],
    ['Áreas atendidas', s.areas],
  ]));
  const bloques = [
    bloque('Diagnóstico', campos([
      ['Estado general de áreas', d.diagnostico.estadoGeneral], ['Nivel de infestación', d.diagnostico.nivelInfestacion],
      ['Tipo de infestación', d.diagnostico.tipoInfestacion ?? null],
      ['Roedores detectados', d.drt?.especies.map(etiquetaDrt).join(', ') || null],
      ['Roedores capturados', d.drt?.capturas.map(({ especie, cantidad }) => `${etiquetaDrt(especie)}: ${cantidad}`).join(', ') || null],
    ]), lista(hallazgosConZona(d.diagnostico), 'Hallazgos'), d.diagnostico.detalle && <p>{d.diagnostico.detalle}</p>,
      camposPersonalizados(d, 'DIAGNOSTICO')),
    bloque('Trabajos realizados', controlRoedores(d.drt, fecha)),
    bloque('Productos utilizados', productos.length > 0 && (
      <ul className="contenido-informe__fichas">{productos.map((producto, i) => <li key={i}>{producto}</li>)}</ul>
    ), camposPersonalizados(d, 'INSUMOS')),
    bloque('Equipos y método de aplicación', lista(d.equipos, 'Equipos utilizados'), lista(d.metodos, 'Método de aplicación'),
      d.detalleServicio && <DetalleServicio detalle={d.detalleServicio} />, camposPersonalizados(d, 'EQUIPOS', 'METODOS')),
    bloque('Condiciones ambientales', campos([
      ['Temperatura', conUnidad(d.condicionesAmbientales.temperatura, '°C')],
      ['Humedad relativa', conUnidad(d.condicionesAmbientales.humedad, '%')], ['Viento', vientoConUnidad(d.condicionesAmbientales.viento)],
    ]), camposPersonalizados(d, 'CONDICIONES')),
    bloque('Acciones correctivas', lista(d.accionesCorrectivas), camposPersonalizados(d, 'ACCIONES')),
    bloque('Observaciones y recomendaciones', lista(d.observaciones, 'Observaciones'), lista(d.recomendaciones, 'Recomendaciones'),
      c.observacionesCliente && <div><h4>Observaciones del cliente</h4><p>{c.observacionesCliente}</p></div>,
      camposPersonalizados(d, 'OBSERVACIONES', 'RECOMENDACIONES')),
    bloque('Personal que intervino', lista(d.personal.map(({ nombre, cargo }) => (
      cargo ? `${nombre} · ${CARGOS[cargo] ?? cargo}` : nombre
    ))), camposPersonalizados(d, 'PERSONAL')),
    bloque('Panel fotográfico', galeria('PHOTO')),
    bloque('Conformidad y firmas', c.responsableNoDisponible && <p>Responsable no disponible</p>,
      campos([
        ['Contacto', c.responsableNoDisponible ? null : c.contacto],
        ['Cargo', c.responsableNoDisponible ? null : c.cargo],
        ['Motivo', c.motivo],
      ]), camposPersonalizados(d, 'CONFORMIDAD', 'CERTIFICADO'), galeria('SIGNATURE')),
  ].filter((seccion) => seccion !== null);

  if (!datosServicio && bloques.length === 0) return <p className="documento-meta">No hay datos de campo registrados.</p>;

  return (
    <>
      {datosServicio ? <BloqueInforme {...datosServicio} /> : null}
      {bloques.map((seccion, i) => <BloqueInforme key={seccion.titulo} {...seccion} numero={i + 1} />)}
    </>
  );
}

const AVISO_GUARDADO = 'Correcciones guardadas. El PDF las incluirá al aprobar el informe.';

/**
 * Lo registrado en campo, como lo imprimirá el PDF. Antes de aprobar, el Administrador o el Supervisor puede corregirlo
 * (Spec §4): el API indica si el estado del informe lo permite.
 */
export function ContenidoInformeSeccion({
  id,
  hoy,
  momento,
  requiereClaveSupervisor,
  editarAlAbrir = false,
  onGuardado,
}: {
  id: string;
  hoy: string;
  momento: Momento;
  requiereClaveSupervisor: boolean;
  /** Spec §4: abierto desde el reporte de roedores de la visita, entra directo a editar (si el API lo permite). */
  editarAlAbrir?: boolean;
  /** E1: avisa que se guardó una corrección, para actualizar la vista previa abierta. */
  onGuardado?: () => void;
}) {
  const consulta = useContenidoInforme(id);
  const edicion = useEdicionContenido(id);
  const [editando, setEditando] = useState(editarAlAbrir);
  const datosEdicion = edicion.data?.editable ? edicion.data : null;
  return (
    <section className="documento-seccion contenido-informe" aria-labelledby="contenido-informe-titulo">
      <div className="contenido-informe__cabecera">
        <h2 id="contenido-informe-titulo">Contenido del informe</h2>
        {datosEdicion && !editando ? (
          <Button type="button" variant="secondary" onClick={() => setEditando(true)}>
            Editar contenido
          </Button>
        ) : null}
      </div>
      {editando && datosEdicion ? (
        <EdicionContenidoFormulario
          documentoId={id}
          edicion={datosEdicion}
          requiereClaveSupervisor={requiereClaveSupervisor}
          onCancelar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false);
            toast.exito(AVISO_GUARDADO);
            onGuardado?.();
          }}
        />
      ) : (
        <>
          {consulta.isPending ? <CargandoDocumentos mensaje="Cargando contenido del informe…" /> : null}
          {consulta.isError ? (
            <ErrorLecturaDocumentos error={consulta.error} recurso="el contenido del informe" onReintentar={() => void consulta.refetch()} />
          ) : null}
          {consulta.data ? informe(consulta.data, id, hoy, momento) : null}
        </>
      )}
    </section>
  );
}
