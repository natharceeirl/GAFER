import {
  AreaDrt,
  CeboDrt,
  ConteoEstacionesDrt,
  EspecieRoedorDrt,
  EspecieRoedorDrtSchema,
  EstadisticasDrtResponse,
  InspeccionDrt,
} from '@gafer/contracts';

/**
 * GAF-106: estadísticas DRT calculadas a partir del último acta DRT sincronizado de cada inspección ejecutada.
 * Las definiciones de cada métrica están en @gafer/contracts (estadisticas-drt.ts).
 */

/** Una inspección ejecutada del período con su último acta DRT, tal como llegó de la app (sin validar). */
export interface RegistroDrt {
  inspeccionId: string;
  codigoInspeccion: string;
  fecha: string;
  /** Start time (HH:mm:ss), so that two visits on the same day keep their real order. */
  hora?: string;
  proyectoId: string;
  proyectoNombre: string;
  clienteCodigoCorto: string;
  /** Servicio contratado de la inspección: cada servicio DRT tiene sus propias estaciones. */
  servicioId?: string;
  acta: unknown;
}

export interface FiltroEstadisticasDrt {
  desde: string;
  hasta: string;
  area?: string;
}

const MAX_ULTIMAS = 5;

type EstadoPlanilla = 'SIN_ACTIVIDAD' | 'CON_CONSUMO' | 'SIN_ACCESO' | 'EXTRAVIADA';

interface PuntoControl {
  estado: EstadoPlanilla | null;
  area: string | null;
  colocado: number;
  consumido: number;
  repuesto: number;
}

interface InspeccionLeida {
  registro: RegistroDrt;
  puntos: PuntoControl[];
  trampasActivadas: number;
  especies: EspecieRoedorDrt[];
}

const ESTADOS = new Set<string>(['SIN_ACTIVIDAD', 'CON_CONSUMO', 'SIN_ACCESO', 'EXTRAVIADA']);

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null;
}

/** Gramos o conteos: solo números finitos no negativos; lo demás no se cuenta. */
function cantidad(valor: unknown): number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : 0;
}

function redondear(gramos: number): number {
  return Math.round(gramos * 100) / 100;
}

function normalizarArea(area: string): string {
  return area.trim().toLocaleLowerCase('es');
}

function leerInspeccion(registro: RegistroDrt, planos: ReadonlyMap<string, string>): InspeccionLeida {
  const acta = objeto(registro.acta) ?? {};
  const planilla = Array.isArray(acta.planillaEstaciones) ? acta.planillaEstaciones : [];
  const puntos = planilla.flatMap((crudo): PuntoControl[] => {
    const est = objeto(crudo);
    if (!est || est.retirada === true) return [];
    const nombrePlano = typeof est.planoId === 'string' ? planos.get(est.planoId) : undefined;
    const repuesto = est.cantidadReposicion ?? est.repuestoGramos;
    return [
      {
        estado: typeof est.estado === 'string' && ESTADOS.has(est.estado) ? (est.estado as EstadoPlanilla) : null,
        area: nombrePlano ?? null,
        colocado: cantidad(est.cantidadGramos),
        consumido: cantidad(est.consumoGramos),
        repuesto: cantidad(repuesto),
      },
    ];
  });
  const especies = (Array.isArray(acta.roedoresDetectados) ? acta.roedoresDetectados : []).flatMap((e) => {
    const especie = EspecieRoedorDrtSchema.safeParse(e);
    return especie.success ? [especie.data] : [];
  });
  return { registro, puntos, trampasActivadas: Math.trunc(cantidad(acta.trampasActivadas)), especies: [...new Set(especies)] };
}

function contar(puntos: PuntoControl[]): ConteoEstacionesDrt {
  const con = (estado: EstadoPlanilla) => puntos.filter((p) => p.estado === estado).length;
  return {
    puntosControl: puntos.length,
    sinMovimiento: con('SIN_ACTIVIDAD'),
    conConsumo: con('CON_CONSUMO'),
    sinAcceso: con('SIN_ACCESO'),
    extraviadas: con('EXTRAVIADA'),
  };
}

function cebo(puntos: PuntoControl[]): CeboDrt {
  return {
    ceboColocadoGramos: redondear(puntos.reduce((s, p) => s + p.colocado, 0)),
    ceboConsumidoGramos: redondear(puntos.reduce((s, p) => s + p.consumido, 0)),
    ceboRepuestoGramos: redondear(puntos.reduce((s, p) => s + p.repuesto, 0)),
  };
}

function sumarConteos(conteos: ConteoEstacionesDrt[]): ConteoEstacionesDrt {
  const total: ConteoEstacionesDrt = { puntosControl: 0, sinMovimiento: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0 };
  for (const c of conteos) {
    total.puntosControl += c.puntosControl;
    total.sinMovimiento += c.sinMovimiento;
    total.conConsumo += c.conConsumo;
    total.sinAcceso += c.sinAcceso;
    total.extraviadas += c.extraviadas;
  }
  return total;
}

