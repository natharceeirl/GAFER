import { Inject, Injectable } from '@nestjs/common';
import { AlertasResponse } from '@gafer/contracts';
import { ALERTAS_REPOSITORY, AlertasRepository } from '../domain/ports/alertas.repository';
import {
  alertasDeAuraRoja,
  alertasDeCertificados,
  alertasDeClientesSinServicio,
  alertasDeDocumentos,
  anticipacionDelSistema,
  ordenarAlertas,
} from '../domain/alertas';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/** GAF-74: alertas activas del panel, calculadas en cada consulta (no se guardan). */
@Injectable()
export class ObtenerAlertasUseCase {
  constructor(@Inject(ALERTAS_REPOSITORY) private readonly repo: AlertasRepository) {}

  async ejecutar(ahora: Date = new Date()): Promise<AlertasResponse> {
    const hoy = fechaHoyLima(ahora);
    const [parametros, certificados, documentos, clientes, planos] = await Promise.all([
      this.repo.parametrosSistema(),
      this.repo.certificados(),
      this.repo.documentosEnRevision(),
      this.repo.ultimosServicios(),
      this.repo.planosConHistorial(),
    ]);
    const porDefecto = anticipacionDelSistema(parametros);

    return {
      hoy,
      anticipacionCertificadoPorDefecto: porDefecto,
      alertas: ordenarAlertas([
        ...alertasDeAuraRoja(planos),
        ...alertasDeCertificados(certificados, hoy, porDefecto),
        ...alertasDeDocumentos(documentos, ahora),
        ...alertasDeClientesSinServicio(clientes, hoy),
      ]),
    };
  }
}
