import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { INSUMO_REPOSITORY, InsumoRepository } from '../domain/ports/insumo.repository';
import { FichaTecnicaInsumo, Insumo, PresentacionInsumo, UnidadMedidaInsumo } from '../domain/insumo';
import { mismoProveedor } from '@gafer/contracts';
import { PROVEEDOR_REPOSITORY, ProveedorRepository } from '../domain/ports/proveedor.repository';
import { razonSocialVigente } from '../../shared/proveedor-del-catalogo';

export interface ActualizarInsumoCommand extends FichaTecnicaInsumo {
  id: string;
  nombreComercial?: string;
  principioActivo?: string;
  presentacion?: PresentacionInsumo;
  unidadMedida?: UnidadMedidaInsumo;
  registroDigesa?: string;
  concentracion?: string;
  dosisEstandar?: string;
  fichaTecnicaKey?: string;
  hojaMsdsKey?: string;
  resolucionKey?: string | null;
  proveedor?: string | null;
}

@Injectable()
export class ActualizarInsumoUseCase {
  constructor(
    @Inject(INSUMO_REPOSITORY)
    private readonly insumoRepository: InsumoRepository,
    @Inject(PROVEEDOR_REPOSITORY)
    private readonly proveedores: Pick<ProveedorRepository, 'buscarPorRazonSocial'>,
  ) {}

  async execute(command: ActualizarInsumoCommand): Promise<Insumo> {
    const insumo = await this.insumoRepository.buscarPorId(command.id);
    if (!insumo) {
      throw new NotFoundException(`Insumo con ID ${command.id} no encontrado`);
    }

    if (command.registroDigesa !== undefined) {
      const digesaLimpio = command.registroDigesa.trim();
      if (digesaLimpio !== insumo.registroDigesa) {
        const existing = await this.insumoRepository.buscarPorDigesa(digesaLimpio);
        if (existing && existing.id !== command.id) {
          throw new ConflictException(
            `Ya existe un insumo registrado con el código DIGESA: ${digesaLimpio}`,
          );
        }
      }
    }

    // El stock es la suma de los movimientos leída en la unidad actual: cambiarla reinterpretaría lo ya registrado.
    if (command.unidadMedida !== undefined && command.unidadMedida !== insumo.unidadMedida && (await this.insumoRepository.tieneMovimientos(insumo.id))) {
      throw new ConflictException(
        'No se puede cambiar la unidad de medida: el insumo ya tiene movimientos de inventario. Registre un insumo nuevo con la unidad correcta y desactive este.',
      );
    }

    insumo.actualizar({ ...command, ...(await this.proveedorDe(command.proveedor, insumo.proveedor)) });
    await this.insumoRepository.guardar(insumo);
    return insumo;
  }

  /** El que el insumo ya tenía se conserva aunque hoy esté inactivo; uno distinto debe ser un proveedor activo. */
  private async proveedorDe(nuevo: string | null | undefined, actual: string | null): Promise<{ proveedor?: string | null }> {
    if (nuevo === undefined) return {};
    if (!nuevo?.trim()) return { proveedor: null };
    if (actual && mismoProveedor(nuevo, actual)) return { proveedor: actual };
    return { proveedor: razonSocialVigente(await this.proveedores.buscarPorRazonSocial(nuevo)) };
  }
}