/** Orden cronológico; el mismo día desempata por código e id para que el resultado sea estable. */
function cronologico(a: InspeccionLeida, b: InspeccionLeida): number {
  return (
    a.registro.fecha.localeCompare(b.registro.fecha) ||
    (a.registro.hora ?? '').localeCompare(b.registro.hora ?? '') ||
    a.registro.codigoInspeccion.localeCompare(b.registro.codigoInspeccion) ||
    a.registro.inspeccionId.localeCompare(b.registro.inspeccionId)
  );
}

function porNombreDeArea(a: string | null, b: string | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return a.localeCompare(b, 'es');
}

/** Meses (AAAA-MM) del período, del primero al último, inclusive. */
export function mesesDelPeriodo(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  let [anio, mes] = desde.slice(0, 7).split('-').map(Number);
  const fin = hasta.slice(0, 7);
  for (;;) {
    const actual = `${anio}-${String(mes).padStart(2, '0')}`;
    if (actual > fin) break;
    meses.push(actual);
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio += 1;
    }
  }
  return meses;
}

/**
 * Calcula los gráficos DRT. `planos` traduce el `planoId` de cada estación al nombre de su área. Con `area`, solo
 * cuentan las estaciones de esa área (sin distinguir mayúsculas) y las inspecciones que tienen alguna.
 */
export function calcularEstadisticasDrt(
  registros: readonly RegistroDrt[],
  planos: ReadonlyMap<string, string>,
  filtro: FiltroEstadisticasDrt,
): EstadisticasDrtResponse {
  const leidas = registros.map((r) => leerInspeccion(r, planos));
  const areasDisponibles = [...new Set(leidas.flatMap((i) => i.puntos.flatMap((p) => (p.area === null ? [] : [p.area]))))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );

  const area = filtro.area ? normalizarArea(filtro.area) : null;
  const inspecciones = (
    area === null
      ? leidas
      : leidas
          .map((i) => ({ ...i, puntos: i.puntos.filter((p) => p.area !== null && normalizarArea(p.area) === area) }))
          .filter((i) => i.puntos.length > 0)
  ).sort(cronologico);
  /** El acta no divide por área las trampas ni las especies: con el filtro no se informan. */
  const delActa = <T>(valor: T): T | null => (area === null ? valor : null);

  // Situación actual: la última inspección de cada servicio (una sede puede tener más de un servicio DRT).
  const ultimaPorServicio = new Map<string, InspeccionLeida>();
  for (const i of inspecciones) ultimaPorServicio.set(i.registro.servicioId ?? i.registro.proyectoId, i);
  const actuales = [...ultimaPorServicio.values()];

  const ultimasInspecciones: InspeccionDrt[] = inspecciones.slice(-MAX_ULTIMAS).map((i) => ({
    inspeccionId: i.registro.inspeccionId,
    codigoInspeccion: i.registro.codigoInspeccion,
    fecha: i.registro.fecha,
    proyectoId: i.registro.proyectoId,
    proyectoNombre: i.registro.proyectoNombre,
    clienteCodigoCorto: i.registro.clienteCodigoCorto,
    ...contar(i.puntos),
    trampasActivadas: delActa(i.trampasActivadas),
    especiesDetectadas: i.especies,
    ...cebo(i.puntos),
  }));

  const meses = mesesDelPeriodo(filtro.desde, filtro.hasta);
  const delMes = (mes: string) => inspecciones.filter((i) => i.registro.fecha.startsWith(mes));

  const grupos = new Map<string | null, PuntoControl[]>();
  for (const p of inspecciones.flatMap((i) => i.puntos)) grupos.set(p.area, [...(grupos.get(p.area) ?? []), p]);
  const porArea: AreaDrt[] = [...grupos.entries()]
    .sort(([a], [b]) => porNombreDeArea(a, b))
    .map(([nombre, puntos]) => ({ area: nombre, ...contar(puntos), ceboConsumidoGramos: cebo(puntos).ceboConsumidoGramos }));

  return {
    desde: filtro.desde,
    hasta: filtro.hasta,
    situacionActual: {
      inspecciones: actuales.length,
      ...sumarConteos(actuales.map((i) => contar(i.puntos))),
      trampasActivadas: delActa(actuales.reduce((s, i) => s + i.trampasActivadas, 0)),
    },
    ultimasInspecciones,
    resumenMensual: meses.map((mes) => {
      const delPeriodo = delMes(mes);
      return {
        mes,
        inspecciones: delPeriodo.length,
        ...sumarConteos(delPeriodo.map((i) => contar(i.puntos))),
        trampasActivadas: delActa(delPeriodo.reduce((s, i) => s + i.trampasActivadas, 0)),
        inspeccionesConRoedores: delActa(delPeriodo.filter((i) => i.especies.length > 0).length),
      };
    }),
    consumoMensualCebo: meses.map((mes) => ({ mes, ...cebo(delMes(mes).flatMap((i) => i.puntos)) })),
    porArea,
    areasDisponibles,
  };
}
