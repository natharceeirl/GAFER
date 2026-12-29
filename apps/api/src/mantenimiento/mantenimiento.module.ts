import { Module } from '@nestjs/common';
import { StorageModule } from '../shared/infrastructure/storage/storage.module';
import { MantenimientoController } from './infrastructure/mantenimiento.controller';

// Use Cases - Creación
import { RegistrarClienteUseCase } from './application/registrar-cliente.usecase';
import { RegistrarProyectoUseCase } from './application/registrar-proyecto.usecase';
import { RegistrarServicioContratadoUseCase } from './application/registrar-servicio-contratado.usecase';
import { RegistrarInsumoUseCase } from './application/registrar-insumo.usecase';
import { RegistrarEquipoUseCase } from './application/registrar-equipo.usecase';
import { RegistrarPersonalUseCase } from './application/registrar-personal.usecase';

// Use Cases - Ciclo de Vida y Actualización
import { ActualizarClienteUseCase } from './application/actualizar-cliente.usecase';
import { DesactivarClienteUseCase } from './application/desactivar-cliente.usecase';
import { ActivarClienteUseCase } from './application/activar-cliente.usecase';
import { ActualizarProyectoUseCase } from './application/actualizar-proyecto.usecase';
import { ActivarProyectoUseCase } from './application/activar-proyecto.usecase';
import { DesactivarProyectoUseCase } from './application/desactivar-proyecto.usecase';
import { ActualizarServicioContratadoUseCase } from './application/actualizar-servicio-contratado.usecase';
import { ActivarServicioContratadoUseCase } from './application/activar-servicio-contratado.usecase';
import { DesactivarServicioContratadoUseCase } from './application/desactivar-servicio-contratado.usecase';
import { CambiarEstadoTrabajoServicioUseCase } from './application/cambiar-estado-trabajo-servicio.usecase';
import { ActualizarInsumoUseCase } from './application/actualizar-insumo.usecase';
import { DesactivarInsumoUseCase } from './application/desactivar-insumo.usecase';
import { ActivarInsumoUseCase } from './application/activar-insumo.usecase';
import { ActualizarEquipoUseCase } from './application/actualizar-equipo.usecase';
import { ActualizarEstadoEquipoUseCase } from './application/actualizar-estado-equipo.usecase';
import { ActualizarPersonalUseCase } from './application/actualizar-personal.usecase';
import { DesactivarPersonalUseCase } from './application/desactivar-personal.usecase';
import { ActivarPersonalUseCase } from './application/activar-personal.usecase';
import { AsignarClavePersonalUseCase } from './application/asignar-clave-personal.usecase';


// Ports
import { CLIENTE_REPOSITORY } from './domain/ports/cliente.repository';
import { PROYECTO_REPOSITORY } from './domain/ports/proyecto.repository';
import { SERVICIO_CONTRATADO_REPOSITORY } from './domain/ports/servicio-contratado.repository';
import { INSUMO_REPOSITORY } from './domain/ports/insumo.repository';
import { EQUIPO_REPOSITORY } from './domain/ports/equipo.repository';
import { PERSONAL_REPOSITORY } from './domain/ports/personal.repository';
import { CATALOGO_TEXTO_REPOSITORY } from './domain/ports/catalogo-texto.repository';
import { CONFIGURACION_REPOSITORY } from './domain/ports/configuracion.repository';

// Use Cases - Catálogos de Texto, Configuración y Auditoría
import { ListarCatalogosTextoUseCase } from './application/listar-catalogos-texto.usecase';
import { ObtenerCatalogoTextoUseCase } from './application/obtener-catalogo-texto.usecase';
import { ActualizarCatalogoTextoUseCase } from './application/actualizar-catalogo-texto.usecase';
import { AgregarItemCatalogoTextoUseCase } from './application/agregar-item-catalogo-texto.usecase';
import { ObtenerConfiguracionUseCase } from './application/obtener-configuracion.usecase';
import { ActualizarConfiguracionUseCase } from './application/actualizar-configuracion.usecase';
import { ConsultarAuditoriaUseCase } from './application/consultar-auditoria.usecase';

