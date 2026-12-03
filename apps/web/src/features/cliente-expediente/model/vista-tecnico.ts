import type { Equipo, Insumo, TipoServicio, VisitaProgramacion } from '@gafer/contracts';
import type { ClienteFila } from './clientes-mock';
import type { ProyectoExpediente } from './proyecto-mapper';
import { etiquetaFrecuencia, etiquetaTipoServicio } from './catalogos-servicio';
import type { VisitaProgramada } from '../../programacion/model/programacion';
import type { EstacionRoja } from './expediente';

export interface ServicioTecnico {
  id: string;
  tipoId: TipoServicio;
  tipo: string;
  frecuencia: string;
  insumos: Array<{ nombre: string; dosis: string; registroDigesa: string }>;
  equipos: Array<{ nombre: string; codigo: string; operativo: boolean }>;
  ultimaVisita: { fecha: string; tecnico: string | null } | null;
}

/** Lo que la vista del técnico necesita de una visita del día (sale de `GET /operaciones/visitas`). */
export type VisitaDelDia = Pick<VisitaProgramada, 'id' | 'fecha' | 'hora' | 'clienteId' | 'proyectoId'>;

/** Estado de la consulta de las visitas de hoy al API. */
export type EstadoVisitasHoy = 'cargando' | 'error' | 'listo';

export interface SedeTecnico {
  id: string;
  nombre: string;
  direccion: string;
  servicios: ServicioTecnico[];
  visitasHoy: Array<Pick<VisitaDelDia, 'id' | 'hora'>>;
  estacionesRojo: EstacionRoja[];
}

interface Entrada {
  cliente: ClienteFila;
  proyectos: ProyectoExpediente[];
  /** Visitas del cliente del último año (GET /operaciones/visitas): las EN_REVISION ya se atendieron en campo. */
  historial: VisitaProgramacion[];
  visitas: VisitaDelDia[];
  hoy: string;
  insumos: Insumo[];
  equipos: Equipo[];
  estacionesRojo: EstacionRoja[];
}

/**
 * Lo que el técnico ve de un cliente en la app Android: cualquier sede
 * activa (§3, §8.2) con lo que el formulario de campo precarga. Sin
 * documentos, correlativos ni datos comerciales: eso queda en la web.
 */
export function vistaTecnico({ cliente, proyectos, historial, visitas, hoy, insumos, equipos, estacionesRojo }: Entrada): { sedes: SedeTecnico[] } {
  if (cliente.estado !== 'ACTIVO') return { sedes: [] };
  const deHoy = visitas
    .filter((v) => v.fecha === hoy && v.clienteId === cliente.id)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  const sedes = proyectos
    .filter((p) => p.estado === 'ACTIVO')
    .map((p) => ({
      id: p.id,
      nombre: p.nombre,
      direccion: p.distrito ? `${p.direccion}, ${p.distrito}` : p.direccion,
      visitasHoy: deHoy.filter((v) => v.proyectoId === p.id),
      estacionesRojo: estacionesRojo.filter((e) => e.proyectoId === p.id),
      servicios: p.servicios
        .filter((s) => s.estado === 'ACTIVO')
        .map((s) => {
        const ultima = historial
          .filter((v) => v.servicioId === s.id && v.estadoCampo === 'EN_REVISION')
          .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
        return {
          id: s.id,
          tipoId: s.tipoServicio,
          tipo: etiquetaTipoServicio(s.tipoServicio),
          frecuencia: etiquetaFrecuencia(s.frecuencia),
          insumos: s.insumosAutorizados.flatMap((id) => {
            const insumo = insumos.find((i) => i.id === id && i.estado === 'ACTIVO');
            return insumo ? [{ nombre: insumo.nombreComercial, dosis: s.dosisReferencial[id] ?? insumo.dosisEstandar, registroDigesa: insumo.registroDigesa }] : [];
          }),
          equipos: s.equiposAutorizados.flatMap((id) => {
            const equipo = equipos.find((e) => e.id === id);
            return equipo ? [{ nombre: equipo.nombre, codigo: equipo.codigoInterno, operativo: equipo.estadoOperativo === 'OPERATIVO' }] : [];
          }),
          ultimaVisita: ultima ? { fecha: ultima.fecha, tecnico: ultima.tecnicoTitularNombre } : null,
        };
      }),
    }));

  return { sedes };
}
