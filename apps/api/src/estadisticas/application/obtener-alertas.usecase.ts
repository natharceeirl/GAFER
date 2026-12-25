import { Inject, Injectable, Optional } from '@nestjs/common';
import { AlertasResponse } from '@gafer/contracts';
import { ALERTAS_REPOSITORY, AlertasRepository } from '../domain/ports/alertas.repository';
import {
  alertasDeAuraRoja,
  alertasDeCertificados,
  alertasDeClientesSinServicio,
  alertasDeCorrecciones,
  alertasDeDocumentos,
  alertasDeMantenimientoEquipos,
  anticipacionDelSistema,
  ordenarAlertas,
} from '../domain/alertas';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import { alertasDeInventario } from '../domain/alertas-inventario';
import { INVENTARIO_ALERTAS, InventarioAlertasPort } from '../domain/ports/inventario-alertas.port';

/** GAF-74: alertas activas del panel, calculadas en cada consulta (no se guardan). */
@Injectable()
export class ObtenerAlertasUseCase {
  constructor(
    @Inject(ALERTAS_REPOSITORY) private readonly repo: AlertasRepository,
    // GAF-79: stock bajo y consumos sin conversión, del módulo de Inventario.
    @Optional() @Inject(INVENTARIO_ALERTAS) private readonly inventario?: InventarioAlertasPort,
  ) {}

  async ejecutar(ahora: Date = new Date()): Promise<AlertasResponse> {
    const hoy = fechaHoyLima(ahora);
    const [parametros, certificados, documentos, correcciones, clientes, planos, equipos, inventario] = await Promise.all([
      this.repo.parametrosSistema(),
      this.repo.certificados(),
      this.repo.documentosEnRevision(),
      this.repo.solicitudesCorreccion(),
      this.repo.ultimosServicios(),
      this.repo.planosConHistorial(),
      this.repo.equiposConMantenimiento(),
      this.inventario ? this.inventario.alertas() : Promise.resolve({ total: 0, items: [] }),
    ]);
    const porDefecto = anticipacionDelSistema(parametros);

    return {
      hoy,
      anticipacionCertificadoPorDefecto: porDefecto,
      alertas: ordenarAlertas([
        ...alertasDeAuraRoja(planos),
        ...alertasDeCertificados(certificados, hoy, porDefecto),
        ...alertasDeDocumentos(documentos, ahora),
        ...alertasDeCorrecciones(correcciones),
        ...alertasDeClientesSinServicio(clientes, hoy),
        // Spec §7.5: mantenimiento programado, con la misma anticipación del sistema que los certificados.
        ...alertasDeMantenimientoEquipos(equipos, hoy, porDefecto),
        ...alertasDeInventario(inventario.items, hoy),
      ]),
    };
  }
}
