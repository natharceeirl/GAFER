import { interpretarFirma } from './firma-imagen';
import { resolverFirmasInforme } from './contenido-informe';
import { proyectarContenidoInforme } from './contenido-informe';
import { registroDesdeServicio } from './contenido-pdf-inspeccion';

describe('proyectarContenidoInforme: formulario configurable (§4.5, §4.12, §13)', () => {
  const vacio = { observaciones: [], recomendaciones: [] };

  it('lleva tipo de infestación, hallazgos por zona y campos personalizados', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {
      tipoInfestacion: 'Roedores',
      hallazgos: ['Excretas frescas'],
      hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
      camposPersonalizados: [{ campoId: 'c1', bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', tipo: 'NUMERO', valor: 4 }],
    });
    const contenido = proyectarContenidoInforme(null, null, {}, [], registro, vacio, null);
    expect(contenido.diagnostico).toMatchObject({ tipoInfestacion: 'Roedores', hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }] });
    expect(contenido.camposPersonalizados).toEqual([{ bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' }]);
  });

  it('el tipo de cebo usa la etiqueta congelada en el snapshot', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_DRT', { tipoCebo: 'PELLETS' });
    const snapshot = { etiquetas: { 'tipos-cebo': { PELLETS: 'Pellet granulado' } } };
    expect(proyectarContenidoInforme(null, null, snapshot, [], registro, vacio, null).drt?.tipoCeboEtiqueta).toBe('Pellet granulado');
    expect(proyectarContenidoInforme(null, null, {}, [], registro, vacio, null).drt?.tipoCeboEtiqueta).toBe('Pellets');
  });

  it('sin campos personalizados no agrega la lista', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', { hallazgos: [] });
    expect(proyectarContenidoInforme(null, null, {}, [], registro, vacio, null)).not.toHaveProperty('camposPersonalizados');
  });
});

describe('firma del cliente en los servicios que no son DRT', () => {
  const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
  const FIRMA = `data:image/png;base64,${PNG.toString('base64')}`;
  const resolver = async (valor: string | null | undefined) => {
    const firma = interpretarFirma(valor);
    return firma?.tipo === 'imagen' ? firma.bytes : null;
  };
  const campo = { accion: 'REGISTRO_SERVICIO_CAMPO', payload: { firma: FIRMA, firmanteNombre: 'Cliente' } };

  it('usa la firma que viaja dentro del registro de campo cuando no hay archivo de firma', async () => {
    const [cliente] = await resolverFirmasInforme('i1', null, campo, false, [], resolver);
    expect(cliente).toMatchObject({ id: 'firma-cliente', bytes: PNG });
  });

  it('no la muestra si el responsable no estuvo disponible', async () => {
    const [cliente] = await resolverFirmasInforme('i1', null, campo, true, [], resolver);
    expect(cliente.bytes).toBeNull();
  });

  it('ignora un valor que no es texto', async () => {
    const roto = { accion: 'REGISTRO_SERVICIO_CAMPO', payload: { firma: { x: 1 } } };
    const [cliente] = await resolverFirmasInforme('i1', null, roto, false, [], resolver);
    expect(cliente.bytes).toBeNull();
  });
});