// Adapters
import { KyselyClienteRepository } from './infrastructure/adapters/kysely-cliente.repository';
import { KyselyProyectoRepository } from './infrastructure/adapters/kysely-proyecto.repository';
import { KyselyServicioContratadoRepository } from './infrastructure/adapters/kysely-servicio-contratado.repository';
import { KyselyInsumoRepository } from './infrastructure/adapters/kysely-insumo.repository';
import { KyselyEquipoRepository } from './infrastructure/adapters/kysely-equipo.repository';
import { KyselyPersonalRepository } from './infrastructure/adapters/kysely-personal.repository';
import { KyselyCatalogoTextoRepository } from './infrastructure/adapters/kysely-catalogo-texto.repository';
import { KyselyCatalogoEtiquetasRepository } from './infrastructure/adapters/kysely-catalogo-etiquetas.repository';
import { KyselyCampoPersonalizadoRepository } from './infrastructure/adapters/kysely-campo-personalizado.repository';
import { CATALOGO_ETIQUETAS_REPOSITORY } from './domain/ports/catalogo-etiquetas.repository';
import { CAMPO_PERSONALIZADO_REPOSITORY } from './domain/ports/campo-personalizado.repository';
import { FormularioConfigurableController } from './infrastructure/formulario-configurable.controller';
import { ProveedoresController } from './infrastructure/proveedores.controller';
import { ProveedoresUseCase } from './application/proveedores.usecase';
import { PROVEEDOR_REPOSITORY } from './domain/ports/proveedor.repository';
import { KyselyProveedorRepository } from './infrastructure/adapters/kysely-proveedor.repository';
import { ActualizarVinculosCatalogoTextoUseCase } from './application/actualizar-vinculos-catalogo-texto.usecase';
import { ActualizarCatalogoEtiquetasUseCase, ListarCatalogosEtiquetasUseCase } from './application/catalogos-etiquetas.usecases';
import { CatalogosPersonalizadosUseCase } from './application/catalogos-personalizados.usecase';
import {
  ActualizarCampoPersonalizadoUseCase,
  ListarCamposPersonalizadosUseCase,
  RegistrarCampoPersonalizadoUseCase,
} from './application/campos-personalizados.usecases';
import { KyselyConfiguracionRepository } from './infrastructure/adapters/kysely-configuracion.repository';
import { AuthModule } from '../auth/auth.module';
import { AutorizarEvidenciaUseCase } from './application/autorizar-evidencia.usecase';
import { ConfirmarEvidenciaUseCase } from './application/confirmar-evidencia.usecase';
import { INSPECCION_EVIDENCIA_PORT } from './domain/ports/inspeccion-evidencia.port';
import { KyselyInspeccionEvidencia } from './infrastructure/adapters/kysely-inspeccion-evidencia';

