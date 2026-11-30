import {
  EQUIPOS_CATALOGO_SEMILLA,
  INSUMOS_CATALOGO_SEMILLA,
} from '../../operaciones/model/formulario-campo';
import { AgendaResponse } from '@gafer/contracts';
import { FuenteAgenda, ItemAgenda, fechaLocalHoy } from './agenda';

/** Visitas de ejemplo SOLO para pruebas: los identificadores no existen en ningún servidor. */
export function crearVisitasDePrueba(hoy: string, tecnicoId: string): ItemAgenda[] {
  return [
        {
          id: 'a1111111-1111-4000-8000-000000000001',
          numeroOrden: 'ORD-2026-001',
          fecha: hoy,
          hora: '08:30',
          clienteId: 'c1a2c3d4-0001-4000-8000-000000000001',
          clienteRazonSocial: 'ALICORP S.A.A.',
          proyectoId: 'b1a2c3d4-0001-4000-8000-000000000001',
          sedeNombre: 'PLANTA_CALLAO',
          sedeDireccion: 'Av. Argentina 4793',
          servicioId: 'd1111111-1111-4000-8000-000000000001',
          servicioTipo: 'DESINSECTACION Y DESRATIZACION',
          tipoServicio: 'DRT',
          requiereCertificado: true,
          insumosAutorizados: [
            INSUMOS_CATALOGO_SEMILLA[1].id,
            INSUMOS_CATALOGO_SEMILLA[0].id,
          ],
          dosisReferencial: {
            [INSUMOS_CATALOGO_SEMILLA[1].id]: '1 bloque (20 g) por estación',
            [INSUMOS_CATALOGO_SEMILLA[0].id]: '10 ml por litro de agua',
          },
          equiposAutorizados: [
            EQUIPOS_CATALOGO_SEMILLA[0].id,
            EQUIPOS_CATALOGO_SEMILLA[4].id,
          ],
          tecnicoTitularId: tecnicoId,
          observaciones: 'Ingreso por garita 2 con EPP completo. Revisión de estaciones cebaderas perimetrales.',
          estadoCampo: 'PENDIENTE',
        },
        {
          id: 'a2222222-2222-4000-8000-000000000002',
          numeroOrden: 'ORD-2026-002',
          fecha: hoy,
          hora: '11:15',
          clienteId: 'c1a2c3d4-0002-4000-8000-000000000002',
          clienteRazonSocial: 'GRUPO GLORIA S.A.',
          proyectoId: 'b1a2c3d4-0003-4000-8000-000000000003',
          sedeNombre: 'PLANTA_HUACHIPA',
          sedeDireccion: 'Autopista Ramiro Prialé Km 8.5',
          servicioId: 'd2222222-2222-4000-8000-000000000002',
          servicioTipo: 'DESINFECCION AMBIENTAL',
          tipoServicio: 'DSF',
          requiereCertificado: false,
          insumosAutorizados: [
            INSUMOS_CATALOGO_SEMILLA[5].id,
            INSUMOS_CATALOGO_SEMILLA[6].id,
          ],
          dosisReferencial: {
            [INSUMOS_CATALOGO_SEMILLA[5].id]: '5 ml por litro de agua',
            [INSUMOS_CATALOGO_SEMILLA[6].id]: '5 ml por litro de agua',
          },
          equiposAutorizados: [
            EQUIPOS_CATALOGO_SEMILLA[1].id,
            EQUIPOS_CATALOGO_SEMILLA[5].id,
          ],
          tecnicoTitularId: null, // Decisión C12: Sin titular, disponible para cualquier técnico
          observaciones: 'Visita abierta disponible. Aplicación en áreas de almacenamiento y vestuarios.',
          estadoCampo: 'PENDIENTE',
        },
        {
          id: 'a3333333-3333-4000-8000-000000000003',
          numeroOrden: 'ORD-2026-003',
          fecha: hoy,
          hora: '15:00',
          clienteId: 'c1a2c3d4-0003-4000-8000-000000000003',
          clienteRazonSocial: 'PLAZA VEA / SUPERMERCADOS PERUANOS',
          proyectoId: 'b1a2c3d4-0004-4000-8000-000000000004',
          sedeNombre: 'TIENDA_SAN_BORJA',
          sedeDireccion: 'Av. Javier Prado Este 2050',
          servicioId: 'd3333333-3333-4000-8000-000000000003',
          servicioTipo: 'CONTROL DE ROEDORES (MURINO)',
          tipoServicio: 'DRT',
          requiereCertificado: true,
          insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
          dosisReferencial: {
            [INSUMOS_CATALOGO_SEMILLA[1].id]: '1 bloque (20 g) por estación',
          },
          equiposAutorizados: [
            EQUIPOS_CATALOGO_SEMILLA[4].id,
            EQUIPOS_CATALOGO_SEMILLA[5].id,
          ],
          tecnicoTitularId: 'e9999999-9999-4000-8000-000000000999',
          tecnicoTitularNombre: 'Carlos Paredes',
          observaciones: 'Inspección de lámparas UV y trampas de golpe en trastienda.',
          estadoCampo: 'PENDIENTE',
        },
  ];
}

/** Fuente de agenda para pruebas: sirve las visitas de ejemplo y guarda la copia local en memoria. */
export function crearFuenteDePrueba(
  tecnicoId: string,
  opciones: { servidorCaido?: boolean; visitas?: ItemAgenda[] } = {},
): FuenteAgenda & { copias: Map<string, AgendaResponse> } {
  const copias = new Map<string, AgendaResponse>();
  return {
    copias,
    obtener: async (fecha) => {
      if (opciones.servidorCaido) throw new Error('sin conexión');
      return { fecha, visitas: (opciones.visitas ?? crearVisitasDePrueba(fecha, tecnicoId)) as AgendaResponse['visitas'] };
    },
    cache: {
      guardar: async (usuarioId, agenda) => void copias.set(`${usuarioId}|${agenda.fecha}`, agenda),
      obtener: async (usuarioId, fecha) => copias.get(`${usuarioId}|${fecha}`) ?? null,
    },
  };
}

export { fechaLocalHoy };
