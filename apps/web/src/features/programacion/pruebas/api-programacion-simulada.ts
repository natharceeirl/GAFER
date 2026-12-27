import type { Mock } from 'vitest';
import type { TecnicoProgramable, VisitaProgramacion, VisitaRegistro } from '@gafer/contracts';
import { CLIENTE_ID, SEDE_ID, SERVICIO_ID, sedeEjemplo, servicioEjemplo } from '../../cliente-expediente/pruebas/api-expediente-simulada';

export { CLIENTE_ID, SEDE_ID, SERVICIO_ID };

export const TECNICO_ID = '55555555-5555-4555-8555-555555555555';
export const OTRO_TECNICO_ID = '66666666-6666-4666-8666-666666666666';
export const VISITA_ID = '11111111-1111-4111-8111-111111111111';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

type Fila = Record<string, unknown> & { id: string };

export const clienteApi = (cambios: Partial<Fila> = {}): Fila => ({
  id: CLIENTE_ID,
  razonSocial: 'Kappa Energía S.A.',
  ruc: '20512345678',
  codigoCorto: 'KAPPA',
  estado: 'ACTIVO',
  giroNegocio: 'Energía',
  contactoNombre: 'Rosa Quiroz',
  contactoTelefono: '959 214 380',
  contactoCorreo: 'rquiroz@kappa.pe',
  ...cambios,
});

export const tecnicos: TecnicoProgramable[] = [
  { id: TECNICO_ID, nombreCompleto: 'Juan Perez Gomez' },
  { id: OTRO_TECNICO_ID, nombreCompleto: 'Ana Torres Ruiz' },
];

export function visitaApi(cambios: Partial<VisitaProgramacion> = {}): VisitaProgramacion {
  return {
    id: VISITA_ID,
    fecha: '2026-12-05',
    hora: '08:30',
    clienteId: CLIENTE_ID,
    proyectoId: SEDE_ID,
    servicioId: SERVICIO_ID,
    tecnicoTitularId: TECNICO_ID,
    observaciones: '',
    estadoCampo: 'PENDIENTE',
    clienteRazonSocial: 'Kappa Energía S.A.',
    clienteCodigoCorto: 'KAPPA',
    sedeNombre: 'PLANTA_NORTE',
    servicioTipo: 'DRT',
    tecnicoTitularNombre: 'Juan Perez Gomez',
    editable: true,
    origen: 'PROGRAMADA',
    ...cambios,
  };
}

export interface Respuestas {
  lista?: Response;
  tecnicos?: Response;
  post?: Response | ((registro: VisitaRegistro) => Response | undefined);
  patch?: Response;
  delete?: Response;
}

/**
 * API simulada para la programación (GAF-72): clientes, sedes y servicios de Mantenimiento, técnicos y visitas.
 * Guarda las visitas en memoria y aplica altas, cambios y cancelaciones; una respuesta fijada en `respuestas`
 * reemplaza a la simulada (para probar 400, 409 o 500).
 */
export function simularApiProgramacion(
  fetchMock: Mock,
  inicial: { visitas?: VisitaProgramacion[]; servicios?: Fila[]; clientes?: Fila[]; respuestas?: Respuestas } = {},
) {
  const estado = {
    visitas: inicial.visitas ?? [],
    clientes: inicial.clientes ?? [clienteApi()],
    sedes: [sedeEjemplo()],
    servicios: inicial.servicios ?? [servicioEjemplo()],
  };
  const r = inicial.respuestas ?? {};

  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const direccion = new URL(String(url));
    const ruta = direccion.pathname.replace(/^\/api/, '');
    const metodo = init?.method ?? 'GET';
    const cuerpo = init?.body ? JSON.parse(String(init.body)) : undefined;

    if (metodo === 'GET' && ruta === '/mantenimiento/clientes') return json(200, { total: estado.clientes.length, items: estado.clientes });
    if (metodo === 'GET' && ruta.startsWith('/mantenimiento/proyectos/cliente/')) {
      const clienteId = ruta.split('/').at(-1);
      return json(200, estado.sedes.filter((s) => s.clienteId === clienteId));
    }
    if (metodo === 'GET' && ruta.startsWith('/mantenimiento/servicios-contratados/proyecto/')) {
      const proyectoId = ruta.split('/').at(-1);
      return json(200, estado.servicios.filter((s) => s.proyectoId === proyectoId));
    }
    if (metodo === 'GET' && ruta === '/operaciones/visitas/tecnicos') return r.tecnicos ?? json(200, { tecnicos });
    if (metodo === 'GET' && ruta === '/operaciones/visitas') {
      if (r.lista) return r.lista;
      const desde = direccion.searchParams.get('desde') ?? '';
      const hasta = direccion.searchParams.get('hasta') ?? '9999-12-31';
      const items = estado.visitas.filter((v) => v.fecha >= desde && v.fecha <= hasta);
      return json(200, { total: items.length, items });
    }
    if (metodo === 'POST' && ruta === '/operaciones/visitas') {
      const respuesta = typeof r.post === 'function' ? r.post(cuerpo) : r.post;
      if (respuesta) return respuesta;
      const titular = tecnicos.find((t) => t.id === cuerpo.tecnicoTitularId);
      const creada = visitaApi({
        id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(estado.visitas.length + 1).padStart(12, '0')}`,
        fecha: cuerpo.fecha,
        hora: cuerpo.hora,
        servicioId: cuerpo.servicioId,
        tecnicoTitularId: cuerpo.tecnicoTitularId ?? null,
        tecnicoTitularNombre: titular?.nombreCompleto ?? null,
        observaciones: cuerpo.observaciones ?? '',
      });
      estado.visitas = [...estado.visitas, creada];
      return json(201, creada);
    }
    const id = ruta.split('/').at(-1);
    if (metodo === 'PATCH' && ruta.startsWith('/operaciones/visitas/')) {
      if (r.patch) return r.patch;
      estado.visitas = estado.visitas.map((v) => {
        if (v.id !== id) return v;
        const titularId = cuerpo.tecnicoTitularId === undefined ? v.tecnicoTitularId : cuerpo.tecnicoTitularId;
        return {
          ...v,
          ...cuerpo,
          tecnicoTitularId: titularId,
          tecnicoTitularNombre: tecnicos.find((t) => t.id === titularId)?.nombreCompleto ?? null,
        };
      });
      return json(200, estado.visitas.find((v) => v.id === id));
    }
    if (metodo === 'DELETE' && ruta.startsWith('/operaciones/visitas/')) {
      if (r.delete) return r.delete;
      estado.visitas = estado.visitas.filter((v) => v.id !== id);
      return new Response(null, { status: 204 });
    }
    return json(404, { message: 'No se encontró el registro solicitado.' });
  });
  return estado;
}

/** Llamadas hechas al API con ese método y cuya ruta termina en el sufijo. */
export function llamadasApi(fetchMock: Mock, metodo: string, sufijo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === metodo && new URL(String(url)).pathname.endsWith(sufijo));
}

export function cuerpoDe(llamada: unknown[]): unknown {
  const init = llamada[1] as RequestInit | undefined;
  return init?.body ? JSON.parse(String(init.body)) : undefined;
}
