import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ContenidoInformeSchema } from '@gafer/contracts';
import { RolesGuard } from '../../auth/infrastructure/guards/roles.guard';
import { ContenidoInformeController } from '../infrastructure/contenido-informe.controller';
import { proyectarContenidoInforme, resolverFirmasInforme } from '../domain/contenido-informe';
import { contenidoDeRegistros, estacionesDesdeActa, insumosDesdeSnapshot } from '../domain/contenido-pdf-inspeccion';
import { interpretarFirma } from '../domain/firma-imagen';
import type { EvidenciaRegistrada } from '../domain/ports/evidencias-inspeccion.port';
import { LeerContenidoInformeUseCase } from './leer-contenido-informe.usecase';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const FIRMA = `data:image/png;base64,${PNG.toString('base64')}`;
const ID_INSPECCION = 'a1111111-1111-4111-8111-111111111111';

function firmaRegistrada(id: string, recibida = true): EvidenciaRegistrada {
  const capturadaEn = '2026-12-18T16:00:00.000Z';
  return {
    id, tipo: 'SIGNATURE', storageKey: `inspections/INS_${ID_INSPECCION}/signatures/${id}.png`,
    capturadaEn, recibidaEn: recibida ? capturadaEn : null,
  };
}

function resolverImagen(leer: (clave: string) => Promise<Buffer | null>) {
  return async (valor: string | null | undefined, _origen: string, permiteClave: (clave: string) => boolean) => {
    const firma = interpretarFirma(valor);
    if (!firma) return null;
    if (firma.tipo === 'imagen') return firma.bytes;
    return permiteClave(firma.clave) ? leer(firma.clave) : null;
  };
}

function contexto() {
  const datos = {
    documentoParaContenido: jest.fn().mockResolvedValue({ inspeccion_id: 'inspeccion-a', firma_cliente: null }),
    cargarContenido: jest.fn(),
    firmasParaContenido: jest.fn(),
    reporteParaContenido: jest.fn().mockResolvedValue(null),
    accionesDelReporte: jest.fn().mockResolvedValue([]),
  };
  const evidencias = { listar: jest.fn().mockResolvedValue([]), marcarRecibidas: jest.fn() };
  const almacen = { obtener: jest.fn().mockResolvedValue(null), guardar: jest.fn() };
  return { datos, evidencias, almacen, lectura: new LeerContenidoInformeUseCase(datos, evidencias, almacen) };
}

