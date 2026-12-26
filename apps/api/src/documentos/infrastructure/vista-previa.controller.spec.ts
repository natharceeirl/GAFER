import { ROLES_KEY } from '../../auth/infrastructure/decorators/roles.decorator';
import { VistaPreviaController } from './vista-previa.controller';
import type { SolicitarVistaPreviaUseCase } from '../application/solicitar-vista-previa.usecase';
import type { ConsultarVistaPreviaUseCase } from '../application/consultar-vista-previa.usecase';

const ID = '7f1c2a8e-3b4d-4c5e-9f60-718293a4b5c6';
const SOLICITUD = '0b9d8c7a-6f5e-4d3c-8b2a-1f0e9d8c7b6a';

describe('VistaPreviaController', () => {
  it('solo el Administrador y el Supervisor piden y ven la vista previa (el Técnico recibe 403)', () => {
    for (const metodo of ['solicitar', 'estado', 'pdf'] as const) {
      expect(Reflect.getMetadata(ROLES_KEY, VistaPreviaController.prototype[metodo])).toEqual(['ADMINISTRADOR', 'SUPERVISOR']);
    }
  });

  it('entrega el borrador en línea, sin caché y con un nombre que lo distingue del PDF final', async () => {
    const solicitar = { ejecutar: jest.fn() } as unknown as SolicitarVistaPreviaUseCase;
    const consultar = {
      estado: jest.fn(),
      pdf: jest.fn().mockResolvedValue({ contenido: Buffer.from('%PDF-1.4'), nombreArchivo: 'BORRADOR-REPORTE-sin-numero.pdf' }),
    } as unknown as ConsultarVistaPreviaUseCase;
    const res = { setHeader: jest.fn() };
    const archivo = await new VistaPreviaController(solicitar, consultar).pdf(ID, SOLICITUD, res as never);
    expect(consultar.pdf).toHaveBeenCalledWith(ID, SOLICITUD);
    expect(archivo.getHeaders()).toMatchObject({ type: 'application/pdf', disposition: 'inline; filename="BORRADOR-REPORTE-sin-numero.pdf"' });
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });
});
