/**
 * GAFER Mobile — BorradorRepository
 * Repositorio SQLite para persistencia durable de borradores de inspección en campo.
 * Cumple con la regla 2.4: "Durable before visible" (Guía Rev 2 §2.4, §5.1).
 */

import {
  ActaServicioDrt,
  ActaServicioDrtBorrador,
  ActaServicioDrtSchema,
  OperacionSync,
  OperacionSyncSchema,
  CerrarInspeccion,
} from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { promoverFotosDeBorrador } from './archivos-local.repository';
import { generarUuid } from '../../../shared/utils/uuid';
import { BorradorInspeccion, MetadataBorrador } from './use-borrador-store';
import {
  fusionarActasColaborativas,
  verificarBloqueoInspeccion,
} from './trabajo-colaborativo';
import { construirPayloadEstacionSync, restaurarCamposMapa, sinCeboNoAplicado } from './estaciones-drt';
import {
  aCerrarInspeccionPayload,
  AVISO_INSUMOS_NO_REGISTRADOS,
  cerrarFormulario,
  datosCierreConIdsDelServidor,
  ConfigServicioBorrador,
  FormularioCampo,
} from './formulario-campo';

interface GuardadoPorBorrador {
  tecnicoId?: string;
  nombre?: string;
  cargo?: string;
}

interface DatosBorradorJson {
  datosDrt?: ActaServicioDrtBorrador;
  datosCampo?: FormularioCampo;
  configServicio?: ConfigServicioBorrador;
  guardadoPor?: GuardadoPorBorrador;
  /** Último paso del acta DRT que el técnico visitó (1..N); sin el dato (borradores viejos) se abre en el paso 1. */
  pasoActual?: number;
  /** Clave del último paso visitado ('fotos', 'conformidad'...): manda sobre el número si la numeración cambió. */
  pasoActualClave?: string;
  /** Claves de los pasos que el técnico ya abrió, para que al continuar no figuren "Sin revisar" (sin el dato: borrador viejo). */
  pasosVisitados?: string[];
}

function idsDeFotos(fotos: readonly { id: string }[] | undefined): string[] {
  return (fotos ?? []).map((f) => f.id);
}

function leerPasoActual(valor: unknown): number | undefined {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 ? valor : undefined;
}

function leerPasosVisitados(valor: unknown): string[] | undefined {
  if (!Array.isArray(valor)) return undefined;
  return valor.filter((c): c is string => typeof c === 'string' && c.length > 0);
}

function parsearDatosJson(raw: string | null): DatosBorradorJson {
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    if (
      'datosDrt' in parsed ||
      'datosCampo' in parsed ||
      'configServicio' in parsed ||
      'pasoActual' in parsed ||
      'pasoActualClave' in parsed ||
      'pasosVisitados' in parsed ||
      ('guardadoPor' in parsed && !('planillaEstaciones' in parsed) && !('actividad' in parsed))
    ) {
      return {
        datosDrt: parsed.datosDrt as ActaServicioDrtBorrador | undefined,
        datosCampo: parsed.datosCampo as FormularioCampo | undefined,
        configServicio: parsed.configServicio as ConfigServicioBorrador | undefined,
        guardadoPor: parsed.guardadoPor as GuardadoPorBorrador | undefined,
        pasoActual: leerPasoActual(parsed.pasoActual),
        pasoActualClave:
          typeof parsed.pasoActualClave === 'string' && parsed.pasoActualClave ? parsed.pasoActualClave : undefined,
        pasosVisitados: leerPasosVisitados(parsed.pasosVisitados),
      };
    }

    // Retrocompatibilidad con filas guardadas sin envoltorio compuesto.
    if (parsed.planillaEstaciones || parsed.actividad) {
      const { guardadoPor, ...restoDrt } = parsed as ActaServicioDrtBorrador & {
        guardadoPor?: GuardadoPorBorrador;
      };
      return {
        datosDrt: restoDrt as ActaServicioDrtBorrador,
        guardadoPor,
      };
    }
    if (parsed.insumos || parsed.metodos || parsed.clienteRazon) {
      return { datosCampo: parsed as FormularioCampo };
    }

    return {};
  } catch {
    return {};
  }
}

interface FilaBorradorDb {
  servicio_id: string;
  usuario_id: string | null;
  cliente_razon_social: string | null;
  sede_nombre: string | null;
  numero_orden: string | null;
  servicio_tipo: string | null;
  observaciones: string;
  datos_json: string | null;
  actualizado_en: string;
  server_version: number;
  sync_status: string;
}

export class BorradorRepository {
  constructor(private readonly db?: SqliteDatabasePort) {}

  private getDb(): SqliteDatabasePort {
    return this.db ?? obtenerBaseDeDatos();
  }

  private mapearFilaABorrador(fila: FilaBorradorDb): BorradorInspeccion {
    const {
      datosDrt,
      datosCampo,
      configServicio,
      guardadoPor: guardadoPorInfo,
      pasoActual,
      pasoActualClave,
      pasosVisitados,
    } = parsearDatosJson(fila.datos_json);

    const bloqueo = verificarBloqueoInspeccion({
      ...datosDrt,
      syncStatus: fila.sync_status,
    });
    const estaBloqueada = bloqueo.bloqueada;

    return {
      servicioId: fila.servicio_id,
      usuarioId: fila.usuario_id || undefined,
      clienteRazonSocial: fila.cliente_razon_social ?? undefined,
      sedeNombre: fila.sede_nombre ?? undefined,
      numeroOrden: fila.numero_orden ?? undefined,
      servicioTipo: fila.servicio_tipo ?? undefined,
      observaciones: fila.observaciones ?? '',
      configServicio,
      pasoActual,
      pasoActualClave,
      ...(pasosVisitados ? { pasosVisitados } : {}),
      datosDrt,
      datosCampo,
      actualizadoEn: fila.actualizado_en,
      guardadoPor:
        guardadoPorInfo ||
        (datosDrt
          ? {
              nombre: datosDrt.actualizadoPor || datosDrt.firmas?.personalResponsableNombre,
              cargo: datosDrt.firmas?.personalResponsableCargo,
            }
          : undefined),
      bloqueada: estaBloqueada,
      motivoBloqueo: estaBloqueada
        ? (bloqueo.motivo ??
          'La inspección está cerrada y no acepta más sincronizaciones ni modificaciones de campo (Sección 8.2)')
        : undefined,
      syncStatus: fila.sync_status,
    };
  }

