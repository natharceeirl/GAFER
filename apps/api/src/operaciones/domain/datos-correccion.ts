import type { ConfigServicioCorreccion } from '@gafer/contracts';
import type { OperacionEnviada } from './ports/datos-correccion.repository';

type Objeto = Record<string, unknown>;

const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Lo que agrega la sincronización a cada payload y que no forma parte de lo que escribió el técnico. */
const METADATOS_SYNC = ['operationId', 'clienteTimestamp', 'actorIdDeclarado'] as const;

export function sinMetadatosDeSync(payload: Objeto): Objeto {
  const resto = { ...payload };
  for (const clave of METADATOS_SYNC) delete resto[clave];
  return resto;
}

/** Último payload de la acción indicada (la lista viene de la más antigua a la más reciente). */
export function ultimaOperacion(operaciones: readonly OperacionEnviada[], accion: string): OperacionEnviada | null {
  for (let i = operaciones.length - 1; i >= 0; i--) if (operaciones[i].accion === accion) return operaciones[i];
  return null;
}

/**
 * Copia del payload con todo DNI vaciado, a cualquier profundidad: una clave que contenga "dni" (personalDetalle[].dni,
 * y cualquier campo futuro de ese tipo). El DNI del personal no sale hacia un técnico que no lo escribió.
 */
export function sinDni<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map((v) => sinDni(v)) as unknown as T;
  if (!esObjeto(valor)) return valor;
  const resultado: Objeto = {};
  for (const [clave, v] of Object.entries(valor)) {
    resultado[clave] = /dni/i.test(clave) && (typeof v === 'string' || v == null) ? '' : sinDni(v);
  }
  return resultado as T;
}

const claveEstacion = (planoId: unknown, numero: unknown) => `${typeof planoId === 'string' ? planoId : ''}|${String(numero)}`;

/** Campos del mapa que el esquema del acta descarta o que la estación declaró aparte (ver PayloadEstacionSyncSchema). */
const CAMPOS_MAPA = [
  'estacionId',
  'posicionEnImagen',
  'planoId',
  'posicion',
  'tipoEstacion',
  'tipoDispositivo',
  'retirada',
  'esInstalacion',
] as const;

/**
 * Devuelve a cada estación del acta lo que el técnico ubicó en el mapa: el acta validada pierde `estacionId` y
 * `posicionEnImagen`, que sí viajaron en la operación de la estación. Se toma la última operación de estación con la
 * misma identidad (planoId, número); lo que el acta ya trae no se pisa.
 */
export function restaurarCamposDeMapa(acta: Objeto, operaciones: readonly OperacionEnviada[]): Objeto {
  const planilla = acta.planillaEstaciones;
  if (!Array.isArray(planilla)) return acta;
  const ultimaPorEstacion = new Map<string, Objeto>();
  for (const o of operaciones) {
    if (o.accion !== 'REGISTRO_ESTACION' && o.accion !== 'ACTUALIZACION_ESTACION') continue;
    if (o.payload.numeroEstacion === undefined) continue;
    ultimaPorEstacion.set(claveEstacion(o.payload.planoId, o.payload.numeroEstacion), o.payload);
  }
  return {
    ...acta,
    planillaEstaciones: planilla.map((item) => {
      if (!esObjeto(item)) return item;
      const deMapa = ultimaPorEstacion.get(claveEstacion(item.planoId, item.numero));
      if (!deMapa) return item;
      const restaurada: Objeto = { ...item };
      for (const campo of CAMPOS_MAPA) {
        if (restaurada[campo] === undefined && deMapa[campo] !== undefined) restaurada[campo] = deMapa[campo];
      }
      return restaurada;
    }),
  };
}

/**
 * Suma a lo autorizado hoy los insumos y equipos que ya figuran en el último cierre (snapshot) y hoy no están
 * autorizados: al reenviar no se pierde lo ya registrado.
 */
export function conLoDelUltimoCierre(config: ConfigServicioCorreccion, snapshot: Objeto): ConfigServicioCorreccion {
  const insumos = [...config.insumosAutorizados];
  const equipos = [...config.equiposAutorizados];
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');

  for (const item of Array.isArray(snapshot.insumos) ? snapshot.insumos : []) {
    if (!esObjeto(item) || typeof item.insumoId !== 'string') continue;
    if (insumos.some((i) => i.insumoId === item.insumoId)) continue;
    insumos.push({
      insumoId: item.insumoId,
      nombreComercial: texto(item.nombreHistorico),
      principioActivo: texto(item.principioActivo),
      dosisReferencial: texto(item.dosisAplicada),
      unidadMedida: texto(item.unidadMedida),
      ...(texto(item.registroDigesa) ? { registroDigesa: texto(item.registroDigesa) } : {}),
      ...(texto(item.concentracion) ? { concentracion: texto(item.concentracion) } : {}),
    });
  }
  for (const item of Array.isArray(snapshot.equipos) ? snapshot.equipos : []) {
    if (!esObjeto(item) || typeof item.equipoId !== 'string') continue;
    if (equipos.some((e) => e.id === item.equipoId)) continue;
    equipos.push({ id: item.equipoId, nombre: texto(item.nombre), codigoInterno: texto(item.codigoInterno), tipo: texto(item.tipo) });
  }
  return { ...config, insumosAutorizados: insumos, equiposAutorizados: equipos };
}
