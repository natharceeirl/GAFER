import type { ReporteRoedores } from '@gafer/contracts';
import type { Kysely } from 'kysely';
import type { GaferDatabase } from '../../../database/types';
import { EvidenciasInspeccionMemory } from '../evidencias-inspeccion.memory';
import { AlmacenPdfMemory } from '../pdf.memory';
import { KyselyDocumentoPdfDatos } from './kysely-documento-pdf-datos';

const documento = {
  id: 'documento', tipo: 'INFORME', codigo: 'GAFER-001', estado: 'APROBADO', inspeccion_id: 'inspeccion',
};
const fecha = '2026-12-27';

function crearDatos(filas: Record<string, Array<Record<string, unknown>>>, reporte?: ReporteRoedores) {
  const db = {
    selectFrom(tabla: string) {
      let resultado = filas[tabla] ?? [];
      return {
        innerJoin() { return this; },
        select() { return this; },
        selectAll() { return this; },
        orderBy() { return this; },
        limit() { return this; },
        where(columna: string, _operador: string, valor: unknown) {
          if (columna === 'accion') resultado = resultado.filter((fila) => fila.accion === valor);
          return this;
        },
        async execute() { return resultado; },
        async executeTakeFirst() { return resultado[0]; },
      };
    },
  } as unknown as Kysely<GaferDatabase>;
  const almacen = new AlmacenPdfMemory();
  const datos = new KyselyDocumentoPdfDatos(db, almacen, new EvidenciasInspeccionMemory(), {
    guardar: jest.fn(),
    buscar: async () => reporte ?? null,
  });
  return { datos, almacen };
}

describe('KyselyDocumentoPdfDatos', () => {
  it('conserva las áreas del contrato en null en el contenido del informe', async () => {
    const { datos } = crearDatos({
      inspecciones: [{ servicio_id: 'servicio', codigo_inspeccion: 'INSP-001', fecha_ejecucion: fecha }],
      servicios_contratados: [{ tipo_servicio: 'DRT', area_total_m2: null, area_tratar_m2: null }],
    });

    const { contenido } = await datos.cargarContenido('inspeccion', null, []);
    expect(contenido.servicio).toMatchObject({
      tipo: 'DRT',
      areaTotalM2: null,
      areaTratadaM2: null,
      areaSegunContrato: false,
    });
  });

  it('prioriza las fotos de estaciones dañadas o críticas antes de limitar el reporte a 12', async () => {
    const evidencias = Array.from({ length: 14 }, (_, indice) => ({
      id: `foto-${indice}`,
      storage_key: `fotos/${indice}.jpg`,
      capturada_en: new Date(Date.UTC(2026, 11, 27, 12, indice)),
    }));
    const { datos, almacen } = crearDatos({
      'documentos as d': [{ ...documento, tipo: 'REPORTE', inspeccion_id: null }],
      inspecciones_evidencias: evidencias,
      inspecciones_auditoria: [
        { accion: 'REGISTRO_SERVICIO_CAMPO', payload_nuevo: { fotos: [{ id: 'foto-13', descripcion: 'Estación crítica' }] } },
        { accion: 'REGISTRO_SERVICIO_DRT', payload_nuevo: { fotos: [{ id: 'foto-12', descripcion: 'Estación dañada' }] } },
      ],
    }, {
      version: 1, proyectoId: 'proyecto', visitaId: 'visita', fechaVisita: fecha, inspeccionId: 'inspeccion',
      periodo: { desde: fecha, hasta: fecha }, planos: [], planosSinRegistro: [],
    });
    await Promise.all(evidencias.map(({ storage_key }, indice) => almacen.guardar(storage_key, Buffer.from([0xff, 0xd8, 0xff, indice]))));

    const pdf = await datos.cargar(documento.id);

    expect(pdf?.fotosRegistradas).toBe(14);
    expect(pdf?.fotos.map(({ imagen }) => imagen[3])).toEqual([12, 13, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it.each([true, false])('entrega los datos para el resumen de la licencia solo si se incluye (%s)', async (incluirLicenciaSanitaria) => {
    const numero = 'RS-001';
    const clave = 'empresa/licencia.pdf';
    const { datos } = crearDatos({
      'documentos as d': [documento],
      configuracion_sistema: [{ resolucion_sanitaria: numero, parametros: { empresa: { resolucionSanitariaKey: clave } } }],
      documentos_seleccion_pdf: [{ anexos_excluidos: { incluirLicenciaSanitaria }, fotos: null }],
    });

    const pdf = await datos.cargar(documento.id);

    // El renderizador omite la fila si faltan ambos datos, por lo que no muestra «Archivo no configurado».
    expect(pdf).toMatchObject({
      empresa: { resolucionSanitaria: incluirLicenciaSanitaria ? numero : null },
      anexos: { resolucionSanitariaKey: incluirLicenciaSanitaria ? clave : null },
    });
  });
});