describe('Lectura del contenido del informe', () => {
  it.each(['contenido', 'contenidoReporte', 'archivo'] as const)('restringe %s a Administrador y Supervisor', (metodo) => {
    const guardia = new RolesGuard(new Reflector());
    const acceso = (cargo: string) => guardia.canActivate({
      getHandler: () => ContenidoInformeController.prototype[metodo],
      getClass: () => ContenidoInformeController,
      switchToHttp: () => ({ getRequest: () => ({ user: { cargo } }) }),
    } as unknown as ExecutionContext);
    expect(acceso('ADMINISTRADOR')).toBe(true);
    expect(acceso('SUPERVISOR')).toBe(true);
    expect(() => acceso('TECNICO_OPERADOR')).toThrow(ForbiddenException);
  });

  it('responde 404 cuando el documento no tiene inspección', async () => {
    const { datos, lectura } = contexto();
    datos.documentoParaContenido.mockResolvedValue({ inspeccion_id: null, firma_cliente: null });
    await expect(lectura.ejecutar('reporte')).rejects.toMatchObject({
      status: 404, message: 'El documento no tiene una inspección vinculada',
    });
    await expect(lectura.archivo('reporte', 'foto')).rejects.toMatchObject({ status: 404 });
    expect(datos.cargarContenido).not.toHaveBeenCalled();
  });

  describe('de un reporte de roedores', () => {
    const PLANO = {
      planoId: 'plano', nombre: 'Planta baja', puntos: [], cerrado: true, estaciones: [], irradiacion: [],
      resumen: { estaciones: 0, circulos: 0, cuadrados: 0, desde: '2026-12-01', hasta: '2026-12-08', icono: { VERDE: 0, ROJO: 0 }, aura: { SIN_COLOR: 0, VERDE: 0, AMARILLO: 0, NARANJA: 0, ROJO: 0 } },
      imagen: { version: 1, storageKey: 'clave-del-plano', contentType: 'image/png', vigenteDesde: '2026-12-01', ubicaciones: [] },
    };
    const REPORTE = {
      version: 1, proyectoId: 'p', visitaId: 'v', fechaVisita: '2026-12-08', periodo: { desde: '2026-12-01', hasta: '2026-12-08' },
      planos: [PLANO], planosSinRegistro: ['Azotea'],
    };
    const visita = () => {
      const { registro, observaciones } = contenidoDeRegistros(null, null);
      return proyectarContenidoInforme(null, null, {}, [], registro, { ...observaciones, recomendaciones: ['Sellar la puerta'] }, null);
    };

    it('junta las estaciones congeladas con los textos corregidos en el informe de la visita, sin claves internas', async () => {
      const { datos, lectura } = contexto();
      datos.reporteParaContenido.mockResolvedValue({ reporte: REPORTE, inspeccionId: ID_INSPECCION, informeId: 'informe-de-la-visita' });
      datos.cargarContenido.mockResolvedValue({ contenido: visita(), firmas: [] });
      datos.accionesDelReporte.mockResolvedValue([{ recomendacion: 'Sellar la puerta', desde: '2026-11-01', visitas: 2 }]);
      const contenido = await lectura.reporte('reporte');
      expect(datos.cargarContenido).toHaveBeenCalledWith(ID_INSPECCION, null, [], 'informe-de-la-visita');
      expect(datos.accionesDelReporte).toHaveBeenCalledWith('reporte', ID_INSPECCION, ['Sellar la puerta']);
      expect(contenido).toMatchObject({ fechaVisita: '2026-12-08', planosSinRegistro: ['Azotea'], visita: { recomendaciones: ['Sellar la puerta'] } });
      expect(contenido.accionesPendientes).toHaveLength(1);
      expect(JSON.stringify(contenido)).not.toContain('clave-del-plano');
    });

    it('sin inspección en la visita entrega solo las estaciones; si no es un reporte de roedores responde 404', async () => {
      const { datos, lectura } = contexto();
      datos.reporteParaContenido.mockResolvedValueOnce({ reporte: REPORTE, inspeccionId: null, informeId: null });
      await expect(lectura.reporte('reporte')).resolves.toMatchObject({ visita: null, accionesPendientes: [] });
      expect(datos.cargarContenido).not.toHaveBeenCalled();
      await expect(lectura.reporte('informe')).rejects.toMatchObject({ status: 404 });
    });

    it('muestra las fotografías de la inspección de la visita', async () => {
      const { datos, evidencias, almacen, lectura } = contexto();
      datos.documentoParaContenido.mockResolvedValue({ inspeccion_id: null, firma_cliente: null });
      datos.reporteParaContenido.mockResolvedValue({ reporte: REPORTE, inspeccionId: ID_INSPECCION, informeId: null });
      evidencias.listar.mockResolvedValue([{ id: 'foto', tipo: 'PHOTO', storageKey: 'clave-foto', recibidaEn: null }]);
      almacen.obtener.mockResolvedValue(PNG);
      await expect(lectura.archivo('reporte', 'foto')).resolves.toEqual({ bytes: PNG, tipo: 'image/png' });
      expect(evidencias.listar).toHaveBeenCalledWith(ID_INSPECCION);
    });
  });

  it('no toca el almacenamiento si se solicita una evidencia ajena', async () => {
    const { lectura, evidencias, almacen } = contexto();
    await expect(lectura.archivo('informe', 'foto-de-otra-inspeccion')).rejects.toMatchObject({ status: 404 });
    expect(evidencias.listar).toHaveBeenCalledWith('inspeccion-a');
    expect(almacen.obtener).not.toHaveBeenCalled();
  });

  it('entrega solo imágenes y distingue un archivo aún ausente', async () => {
    const { lectura, evidencias, almacen } = contexto();
    evidencias.listar.mockResolvedValue([{ id: 'foto', tipo: 'PHOTO', storageKey: 'clave-de-la-foto', recibidaEn: null }]);
    await expect(lectura.archivo('informe', 'foto')).rejects.toMatchObject({ status: 404 });
    almacen.obtener.mockResolvedValueOnce(Buffer.from('texto'));
    await expect(lectura.archivo('informe', 'foto')).rejects.toMatchObject({ status: 404 });
    almacen.obtener.mockResolvedValueOnce(PNG);
    await expect(lectura.archivo('informe', 'foto')).resolves.toEqual({ bytes: PNG, tipo: 'image/png' });
    expect(evidencias.marcarRecibidas).not.toHaveBeenCalled();
  });

  it('normaliza inspecciones antiguas con registros incompletos', () => {
    const { registro, observaciones } = contenidoDeRegistros(null, null);
    const resultado = proyectarContenidoInforme(null, null, { equipos: 'inválido' }, [], registro, observaciones, null);
    expect(ContenidoInformeSchema.safeParse({ ...resultado, imagenes: [] }).success).toBe(true);
    expect(resultado).toMatchObject({
      servicio: { tipo: null, fecha: null, areaTratadaM2: null },
      personal: [], equipos: [], insumos: [], observaciones: [], drt: null,
      diagnostico: { hallazgos: [], estadoGeneral: null },
    });
  });

  it('proyecta el snapshot y el acta sin DNI, claves ni metadatos de sincronización', async () => {
    const { datos, evidencias, lectura } = contexto();
    const campo = {
      accion: 'REGISTRO_SERVICIO_CAMPO',
      payload: { metodos: ['Aspersión'], firmaTecnico: FIRMA },
    };
    const acta = {
      areaTratadaM2: 120, cebosConsumidos: 0,
      planillaEstaciones: [{ numero: 4, estado: 'CON_CONSUMO', consumoGramos: 10, cantidadReposicion: 8, planoId: 'interno' }],
    };
    const { registro, observaciones } = contenidoDeRegistros(campo, { accion: 'REGISTRO_SERVICIO_DRT', payload: acta });
    const contenido = proyectarContenidoInforme(null, null, {
      personal: [{ nombreCompleto: 'María Paredes', cargo: 'Técnica', dni: '12345678' }],
      insumos: [{ nombreHistorico: 'Cebo congelado', cantidadUtilizada: 0, unidad: 'g', fichaTecnicaKey: 'clave-interna' }],
    }, [], registro, observaciones, acta);
    const firmas = await resolverFirmasInforme(null, null, campo, false, [], resolverImagen(async () => null));
    datos.cargarContenido.mockResolvedValue({ contenido, firmas });
    datos.firmasParaContenido.mockResolvedValue(firmas);
    evidencias.listar.mockResolvedValue([{
      id: 'foto', tipo: 'PHOTO', storageKey: 'clave-foto', capturadaEn: '2026-12-18T16:00:00.000Z', recibidaEn: null,
    }]);
    const respuesta = await lectura.ejecutar('informe');
    expect(respuesta.personal).toEqual([{ nombre: 'María Paredes', cargo: 'Técnica' }]);
    expect(respuesta.insumos[0]).toMatchObject({ nombre: 'Cebo congelado', cantidad: 0, unidad: 'g' });
    expect(respuesta.servicio.areaTratadaM2).toBe(120);
    expect(respuesta.drt).toMatchObject({ cebosConsumidos: 0, estaciones: [{ numero: 4, consumoGramos: 10, repuestoGramos: 8 }] });
    expect(respuesta.imagenes).toMatchObject([{ id: 'foto', pendiente: true }, { id: 'firma-tecnico', pendiente: false }]);
    expect(JSON.stringify(respuesta)).not.toMatch(/dni|12345678|storageKey|clave-|planoId|data:image/i);
    await expect(lectura.archivo('informe', 'firma-tecnico')).resolves.toEqual({ bytes: PNG, tipo: 'image/png' });
  });

  it('muestra solo los datos del producto congelados en el snapshot', () => {
    const snapshot = { insumos: [
      { nombreHistorico: 'Cebo', principioActivo: 'Congelado', registroDigesa: 'RD-1', concentracion: ' 5 % ' },
      { insumoId: 'antiguo', nombreHistorico: 'Sin ficha', registroDigesa: ' ' },
    ] };
    const resultado = proyectarContenidoInforme(null, null, snapshot, [], null, { observaciones: [], recomendaciones: [] }, null);
    expect(resultado.insumos).toMatchObject([
      { nombre: 'Cebo', principioActivo: 'Congelado', registroDigesa: 'RD-1', concentracion: '5 %' },
      { nombre: 'Sin ficha', principioActivo: null, registroDigesa: null, concentracion: null },
    ]);
    expect(insumosDesdeSnapshot(snapshot)).toMatchObject([
      { principioActivo: 'Congelado', registroDigesa: 'RD-1', concentracion: '5 %' },
      { principioActivo: '', registroDigesa: '', concentracion: '' },
    ]);
  });

  it('distingue estaciones homónimas sin asignar un plano a una fila ambigua', () => {
    const acta = { planillaEstaciones: [
      { numero: 1, planoId: 'a' }, { numero: 1, planoId: 'b', zona: 'Pasillo' },
      { numero: 1 }, { numero: 2 },
    ] };
    const registros = [
      { numeroEstacion: 1, planoId: 'a', zona: 'Ingreso' },
      { numeroEstacion: 1, planoId: 'b', zona: 'Patio' },
      { numeroEstacion: 2, planoId: 'b' },
    ];
    expect(estacionesDesdeActa(acta, new Map([['a', 'Planta baja'], ['b', 'Segundo piso']]), registros)).toMatchObject([
      { numero: 1, plano: 'Planta baja', zona: 'Ingreso' },
      { numero: 1, plano: 'Segundo piso', zona: 'Pasillo' },
      { numero: 1, plano: null, zona: null },
      { numero: 2, plano: 'Segundo piso', zona: null },
    ]);
  });

  it('prioriza la firma incrustada, muestra las firmas por su función y conserva solo las demás pendientes', async () => {
    const { datos, evidencias, lectura } = contexto();
    const anterior = firmaRegistrada('anterior');
    const tecnico = firmaRegistrada('tecnico');
    const pendiente = firmaRegistrada('pendiente', false);
    const adjuntos = [anterior, tecnico, pendiente];
    const campo = { accion: 'REGISTRO_SERVICIO_CAMPO', payload: { firmaTecnico: tecnico.storageKey } };
    const leer = jest.fn().mockResolvedValue(PNG);
    const firmas = await resolverFirmasInforme(ID_INSPECCION, FIRMA, campo, false, adjuntos, resolverImagen(leer));
    const contenido = proyectarContenidoInforme(null, null, {}, [], null, { observaciones: [], recomendaciones: [] }, null);
    datos.cargarContenido.mockResolvedValue({ contenido, firmas });
    datos.firmasParaContenido.mockResolvedValue(firmas);
    evidencias.listar.mockResolvedValue(adjuntos);
    expect(leer.mock.calls).toEqual([[tecnico.storageKey]]);
    expect((await lectura.ejecutar('informe')).imagenes).toMatchObject([
      { id: 'firma-cliente', etiqueta: 'Conformidad del cliente', pendiente: false },
      { id: 'firma-tecnico', etiqueta: 'Técnico encargado', pendiente: false },
      { id: 'pendiente', pendiente: true, soloPendiente: true },
    ]);
    await expect(lectura.archivo('informe', 'firma-tecnico')).resolves.toEqual({ bytes: PNG, tipo: 'image/png' });
  });

  it('usa la firma explícita por clave o la última capturada y no lee una clave ajena', async () => {
    const anterior = firmaRegistrada('anterior');
    const ultima = firmaRegistrada('ultima', false);
    const foranea = ultima.storageKey.replace(ID_INSPECCION, 'b1111111-1111-4111-8111-111111111111');
    const leer = jest.fn().mockResolvedValue(null);
    const consultar = (firma: string | null, noDisponible = false) =>
      resolverFirmasInforme(ID_INSPECCION, firma, null, noDisponible, [anterior, ultima], resolverImagen(leer));
    expect((await consultar(anterior.storageKey))[0]).toMatchObject({ evidencia: anterior });
    expect((await consultar(null))[0]).toMatchObject({ evidencia: ultima, bytes: null });
    expect((await consultar(foranea))[0].bytes).toBeNull();
    expect((await consultar(FIRMA, true))[0].bytes).toBeNull();
    expect(leer.mock.calls).toEqual([[anterior.storageKey], [ultima.storageKey]]);
  });
});