@Module({
  imports: [StorageModule, AuthModule],
  controllers: [MantenimientoController, FormularioConfigurableController, ProveedoresController],
  providers: [
    // Formulario de campo configurable (§4, §7.7, §13)
    ActualizarVinculosCatalogoTextoUseCase,
    ListarCatalogosEtiquetasUseCase,
    ActualizarCatalogoEtiquetasUseCase,
    CatalogosPersonalizadosUseCase,
    ListarCamposPersonalizadosUseCase,
    RegistrarCampoPersonalizadoUseCase,
    ActualizarCampoPersonalizadoUseCase,
    { provide: CATALOGO_ETIQUETAS_REPOSITORY, useClass: KyselyCatalogoEtiquetasRepository },
    { provide: CAMPO_PERSONALIZADO_REPOSITORY, useClass: KyselyCampoPersonalizadoRepository },
    // Casos de Uso
    RegistrarClienteUseCase,
    ActualizarClienteUseCase,
    DesactivarClienteUseCase,
    ActivarClienteUseCase,
    RegistrarProyectoUseCase,
    ActualizarProyectoUseCase,
    ActivarProyectoUseCase,
    DesactivarProyectoUseCase,
    RegistrarServicioContratadoUseCase,
    ActualizarServicioContratadoUseCase,
    ActivarServicioContratadoUseCase,
    DesactivarServicioContratadoUseCase,
    CambiarEstadoTrabajoServicioUseCase,
    RegistrarInsumoUseCase,
    ActualizarInsumoUseCase,
    DesactivarInsumoUseCase,
    ActivarInsumoUseCase,
    RegistrarEquipoUseCase,
    ActualizarEquipoUseCase,
    ActualizarEstadoEquipoUseCase,
    ProveedoresUseCase,
    RegistrarPersonalUseCase,
    ActualizarPersonalUseCase,
    DesactivarPersonalUseCase,
    ActivarPersonalUseCase,
    AsignarClavePersonalUseCase,


    // Casos de Uso - Catálogos de Texto, Configuración y Auditoría
    ListarCatalogosTextoUseCase,
    ObtenerCatalogoTextoUseCase,
    ActualizarCatalogoTextoUseCase,
    AgregarItemCatalogoTextoUseCase,
    ObtenerConfiguracionUseCase,
    ActualizarConfiguracionUseCase,
    ConsultarAuditoriaUseCase,
    AutorizarEvidenciaUseCase,
    // GAF-39: el teléfono confirma la llegada de una foto o firma (el servidor lo comprueba en el almacenamiento).
    ConfirmarEvidenciaUseCase,

    // Adaptadores Kysely enlazados a sus Puertos
    { provide: CLIENTE_REPOSITORY, useClass: KyselyClienteRepository },
    { provide: PROYECTO_REPOSITORY, useClass: KyselyProyectoRepository },
    {
      provide: SERVICIO_CONTRATADO_REPOSITORY,
      useClass: KyselyServicioContratadoRepository,
    },
    { provide: INSUMO_REPOSITORY, useClass: KyselyInsumoRepository },
    { provide: EQUIPO_REPOSITORY, useClass: KyselyEquipoRepository },
    { provide: PROVEEDOR_REPOSITORY, useClass: KyselyProveedorRepository },
    { provide: PERSONAL_REPOSITORY, useClass: KyselyPersonalRepository },
    { provide: CATALOGO_TEXTO_REPOSITORY, useClass: KyselyCatalogoTextoRepository },
    { provide: CONFIGURACION_REPOSITORY, useClass: KyselyConfiguracionRepository },
    // Inspección dueña de cada foto o firma: decide qué evidencias sube o lee un técnico.
    { provide: INSPECCION_EVIDENCIA_PORT, useClass: KyselyInspeccionEvidencia },
  ],
  exports: [
    CATALOGO_ETIQUETAS_REPOSITORY,
    RegistrarClienteUseCase,
    ActualizarClienteUseCase,
    DesactivarClienteUseCase,
    ActivarClienteUseCase,
    RegistrarProyectoUseCase,
    ActualizarProyectoUseCase,
    ActivarProyectoUseCase,
    DesactivarProyectoUseCase,
    RegistrarServicioContratadoUseCase,
    ActualizarServicioContratadoUseCase,
    ActivarServicioContratadoUseCase,
    DesactivarServicioContratadoUseCase,
    RegistrarInsumoUseCase,
    ActualizarInsumoUseCase,
    DesactivarInsumoUseCase,
    ActivarInsumoUseCase,
    RegistrarEquipoUseCase,
    ActualizarEquipoUseCase,
    ActualizarEstadoEquipoUseCase,
    RegistrarPersonalUseCase,
    ActualizarPersonalUseCase,
    DesactivarPersonalUseCase,
    ActivarPersonalUseCase,
    ListarCatalogosTextoUseCase,
    ObtenerCatalogoTextoUseCase,
    ActualizarCatalogoTextoUseCase,
    AgregarItemCatalogoTextoUseCase,
    ObtenerConfiguracionUseCase,
    ActualizarConfiguracionUseCase,
    ConsultarAuditoriaUseCase,
    CLIENTE_REPOSITORY,
    PROYECTO_REPOSITORY,
    SERVICIO_CONTRATADO_REPOSITORY,
    INSUMO_REPOSITORY,
    EQUIPO_REPOSITORY,
    PERSONAL_REPOSITORY,
    CATALOGO_TEXTO_REPOSITORY,
    CONFIGURACION_REPOSITORY,
  ],
})
export class MantenimientoModule {}