  /**
   * Abre el borrador de un servicio para un técnico de forma idempotente y devuelve lo que quedó en disco.
   *
   * La clave primaria compuesta `(servicio_id, usuario_id)` aísla por completo a cada técnico
   * en un celular compartido: abrir la misma visita o sede de contingencia nunca roba ni expone
   * observaciones ni `datos_json` de otro técnico.
   *
   * - Si no existe para `(servicioId, usuarioId)`, lo crea con `observacionesIniciales`.
   * - Si ya existe para el mismo técnico, solo refresca la cabecera (cliente, sede, orden y tipo).
   *   Las observaciones y los datos del formulario NO se tocan.
   * - Si ya existe y está bloqueado (`LOCKED`/`CLOSED`), se devuelve intacto sin modificarlo.
   *
   * La metadata vacía no pisa la cabecera guardada (COALESCE).
   */
  async guardar(
    servicioId: string,
    metadata?: MetadataBorrador,
    observacionesIniciales = '',
  ): Promise<BorradorInspeccion> {
    const db = this.getDb();
    const ahora = new Date().toISOString();
    const usuarioId = metadata?.usuarioId ?? '';

    return db.withExclusiveTransactionAsync(async (tx) => {
      const filaExistente = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, usuarioId],
      );
      if (filaExistente) {
        const borradorExistente = this.mapearFilaABorrador(filaExistente);
        if (borradorExistente.bloqueada) {
          return borradorExistente;
        }
      }

      await tx.runAsync(
        `INSERT INTO borradores_inspeccion (
          servicio_id,
          usuario_id,
          cliente_razon_social,
          sede_nombre,
          numero_orden,
          servicio_tipo,
          observaciones,
          actualizado_en,
          server_version,
          sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING_SYNC')
        ON CONFLICT(servicio_id, usuario_id) DO UPDATE SET
          cliente_razon_social = COALESCE(excluded.cliente_razon_social, borradores_inspeccion.cliente_razon_social),
          sede_nombre = COALESCE(excluded.sede_nombre, borradores_inspeccion.sede_nombre),
          numero_orden = COALESCE(excluded.numero_orden, borradores_inspeccion.numero_orden),
          servicio_tipo = COALESCE(excluded.servicio_tipo, borradores_inspeccion.servicio_tipo),
          actualizado_en = excluded.actualizado_en
        WHERE borradores_inspeccion.sync_status NOT IN ('LOCKED', 'CLOSED');`,
        [
          servicioId,
          usuarioId,
          metadata?.clienteRazonSocial ?? null,
          metadata?.sedeNombre ?? null,
          metadata?.numeroOrden ?? null,
          metadata?.servicioTipo ?? null,
          observacionesIniciales,
          ahora,
        ],
      );

      if (metadata?.configServicio !== undefined) {
        const previa = await tx.getFirstAsync<{ datos_json: string | null }>(
          `SELECT datos_json FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
          [servicioId, usuarioId],
        );
        const combinado = parsearDatosJson(previa?.datos_json ?? null);
        // Un borrador anterior sin `proyectoId` lo recibe al reiniciar la atención; lo demás no se pisa.
        const faltaProyecto = Boolean(combinado.configServicio && !combinado.configServicio.proyectoId && metadata.configServicio.proyectoId);
        if (!combinado.configServicio || faltaProyecto) {
          combinado.configServicio = combinado.configServicio
            ? { ...combinado.configServicio, proyectoId: metadata.configServicio.proyectoId }
            : metadata.configServicio;
          await tx.runAsync(
            `UPDATE borradores_inspeccion SET datos_json = ? WHERE servicio_id = ? AND usuario_id = ?;`,
            [JSON.stringify(combinado), servicioId, usuarioId],
          );
        }
      }

      const fila = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, usuarioId],
      );
      if (!fila) {
        throw new Error(`No se pudo guardar el borrador del servicio ${servicioId}`);
      }
      return this.mapearFilaABorrador(fila);
    });
  }

  /**
   * Recuerda el último paso del acta DRT visitado, para que "Continuar servicio" reabra ahí. No toca `actualizado_en`
   * ni los datos del formulario; un borrador bloqueado o inexistente no se modifica.
   */
  async guardarPasoActual(servicioId: string, paso: number, usuarioId?: string, clave?: string): Promise<void> {
    const propietario = usuarioId ?? '';
    await this.getDb().withExclusiveTransactionAsync(async (tx) => {
      const fila = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, propietario],
      );
      if (!fila || this.mapearFilaABorrador(fila).bloqueada) return;
      const combinado = parsearDatosJson(fila.datos_json);
      const visitados = combinado.pasosVisitados ?? [];
      const nuevoVisitado = clave !== undefined && !visitados.includes(clave);
      if (combinado.pasoActual === paso && combinado.pasoActualClave === clave && !nuevoVisitado) return;
      combinado.pasoActual = paso;
      combinado.pasoActualClave = clave;
      if (nuevoVisitado) combinado.pasosVisitados = [...visitados, clave];
      await tx.runAsync(
        `UPDATE borradores_inspeccion SET datos_json = ? WHERE servicio_id = ? AND usuario_id = ?;`,
        [JSON.stringify(combinado), servicioId, propietario],
      );
    });
  }

  /**
   * Guarda de forma durable el formulario completo del Acta de Servicio DRT (§2.4, §8.2).
   * Registra técnico, fecha y hora de actualización, y preserva `datosCampo` y `configServicio`
   * coexistentes para el mismo `(servicio_id, usuario_id)`.
   */
  async guardarDrt(
    acta: ActaServicioDrtBorrador,
    metadata?: MetadataBorrador,
  ): Promise<BorradorInspeccion> {
    const ahora = new Date().toISOString();
    const guardadoPor: GuardadoPorBorrador = {
      tecnicoId: metadata?.tecnicoId ?? metadata?.usuarioId,
      nombre: metadata?.tecnicoNombre ?? acta.actualizadoPor ?? acta.firmas?.personalResponsableNombre,
      cargo: metadata?.tecnicoCargo ?? acta.firmas?.personalResponsableCargo,
    };
    // Autoría del último guardado para la fusión LWW entre técnicos (§8.2, GAF-37).
    const actaConMetadata: ActaServicioDrtBorrador = {
      ...acta,
      actualizadoEn: ahora,
      actualizadoPor:
        metadata?.tecnicoNombre ?? acta.actualizadoPor ?? acta.firmas?.personalResponsableNombre,
    };

    return this.guardarFormulario({
      servicioId: acta.servicioId,
      usuarioId: metadata?.usuarioId,
      clienteRazonSocial: metadata?.clienteRazonSocial ?? acta.clienteRazonSocial,
      sedeNombre: metadata?.sedeNombre ?? acta.sedeDireccion,
      numeroOrden: metadata?.numeroOrden,
      servicioTipo: metadata?.servicioTipo ?? 'DESRATIZACION_DRT',
      observaciones: acta.resultadosRecomendaciones || '',
      datosDrt: actaConMetadata,
      configServicio: metadata?.configServicio,
      guardadoPor,
      bloquear: Boolean(acta.cerradaEnRevision),
    });
  }

  /**
   * Bloquea localmente un borrador (o todos los borradores del servicio en este dispositivo)
   * cuando el servidor o un técnico colaborador cierra la inspección (§8.2).
   */
  async marcarBloqueada(
    servicioId: string,
    opciones?: string | { usuarioId?: string; cerradoPor?: string; motivo?: string },
  ): Promise<void> {
    const db = this.getDb();
    const ahora = new Date().toISOString();
    const opts = typeof opciones === 'string' ? { motivo: opciones } : (opciones ?? {});

    // Lectura y escritura en la misma transacción: un guardado concurrente no se pierde.
    await db.withExclusiveTransactionAsync(async (tx) => {
      const filas =
        opts.usuarioId !== undefined
          ? await tx.getAllAsync<FilaBorradorDb>(
              `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
              [servicioId, opts.usuarioId],
            )
          : await tx.getAllAsync<FilaBorradorDb>(
              `SELECT * FROM borradores_inspeccion WHERE servicio_id = ?;`,
              [servicioId],
            );

      for (const fila of filas) {
        const combinado = parsearDatosJson(fila.datos_json);
        let datosJsonActualizado: string | null = fila.datos_json;
        if (combinado.datosDrt) {
          combinado.datosDrt = {
            ...combinado.datosDrt,
            cerradaEnRevision: true,
            ...(opts.cerradoPor ? { cerradoPor: opts.cerradoPor } : {}),
            actualizadoEn: ahora,
          };
          datosJsonActualizado = JSON.stringify(combinado);
        }

        await tx.runAsync(
          `UPDATE borradores_inspeccion
           SET sync_status = 'LOCKED',
               actualizado_en = ?,
               datos_json = COALESCE(?, datos_json)
           WHERE servicio_id = ? AND usuario_id = ?;`,
          [ahora, datosJsonActualizado, servicioId, fila.usuario_id ?? ''],
        );
      }
    });
  }

  /**
   * Fusiona de forma atómica un borrador recibido de otro técnico colaborador aplicando la regla
   * Last-Write-Wins (§8.2) dentro de una única transacción exclusiva para evitar carreras con auto-guardado.
   */
  async fusionarBorradorRemoto(
    servicioId: string,
    actaRemota: ActaServicioDrtBorrador,
    metadata?: MetadataBorrador,
  ): Promise<BorradorInspeccion> {
    const db = this.getDb();
    const ahora = new Date().toISOString();
    const propietario = metadata?.usuarioId ?? '';

    return db.withExclusiveTransactionAsync(async (tx) => {
      const filaPrevia = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, propietario],
      );

      if (filaPrevia) {
        const borradorLocal = this.mapearFilaABorrador(filaPrevia);
        // Si el borrador local ya está bloqueado/cerrado, es inmutable (§8.2).
        if (borradorLocal.bloqueada) {
          return borradorLocal;
        }
      }

      const combinado = parsearDatosJson(filaPrevia?.datos_json ?? null);
      let actaFinal: ActaServicioDrtBorrador;
      let fueBloqueada: boolean;

      if (combinado.datosDrt) {
        const resultadoFusion = fusionarActasColaborativas(combinado.datosDrt, actaRemota);
        actaFinal = resultadoFusion.acta;
        fueBloqueada = resultadoFusion.fueBloqueada;
      } else {
        const bloqueoRemoto = verificarBloqueoInspeccion(actaRemota);
        fueBloqueada = bloqueoRemoto.bloqueada;
        actaFinal = {
          ...actaRemota,
          servicioId,
          cerradaEnRevision: fueBloqueada || actaRemota.cerradaEnRevision,
          actualizadoEn: actaRemota.actualizadoEn ?? ahora,
        };
      }

      const guardadoPor: GuardadoPorBorrador = {
        tecnicoId: metadata?.tecnicoId ?? metadata?.usuarioId ?? combinado.guardadoPor?.tecnicoId,
        nombre:
          metadata?.tecnicoNombre ??
          actaRemota.actualizadoPor ??
          combinado.guardadoPor?.nombre ??
          actaFinal.firmas?.personalResponsableNombre,
        cargo:
          metadata?.tecnicoCargo ??
          combinado.guardadoPor?.cargo ??
          actaFinal.firmas?.personalResponsableCargo,
      };

      combinado.datosDrt = {
        ...actaFinal,
        actualizadoEn: ahora,
        actualizadoPor:
          actaFinal.actualizadoPor ??
          actaRemota.actualizadoPor ??
          guardadoPor.nombre,
      };
      if (metadata?.configServicio !== undefined) {
        combinado.configServicio = metadata.configServicio;
      }
      combinado.guardadoPor = guardadoPor;

      const estadoSync = fueBloqueada ? 'LOCKED' : 'PENDING_SYNC';
      const observaciones = actaFinal.resultadosRecomendaciones || filaPrevia?.observaciones || '';

      await tx.runAsync(
        `INSERT INTO borradores_inspeccion (
          servicio_id,
          usuario_id,
          cliente_razon_social,
          sede_nombre,
          numero_orden,
          servicio_tipo,
          observaciones,
          datos_json,
          actualizado_en,
          server_version,
          sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(servicio_id, usuario_id) DO UPDATE SET
          cliente_razon_social = COALESCE(excluded.cliente_razon_social, borradores_inspeccion.cliente_razon_social),
          sede_nombre = COALESCE(excluded.sede_nombre, borradores_inspeccion.sede_nombre),
          numero_orden = COALESCE(excluded.numero_orden, borradores_inspeccion.numero_orden),
          servicio_tipo = COALESCE(borradores_inspeccion.servicio_tipo, excluded.servicio_tipo),
          observaciones = CASE
            WHEN excluded.observaciones != '' THEN excluded.observaciones
            ELSE borradores_inspeccion.observaciones
          END,
          datos_json = excluded.datos_json,
          actualizado_en = excluded.actualizado_en,
          sync_status = excluded.sync_status
        WHERE borradores_inspeccion.sync_status NOT IN ('LOCKED', 'CLOSED');`,
        [
          servicioId,
          propietario,
          metadata?.clienteRazonSocial ?? filaPrevia?.cliente_razon_social ?? actaFinal.clienteRazonSocial ?? null,
          metadata?.sedeNombre ?? filaPrevia?.sede_nombre ?? actaFinal.sedeDireccion ?? null,
          metadata?.numeroOrden ?? filaPrevia?.numero_orden ?? null,
          metadata?.servicioTipo ?? filaPrevia?.servicio_tipo ?? 'DESRATIZACION_DRT',
          observaciones,
          JSON.stringify(combinado),
          ahora,
          estadoSync,
        ],
      );

      if (fueBloqueada) {
        await tx.runAsync(
          `UPDATE borradores_inspeccion
           SET sync_status = 'LOCKED', actualizado_en = ?
           WHERE servicio_id = ? AND usuario_id != ?;`,
          [ahora, servicioId, propietario],
        );
      }

      const filaActualizada = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, propietario],
      );
      if (!filaActualizada) {
        throw new Error(`No se pudo fusionar el borrador del servicio ${servicioId}`);
      }
      return this.mapearFilaABorrador(filaActualizada);
    });
  }

  /**
   * Guarda de forma durable el formulario de campo por bloques (§4, §8.2).
   * Preserva `datosDrt` y `configServicio` coexistentes para el mismo `(servicio_id, usuario_id)`.
   */
  async guardarCampo(
    formulario: FormularioCampo,
    metadata?: MetadataBorrador,
  ): Promise<BorradorInspeccion> {
    const observaciones =
      formulario.observacionesLibre ||
      (formulario.observaciones.length > 0 ? formulario.observaciones.join('. ') : '');

    return this.guardarFormulario({
      servicioId: formulario.servicioId,
      usuarioId: metadata?.usuarioId,
      clienteRazonSocial: metadata?.clienteRazonSocial ?? formulario.clienteRazon,
      sedeNombre: metadata?.sedeNombre ?? formulario.proyectoNombre,
      numeroOrden: metadata?.numeroOrden,
      servicioTipo: metadata?.servicioTipo ?? formulario.servicioEtiqueta,
      observaciones,
      datosCampo: formulario,
      configServicio: metadata?.configServicio,
    });
  }

  /**
   * Guarda de forma durable y atómica tanto el formulario de campo como el acta DRT
   * en una única transacción SQLite (flujo unificado DRT).
   */
  async guardarUnificado(
    formulario: FormularioCampo,
    acta: ActaServicioDrtBorrador,
    metadata?: MetadataBorrador,
  ): Promise<BorradorInspeccion> {
    const ahora = new Date().toISOString();
    const guardadoPor: GuardadoPorBorrador = {
      tecnicoId: metadata?.tecnicoId ?? metadata?.usuarioId,
      nombre:
        metadata?.tecnicoNombre ??
        acta.actualizadoPor ??
        acta.firmas?.personalResponsableNombre,
      cargo: metadata?.tecnicoCargo ?? acta.firmas?.personalResponsableCargo,
    };
    const actaConMetadata: ActaServicioDrtBorrador = {
      ...acta,
      actualizadoEn: ahora,
      actualizadoPor:
        metadata?.tecnicoNombre ??
        acta.actualizadoPor ??
        acta.firmas?.personalResponsableNombre,
    };
    const observaciones =
      formulario.observacionesLibre ||
      (formulario.observaciones.length > 0 ? formulario.observaciones.join('. ') : '') ||
      acta.resultadosRecomendaciones ||
      '';

    return this.guardarFormulario({
      servicioId: formulario.servicioId,
      usuarioId: metadata?.usuarioId,
      clienteRazonSocial: metadata?.clienteRazonSocial ?? formulario.clienteRazon,
      sedeNombre: metadata?.sedeNombre ?? formulario.proyectoNombre,
      numeroOrden: metadata?.numeroOrden,
      servicioTipo: metadata?.servicioTipo ?? formulario.servicioEtiqueta,
      observaciones,
      datosCampo: formulario,
      datosDrt: actaConMetadata,
      configServicio: metadata?.configServicio,
      guardadoPor,
      bloquear: Boolean(acta.cerradaEnRevision),
    });
  }

  /**
   * Upsert del formulario de un borrador (acta DRT y/o formulario de campo).
   * Fusiona `datos_json` dentro de la misma transacción exclusiva para que `datosDrt`,
   * `datosCampo` y `configServicio` coexistan sin sobrescribirse destructivamente.
   * Si el borrador ya se encuentra bloqueado (`LOCKED`/`CLOSED` o `cerradaEnRevision`),
   * no se muta ninguna columna y se devuelve el registro bloqueado intacto (§8.2).
   */
  private async guardarFormulario(datos: {
    servicioId: string;
    usuarioId?: string;
    clienteRazonSocial?: string;
    sedeNombre?: string;
    numeroOrden?: string;
    servicioTipo?: string;
    observaciones: string;
    datosDrt?: ActaServicioDrtBorrador;
    datosCampo?: FormularioCampo;
    configServicio?: ConfigServicioBorrador;
    guardadoPor?: GuardadoPorBorrador;
    /** Marca el borrador como LOCKED (inspección cerrada en revisión, §8.2). */
    bloquear?: boolean;
  }): Promise<BorradorInspeccion> {
    const db = this.getDb();
    const ahora = new Date().toISOString();
    const propietario = datos.usuarioId ?? '';
    const estadoSync = datos.bloquear ? 'LOCKED' : 'PENDING_SYNC';

    return db.withExclusiveTransactionAsync(async (tx) => {
      const previa = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [datos.servicioId, propietario],
      );
      if (previa) {
        const borradorPrevio = this.mapearFilaABorrador(previa);
        if (borradorPrevio.bloqueada) {
          return borradorPrevio;
        }
      }

      const combinado = parsearDatosJson(previa?.datos_json ?? null);
      if (datos.datosDrt !== undefined) {
        combinado.datosDrt = datos.datosDrt;
      }
      if (datos.datosCampo !== undefined) {
        combinado.datosCampo = datos.datosCampo;
      }
      if (datos.configServicio !== undefined) {
        combinado.configServicio = datos.configServicio;
      }
      if (datos.guardadoPor !== undefined) {
        combinado.guardadoPor = datos.guardadoPor;
      }
      const datosJsonCombinado = JSON.stringify(combinado);

      await tx.runAsync(
        `INSERT INTO borradores_inspeccion (
          servicio_id,
          usuario_id,
          cliente_razon_social,
          sede_nombre,
          numero_orden,
          servicio_tipo,
          observaciones,
          datos_json,
          actualizado_en,
          server_version,
          sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(servicio_id, usuario_id) DO UPDATE SET
          cliente_razon_social = COALESCE(excluded.cliente_razon_social, borradores_inspeccion.cliente_razon_social),
          sede_nombre = COALESCE(excluded.sede_nombre, borradores_inspeccion.sede_nombre),
          numero_orden = COALESCE(excluded.numero_orden, borradores_inspeccion.numero_orden),
          servicio_tipo = COALESCE(borradores_inspeccion.servicio_tipo, excluded.servicio_tipo),
          observaciones = CASE
            WHEN excluded.observaciones != '' THEN excluded.observaciones
            ELSE borradores_inspeccion.observaciones
          END,
          datos_json = excluded.datos_json,
          actualizado_en = excluded.actualizado_en,
          sync_status = excluded.sync_status
        WHERE borradores_inspeccion.sync_status NOT IN ('LOCKED', 'CLOSED');`,
        [
          datos.servicioId,
          propietario,
          datos.clienteRazonSocial ?? null,
          datos.sedeNombre ?? null,
          datos.numeroOrden ?? null,
          datos.servicioTipo ?? null,
          datos.observaciones,
          datosJsonCombinado,
          ahora,
          estadoSync,
        ],
      );

      if (datos.bloquear) {
        await tx.runAsync(
          `UPDATE borradores_inspeccion
           SET sync_status = 'LOCKED', actualizado_en = ?
           WHERE servicio_id = ? AND usuario_id != ?;`,
          [ahora, datos.servicioId, propietario],
        );
      }

      const fila = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [datos.servicioId, propietario],
      );
      if (!fila) {
        throw new Error(`No se pudo guardar el borrador del servicio ${datos.servicioId}`);
      }
      return this.mapearFilaABorrador(fila);
    });
  }

  /**
   * Encola las operaciones (en orden) y quita del borrador SOLO la sección que se cerró, en UNA transacción:
   * si la app se cierra a mitad, o quedan todos los cambios o ninguno.
   * Un servicio puede tener a la vez acta DRT y formulario de campo: cerrar uno no debe borrar el otro. La fila se
   * elimina únicamente cuando ya no queda ninguna sección con datos.
   */
  private async encolarYQuitarBorrador(
    servicioId: string,
    usuarioId: string,
    deviceId: string,
    operaciones: Array<{
      operacion: OperacionSync;
      aggregateType: string;
      priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
    }>,
    seccionesCerradas: 'datosDrt' | 'datosCampo' | readonly ('datosDrt' | 'datosCampo')[],
    datosCierre?: CerrarInspeccion,
    fotosIds: readonly string[] = [],
  ): Promise<void> {
    await this.getDb().withExclusiveTransactionAsync(async (tx) => {
      // Las fotos del borrador solo vivían en el teléfono: al finalizar se registran para subirse al servidor.
      await promoverFotosDeBorrador(tx, fotosIds, usuarioId, deviceId);

      // El cierre solo lleva insumos y equipos que el servidor conoce (los de la configuración recibida del servidor).
      let cierre: { datos: CerrarInspeccion; omitidos: number } | undefined;
      if (datosCierre) {
        const previa = await tx.getFirstAsync<{ datos_json: string | null }>(
          `SELECT datos_json FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
          [servicioId, usuarioId],
        );
        cierre = datosCierreConIdsDelServidor(datosCierre, parsearDatosJson(previa?.datos_json ?? null).configServicio);
      }

      const outbox = new OutboxQueue(tx);
      for (const { operacion, aggregateType, priority } of operaciones) {
        await outbox.encolar(operacion, { deviceId, aggregateType, priority });
      }

      const fila = await tx.getFirstAsync<{ datos_json: string | null }>(
        `SELECT datos_json FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, usuarioId],
      );
      const restante = parsearDatosJson(fila?.datos_json ?? null);
      for (const seccion of [seccionesCerradas].flat()) delete restante[seccion];

      const quedanSeccionesAbiertas = restante.datosDrt !== undefined || restante.datosCampo !== undefined;
      // Sin secciones abiertas el servicio queda listo para cerrarse en el servidor cuando se envíe todo lo demás.
      await new EnviosServicioRepository(tx).registrarSeccionFinalizada(servicioId, usuarioId, {
        quedanSeccionesAbiertas,
        datosCierre: cierre?.datos,
        avisoCierre: cierre && cierre.omitidos > 0 ? AVISO_INSUMOS_NO_REGISTRADOS : null,
      });

      if (!quedanSeccionesAbiertas) {
        await tx.runAsync(
          `DELETE FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
          [servicioId, usuarioId],
        );
      } else {
        await tx.runAsync(
          `UPDATE borradores_inspeccion SET datos_json = ?, actualizado_en = ? WHERE servicio_id = ? AND usuario_id = ?;`,
          [JSON.stringify(restante), new Date().toISOString(), servicioId, usuarioId],
        );
      }
    });
  }

  /**
   * Finaliza el servicio DRT: valida el acta, la encola en la tabla sync_outbox
   * y remueve el borrador activo localmente para dejar el terminal listo para el siguiente servicio.
   * Opcionalmente encola operaciones individuales REGISTRO_ESTACION (§5.1, GAF-35).
   */
  async finalizarYEncolarDrt(
    acta: ActaServicioDrtBorrador,
    usuarioId: string,
    deviceId = 'device-mobile-local',
    opciones?: { encolarEstacionesIndividuales?: boolean },
  ): Promise<{ operationId: string; estacionesOperacionesIds?: string[] }> {
    const parsed = ActaServicioDrtSchema.parse(acta);
    const operationId = generarUuid();
    const ahora = new Date().toISOString();
    const actaCerrada: ActaServicioDrt = {
      ...parsed,
      planillaEstaciones: parsed.planillaEstaciones.map(sinCeboNoAplicado),
      cerradaEnRevision: true,
      cerradoPor: parsed.cerradoPor || parsed.firmas.personalResponsableNombre,
      actualizadoEn: parsed.actualizadoEn || ahora,
    };

    const operacionesEstaciones: OperacionSync[] = [];
    if (opciones?.encolarEstacionesIndividuales && actaCerrada.planillaEstaciones.length > 0) {
      for (const est of restaurarCamposMapa(actaCerrada.planillaEstaciones, acta.planillaEstaciones ?? [])) {
        const estOpId = generarUuid();
        const payloadEstacion = construirPayloadEstacionSync(est, Boolean(actaCerrada.primeraVisita));
        const opEstacion: OperacionSync = OperacionSyncSchema.parse({
          operationId: estOpId,
          tipo: 'REGISTRO_ESTACION',
          agregadoId: actaCerrada.servicioId,
          actorId: usuarioId,
          clienteTimestamp: ahora,
          payload: payloadEstacion as unknown as Record<string, unknown>,
        });
        operacionesEstaciones.push(opEstacion);
      }
    }

    const operacion: OperacionSync = OperacionSyncSchema.parse({
      operationId,
      tipo: 'REGISTRO_SERVICIO_DRT',
      agregadoId: actaCerrada.servicioId,
      actorId: usuarioId,
      clienteTimestamp: ahora,
      payload: actaCerrada as unknown as Record<string, unknown>,
    });

    // Estaciones, acta y borrado del borrador en una sola transacción: sin envíos
    // duplicados ni estaciones sueltas si la app se cierra a mitad.
    await this.encolarYQuitarBorrador(actaCerrada.servicioId, usuarioId, deviceId, [
      ...operacionesEstaciones.map((op) => ({
        operacion: op,
        aggregateType: 'ESTACION_CONTROL',
        priority: 'NORMAL' as const,
      })),
      { operacion, aggregateType: 'SERVICIO_DRT', priority: 'HIGH' },
    ], 'datosDrt', undefined, idsDeFotos(actaCerrada.fotos));

    return {
      operationId,
      estacionesOperacionesIds:
        operacionesEstaciones.length > 0
          ? operacionesEstaciones.map((op) => op.operationId)
          : undefined,
    };
  }

  /**
   * Finaliza la inspección de campo por bloques (§4, §8.3): valida los bloques requeridos,
   * valida la operación contra `OperacionSyncSchema` antes de encolar, inserta en `sync_outbox`
   * y remueve el borrador local de forma atómica.
   */
  async finalizarYEncolarCampo(
    formulario: FormularioCampo,
    usuarioId: string,
    deviceId = 'device-mobile-local',
  ): Promise<{ operationId: string }> {
    const ahora = new Date().toISOString();
    const cerrado = cerrarFormulario(formulario, usuarioId, ahora);
    const operationId = generarUuid();

    const operacion: OperacionSync = OperacionSyncSchema.parse({
      operationId,
      tipo: 'REGISTRO_SERVICIO_CAMPO',
      agregadoId: cerrado.servicioId,
      actorId: usuarioId,
      clienteTimestamp: ahora,
      payload: cerrado as unknown as Record<string, unknown>,
    });

    await this.encolarYQuitarBorrador(cerrado.servicioId, usuarioId, deviceId, [
      { operacion, aggregateType: 'INSPECCION_CAMPO', priority: 'HIGH' },
    ], 'datosCampo', aCerrarInspeccionPayload(cerrado), idsDeFotos(cerrado.fotos));

    return { operationId };
  }

  /**
   * Finaliza de forma atómica un servicio DRT unificado: valida el formulario general Y el acta DRT,
   * encola en una sola transacción las estaciones individuales (`REGISTRO_ESTACION`), el acta
   * (`REGISTRO_SERVICIO_DRT`) y el formulario de campo (`REGISTRO_SERVICIO_CAMPO`), y elimina el
   * borrador local para dejar el celular listo para el siguiente servicio.
   */
  async finalizarYEncolarUnificado(
    formulario: FormularioCampo,
    acta: ActaServicioDrtBorrador,
    usuarioId: string,
    deviceId = 'device-mobile-local',
    opciones?: { encolarEstacionesIndividuales?: boolean },
  ): Promise<{
    operationIdCampo: string;
    operationIdDrt: string;
    estacionesOperacionesIds?: string[];
  }> {
    const ahora = new Date().toISOString();
    const cerrado = cerrarFormulario(formulario, usuarioId, ahora);
    const parsedActa = ActaServicioDrtSchema.parse(acta);
    const actaCerrada: ActaServicioDrt = {
      ...parsedActa,
      planillaEstaciones: parsedActa.planillaEstaciones.map(sinCeboNoAplicado),
      cerradaEnRevision: true,
      cerradoPor: parsedActa.cerradoPor || parsedActa.firmas.personalResponsableNombre,
      actualizadoEn: parsedActa.actualizadoEn || ahora,
    };

    const operacionesEstaciones: OperacionSync[] = [];
    if (opciones?.encolarEstacionesIndividuales && actaCerrada.planillaEstaciones.length > 0) {
      for (const est of restaurarCamposMapa(actaCerrada.planillaEstaciones, acta.planillaEstaciones ?? [])) {
        const estOpId = generarUuid();
        const payloadEstacion = construirPayloadEstacionSync(est, Boolean(actaCerrada.primeraVisita));
        const opEstacion: OperacionSync = OperacionSyncSchema.parse({
          operationId: estOpId,
          tipo: 'REGISTRO_ESTACION',
          agregadoId: actaCerrada.servicioId,
          actorId: usuarioId,
          clienteTimestamp: ahora,
          payload: payloadEstacion as unknown as Record<string, unknown>,
        });
        operacionesEstaciones.push(opEstacion);
      }
    }

    const operationIdDrt = generarUuid();
    const opDrt: OperacionSync = OperacionSyncSchema.parse({
      operationId: operationIdDrt,
      tipo: 'REGISTRO_SERVICIO_DRT',
      agregadoId: actaCerrada.servicioId,
      actorId: usuarioId,
      clienteTimestamp: ahora,
      payload: actaCerrada as unknown as Record<string, unknown>,
    });

    const operationIdCampo = generarUuid();
    const opCampo: OperacionSync = OperacionSyncSchema.parse({
      operationId: operationIdCampo,
      tipo: 'REGISTRO_SERVICIO_CAMPO',
      agregadoId: cerrado.servicioId,
      actorId: usuarioId,
      clienteTimestamp: ahora,
      payload: cerrado as unknown as Record<string, unknown>,
    });

    // Estaciones, acta, formulario y cierre del servicio en una sola transacción (como al finalizar una sola sección):
    // sin el cierre pendiente el servidor dejaba la inspección en BORRADOR y el servicio volvía a ofrecerse en la agenda.
    await this.encolarYQuitarBorrador(
      cerrado.servicioId,
      usuarioId,
      deviceId,
      [
        ...operacionesEstaciones.map((op) => ({
          operacion: op,
          aggregateType: 'ESTACION_CONTROL',
          priority: 'NORMAL' as const,
        })),
        { operacion: opDrt, aggregateType: 'SERVICIO_DRT', priority: 'HIGH' as const },
        { operacion: opCampo, aggregateType: 'INSPECCION_CAMPO', priority: 'HIGH' as const },
      ],
      ['datosDrt', 'datosCampo'],
      aCerrarInspeccionPayload(cerrado),
      [...idsDeFotos(cerrado.fotos), ...idsDeFotos(actaCerrada.fotos)],
    );

    return {
      operationIdCampo,
      operationIdDrt,
      estacionesOperacionesIds:
        operacionesEstaciones.length > 0
          ? operacionesEstaciones.map((op) => op.operationId)
          : undefined,
    };
  }

  /**
   * Reabre para corregir un servicio que el Supervisor devolvió (OBSERVADO): al finalizar, el borrador local se borró,
   * así que se vuelve a crear con lo que el servidor guardó del envío. Formulario, acta, configuración y el registro del
   * envío (misma inspección, sin cierre solicitado) se guardan en UNA transacción: o queda todo o no cambia nada. Una
   * copia local anterior (por ejemplo, bloqueada por lo ya enviado) se reemplaza.
   */
  async reabrirParaCorreccion(datos: {
    servicioId: string;
    usuarioId: string;
    inspeccionId: string;
    clienteRazonSocial?: string;
    sedeNombre?: string;
    numeroOrden?: string;
    servicioTipo?: string;
    configServicio: ConfigServicioBorrador;
    datosCampo?: FormularioCampo;
    datosDrt?: ActaServicioDrtBorrador;
  }): Promise<BorradorInspeccion> {
    const ahora = new Date().toISOString();
    return this.getDb().withExclusiveTransactionAsync(async (tx) => {
      const contenido: DatosBorradorJson = { configServicio: datos.configServicio };
      if (datos.datosCampo) contenido.datosCampo = datos.datosCampo;
      if (datos.datosDrt) contenido.datosDrt = datos.datosDrt;
      const observaciones =
        datos.datosCampo?.observacionesLibre ||
        (datos.datosCampo && datos.datosCampo.observaciones.length > 0 ? datos.datosCampo.observaciones.join('. ') : '') ||
        datos.datosDrt?.resultadosRecomendaciones ||
        '';

      await tx.runAsync(`DELETE FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`, [
        datos.servicioId,
        datos.usuarioId,
      ]);
      await tx.runAsync(
        `INSERT INTO borradores_inspeccion (
          servicio_id, usuario_id, cliente_razon_social, sede_nombre, numero_orden, servicio_tipo,
          observaciones, datos_json, actualizado_en, server_version, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING_SYNC');`,
        [
          datos.servicioId,
          datos.usuarioId,
          datos.clienteRazonSocial ?? null,
          datos.sedeNombre ?? null,
          datos.numeroOrden ?? null,
          datos.servicioTipo ?? null,
          observaciones,
          JSON.stringify(contenido),
          ahora,
        ],
      );
      await new EnviosServicioRepository(tx).reabrirParaCorreccion(datos.servicioId, {
        usuarioId: datos.usuarioId,
        inspeccionId: datos.inspeccionId,
        visitaId: null,
        ...(datos.datosCampo ? { datosEnviados: aCerrarInspeccionPayload(datos.datosCampo) } : {}),
      });

      const fila = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [datos.servicioId, datos.usuarioId],
      );
      if (!fila) throw new Error(`No se pudo reabrir la corrección del servicio ${datos.servicioId}`);
      return this.mapearFilaABorrador(fila);
    });
  }

  /**
   * Actualiza las observaciones del borrador de manera atómica y durable para el técnico dueño.
   */
  async actualizarObservaciones(
    servicioId: string,
    observaciones: string,
    usuarioId?: string,
  ): Promise<void> {
    const db = this.getDb();
    const ahora = new Date().toISOString();
    const propietario = usuarioId ?? '';

    const resultado = await db.withExclusiveTransactionAsync(async (tx) => {
      const previa = await tx.getFirstAsync<FilaBorradorDb>(
        `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, propietario],
      );
      if (previa && this.mapearFilaABorrador(previa).bloqueada) {
        throw new Error(
          'La inspección está cerrada y bloqueada contra modificaciones (Sección 8.2)',
        );
      }
      return tx.runAsync(
        `UPDATE borradores_inspeccion
         SET observaciones = ?, actualizado_en = ?
         WHERE servicio_id = ? AND usuario_id = ? AND sync_status NOT IN ('LOCKED', 'CLOSED');`,
        [observaciones, ahora, servicioId, propietario],
      );
    });

    // Un UPDATE que no afecta filas significa que las notas NO quedaron en disco.
    if (resultado.changes === 0) {
      throw new Error(
        `No existe un borrador para el servicio ${servicioId}; las observaciones no se guardaron`,
      );
    }
  }

  /**
   * Obtiene el borrador por ID de servicio y técnico dueño.
   */
  async obtenerPorServicioId(
    servicioId: string,
    usuarioId?: string,
  ): Promise<BorradorInspeccion | null> {
    const db = this.getDb();
    const propietario = usuarioId ?? '';
    const fila = await db.getFirstAsync<FilaBorradorDb>(
      `SELECT * FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
      [servicioId, propietario],
    );

    return fila ? this.mapearFilaABorrador(fila) : null;
  }

  /**
   * Lista todos los borradores activos (no bloqueados/cerrados) DEL USUARIO indicado,
   * ordenados del más reciente al más antiguo. Permite trabajar múltiples servicios
   * pendientes sin perder ninguno al alternar entre visitas.
   */
  async listarActivos(usuarioId: string): Promise<BorradorInspeccion[]> {
    if (!usuarioId) {
      return [];
    }

    const db = this.getDb();
    const filas = await db.getAllAsync<FilaBorradorDb>(
      `SELECT * FROM borradores_inspeccion
       WHERE usuario_id = ? AND sync_status NOT IN ('LOCKED', 'CLOSED')
       ORDER BY actualizado_en DESC;`,
      [usuarioId],
    );

    return filas.map((f) => this.mapearFilaABorrador(f)).filter((b) => !b.bloqueada);
  }

  /**
   * Recupera el borrador más reciente DEL USUARIO indicado (para reanudar trabajo tras
   * reiniciar la app). Nunca devuelve borradores de otro técnico: en un celular compartido,
   * el técnico B no debe ver el cliente, la sede ni las notas del técnico A.
   */
  async obtenerActivo(usuarioId: string): Promise<BorradorInspeccion | null> {
    if (!usuarioId) {
      return null;
    }

    const db = this.getDb();
    const fila = await db.getFirstAsync<FilaBorradorDb>(
      `SELECT * FROM borradores_inspeccion
       WHERE usuario_id = ?
       ORDER BY actualizado_en DESC
       LIMIT 1;`,
      [usuarioId],
    );

    return fila ? this.mapearFilaABorrador(fila) : null;
  }

  /**
   * Elimina el borrador del técnico indicado (al concluir o descartar la inspección).
   */
  async eliminar(servicioId: string, usuarioId?: string): Promise<void> {
    const db = this.getDb();
    const propietario = usuarioId ?? '';
    await db.withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync(
        `DELETE FROM borradores_inspeccion WHERE servicio_id = ? AND usuario_id = ?;`,
        [servicioId, propietario],
      );
    });
  }

  /**
   * Limpia todos los borradores almacenados.
   */
  async limpiarTodos(): Promise<void> {
    const db = this.getDb();
    await db.withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync(`DELETE FROM borradores_inspeccion;`);
    });
  }
}
