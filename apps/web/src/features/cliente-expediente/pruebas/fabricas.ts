import type { ClienteFila } from '../model/cliente-fila';

/** Cliente de ejemplo para las pruebas: datos neutros, sin relación con clientes reales. */
export function clienteDePrueba(cambios: Partial<ClienteFila> = {}): ClienteFila {
  return {
    id: 'c1',
    codigoCorto: 'DEMO',
    razonSocial: 'Empresa Demo S.A.C.',
    ruc: '20000000001',
    giro: 'Alimentos',
    direccionFiscal: 'Av. Principal 100',
    contacto: { nombre: 'Contacto Demo', cargo: 'Jefe de Planta', telefono: '900 000 001', correo: 'contacto@demo.pe' },
    ultimoServicio: null,
    proximoVencimiento: null,
    anticipacionAlertaDias: 30,
    estado: 'ACTIVO',
    ...cambios,
  };
}
