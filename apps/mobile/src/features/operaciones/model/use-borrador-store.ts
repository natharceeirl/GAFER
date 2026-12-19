/**
 * GAFER Mobile — Store de Borrador de Inspección
 * Conectado con BorradorRepository (SQLite) bajo la regla 2.4: "Durable before visible".
 *
 * Cada acción escribe primero en SQLite y solo después actualiza el estado en memoria.
 * Si la escritura falla, el estado NO cambia y el error queda en `errorPersistencia`
 * para que la pantalla lo muestre: el técnico nunca ve datos que no están en disco.
 */

import { create } from 'zustand';
import { ActaServicioDrt, ActaServicioDrtBorrador } from '@gafer/contracts';
import { BorradorRepository } from './borrador-repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { ConfigServicioBorrador, FormularioCampo } from './formulario-campo';

export interface MetadataBorrador {
  /** Técnico dueño del borrador en este dispositivo. */
  usuarioId?: string;
  clienteRazonSocial?: string;
  sedeNombre?: string;
  numeroOrden?: string;
  servicioTipo?: string;
  tecnicoId?: string;
  tecnicoNombre?: string;
  tecnicoCargo?: string;
  /** Configuración precargada del servicio contratado (§8.2). */
  configServicio?: ConfigServicioBorrador;
}

export interface BorradorInspeccion {
  servicioId: string;
  observaciones: string;
  usuarioId?: string;
  clienteRazonSocial?: string;
  sedeNombre?: string;
  numeroOrden?: string;
  servicioTipo?: string;
  configServicio?: ConfigServicioBorrador;
  /** Último paso del acta DRT visitado (1..N); sin dato, el paso 1. */
  pasoActual?: number;
  /** Clave del último paso visitado; al reabrir manda sobre el número (la numeración cambia con el certificado). */
  pasoActualClave?: string;
  datosDrt?: ActaServicioDrtBorrador;
  datosCampo?: FormularioCampo;
  actualizadoEn?: string;
  guardadoPor?: {
    tecnicoId?: string;
    nombre?: string;
    cargo?: string;
  };
  bloqueada?: boolean;
  motivoBloqueo?: string;
  syncStatus?: string;
}

export const MENSAJE_ERROR_PERSISTENCIA =
  'No se pudo guardar en el almacenamiento del teléfono. Los datos no están a salvo: no cierre la app y avise a soporte.';

interface BorradorStore {
  borrador: BorradorInspeccion | null;
  /** Todos los borradores activos del técnico en este dispositivo (más reciente primero). */
  borradores: BorradorInspeccion[];
  colaEnvioPendiente: boolean;
  /** Último error al escribir en SQLite; null si la última escritura fue exitosa. */
  errorPersistencia: string | null;
  /** Contador que aumenta solo en fusiones remotas o bloqueos externos para refrescar la UI sin bucles de auto-guardado. */
  revisionRemota: number;
  /**
   * Abre (o reabre) el borrador del servicio. Si ya existía, conserva sus observaciones.
   * Devuelve false si no se pudo guardar en disco.
   */
  iniciarBorrador: (
    servicioId: string,
    metadata?: MetadataBorrador,
    observacionesIniciales?: string,
  ) => Promise<boolean>;
  /**
   * Reabre un servicio devuelto (OBSERVADO) para corregirlo: guarda en disco, de una sola vez, el borrador con lo que el
   * servidor tenía y el registro del envío, y recién entonces lo muestra. Devuelve false (sin cambiar nada) si falla.
   */
  reabrirParaCorreccion: (datos: Parameters<BorradorRepository['reabrirParaCorreccion']>[0]) => Promise<boolean>;
  /** Devuelve false si no hay borrador activo o si no se pudo guardar en disco. */
  actualizarObservaciones: (observaciones: string) => Promise<boolean>;
  /** Recuerda en disco el último paso del acta DRT visitado en el borrador activo. Devuelve false si no se pudo. */
  guardarPasoActual: (paso: number, clave?: string) => Promise<boolean>;
  /** Guarda el acta DRT en disco y luego la muestra. Devuelve false si no se pudo guardar. */
  actualizarDrt: (acta: ActaServicioDrtBorrador, metadata?: MetadataBorrador) => Promise<boolean>;
  /** Guarda el formulario de campo en disco y luego lo muestra. Devuelve false si no se pudo guardar. */
  actualizarCampo: (formulario: FormularioCampo, metadata?: MetadataBorrador) => Promise<boolean>;
  /** Guarda formulario de campo y acta DRT juntos en una sola transacción SQLite. */
  actualizarUnificado: (
    formulario: FormularioCampo,
    acta: ActaServicioDrtBorrador,
    metadata?: MetadataBorrador,
  ) => Promise<boolean>;
  /** Fusiona de forma atómica un acta remota (LWW) en SQLite y refresca el borrador activo en memoria (§8.2). */
  fusionarBorradorRemoto: (
    servicioId: string,
    actaRemota: ActaServicioDrtBorrador,
    metadata?: MetadataBorrador,
  ) => Promise<BorradorInspeccion | null>;
  /** Bloquea durablemente la inspección en SQLite y refleja el modo solo lectura en el borrador activo (§8.2). */
  marcarBloqueada: (
    servicioId: string,
    opciones?: string | { usuarioId?: string; cerradoPor?: string; motivo?: string },
  ) => Promise<boolean>;
  finalizarServicioDrt: (
    acta: ActaServicioDrt,
    usuarioId: string,
    opciones?: { encolarEstacionesIndividuales?: boolean },
  ) => Promise<{ operationId: string; estacionesOperacionesIds?: string[] }>;
  finalizarServicioCampo: (formulario: FormularioCampo, usuarioId: string) => Promise<{ operationId: string }>;
  finalizarServicioUnificado: (
    formulario: FormularioCampo,
    acta: ActaServicioDrtBorrador,
    usuarioId: string,
    opciones?: { encolarEstacionesIndividuales?: boolean },
  ) => Promise<{
    operationIdCampo: string;
    operationIdDrt: string;
    estacionesOperacionesIds?: string[];
  }>;
  marcarComoPendienteDeSincronizar: () => void;
  restaurarBorrador: (borrador: BorradorInspeccion | null) => void;
  /**
   * Recupera desde SQLite el borrador activo del usuario autenticado y lo carga en memoria.
   * Si mientras se lee disco ocurre una mutación más reciente (p. ej. iniciar otra visita o
   * cerrar sesión), el resultado obsoleto se descarta sin sobrescribir el estado actual.
   */
  restaurarActivoDeUsuario: (
    usuarioId: string,
    repo?: Pick<BorradorRepository, 'obtenerActivo'> & Partial<Pick<BorradorRepository, 'listarActivos'>>,
  ) => Promise<BorradorInspeccion | null>;
  /** Cambia el borrador enfocado a otro de los borradores activos sin perder el anterior. */
  seleccionarBorrador: (servicioId: string) => boolean;
  /** Elimina un borrador específico del disco y de la lista de activos. */
  eliminarBorrador: (servicioId: string) => Promise<void>;
  /**
   * Quita el borrador de la pantalla sin borrarlo del disco (al cerrar sesión).
   * El borrador vuelve a aparecer cuando su dueño inicia sesión otra vez.
   */
  descargarDeMemoria: () => void;
  /** Elimina el borrador activo del disco y de la pantalla. */
  limpiar: () => Promise<void>;
  /**
   * El técnico descarta lo que no envió del servicio activo. Borra el borrador y sus fotos (las que el servidor aún
   * no conoce); lo que ya está en la cola de envío de una sección finalizada no se toca. Si otra sección del servicio ya se finalizó, el servicio queda para cerrarse con lo enviado.
   * Devuelve false si no se pudo borrar del disco.
   */
  descartarBorrador: (servicioId?: string) => Promise<boolean>;
  limpiarErrorPersistencia: () => void;
}

function describirError(error: unknown): string {
  const detalle = error instanceof Error ? error.message : String(error);
  return `${MENSAJE_ERROR_PERSISTENCIA} (${detalle})`;
}

function upsertBorradorEnLista(
  lista: BorradorInspeccion[],
  item: BorradorInspeccion,
): BorradorInspeccion[] {
  if (item.bloqueada) {
    return quitarBorradorDeLista(lista, item.servicioId, item.usuarioId);
  }
  const filtrada = lista.filter(
    (b) => !(b.servicioId === item.servicioId && (b.usuarioId ?? '') === (item.usuarioId ?? '')),
  );
  return [item, ...filtrada];
}

function quitarBorradorDeLista(
  lista: BorradorInspeccion[],
  servicioId: string,
  usuarioId?: string,
): BorradorInspeccion[] {
  return lista.filter(
    (b) => !(b.servicioId === servicioId && (usuarioId === undefined || (b.usuarioId ?? '') === (usuarioId ?? ''))),
  );
}

let revisionEstado = 0;

export const useBorradorStore = create<BorradorStore>((set, get) => ({
  borrador: null,
  borradores: [],
  colaEnvioPendiente: false,
  errorPersistencia: null,
  revisionRemota: 0,

  iniciarBorrador: async (servicioId, metadata, observacionesIniciales = '') => {
    revisionEstado += 1;
    try {
      const repo = new BorradorRepository();
      const persistido = await repo.guardar(servicioId, metadata, observacionesIniciales);
      revisionEstado += 1;
      set((state) => ({
        borrador: persistido,
        borradores: upsertBorradorEnLista(state.borradores, persistido),
        colaEnvioPendiente: false,
        errorPersistencia: null,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  reabrirParaCorreccion: async (datos) => {
    revisionEstado += 1;
    try {
      const persistido = await new BorradorRepository().reabrirParaCorreccion(datos);
      revisionEstado += 1;
      set((state) => ({
        borrador: persistido,
        borradores: upsertBorradorEnLista(state.borradores, persistido),
        colaEnvioPendiente: false,
        errorPersistencia: null,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  actualizarObservaciones: async (observaciones) => {
    const actual = get().borrador;
    if (!actual) {
      return false;
    }

    try {
      const repo = new BorradorRepository();
      await repo.actualizarObservaciones(actual.servicioId, observaciones, actual.usuarioId);
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }

    revisionEstado += 1;
    set((state) => {
      const actualizado =
        state.borrador?.servicioId === actual.servicioId &&
        state.borrador?.usuarioId === actual.usuarioId
          ? { ...state.borrador, observaciones }
          : state.borrador;
      return {
        // Si mientras se guardaba se cambió de borrador, no se mezclan los datos.
        borrador: actualizado,
        borradores: state.borradores.map((b) =>
          b.servicioId === actual.servicioId && b.usuarioId === actual.usuarioId
            ? { ...b, observaciones }
            : b,
        ),
        errorPersistencia: null,
      };
    });
    return true;
  },

  guardarPasoActual: async (paso, clave) => {
    const actual = get().borrador;
    if (!actual || actual.bloqueada) return false;
    if (actual.pasoActual === paso && actual.pasoActualClave === clave) return true;
    try {
      await new BorradorRepository().guardarPasoActual(actual.servicioId, paso, actual.usuarioId, clave);
      const mismo = (b: BorradorInspeccion) =>
        b.servicioId === actual.servicioId && (b.usuarioId ?? '') === (actual.usuarioId ?? '');
      set((state) => ({
        borrador:
          state.borrador && mismo(state.borrador)
            ? { ...state.borrador, pasoActual: paso, pasoActualClave: clave }
            : state.borrador,
        borradores: state.borradores.map((b) => (mismo(b) ? { ...b, pasoActual: paso, pasoActualClave: clave } : b)),
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  actualizarDrt: async (acta, metadata) => {
    const revisionPropia = ++revisionEstado;
    try {
      const repo = new BorradorRepository();
      // El acta pertenece al técnico dueño del borrador activo (clave compuesta servicio+usuario).
      const persistido = await repo.guardarDrt(acta, {
        ...metadata,
        usuarioId: metadata?.usuarioId ?? get().borrador?.usuarioId,
      });
      if (revisionEstado !== revisionPropia) {
        return true;
      }
      set((state) => ({
        borrador: persistido,
        borradores: upsertBorradorEnLista(state.borradores, persistido),
        errorPersistencia: null,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  actualizarCampo: async (formulario, metadata) => {
    const revisionPropia = ++revisionEstado;
    try {
      const repo = new BorradorRepository();
      // El formulario pertenece al técnico dueño del borrador activo (clave compuesta servicio+usuario).
      const persistido = await repo.guardarCampo(formulario, {
        ...metadata,
        usuarioId: metadata?.usuarioId ?? get().borrador?.usuarioId,
      });
      if (revisionEstado !== revisionPropia) {
        return true;
      }
      set((state) => ({
        borrador: persistido,
        borradores: upsertBorradorEnLista(state.borradores, persistido),
        errorPersistencia: null,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  actualizarUnificado: async (formulario, acta, metadata) => {
    const revisionPropia = ++revisionEstado;
    try {
      const repo = new BorradorRepository();
      const persistido = await repo.guardarUnificado(formulario, acta, {
        ...metadata,
        usuarioId: metadata?.usuarioId ?? get().borrador?.usuarioId,
      });
      if (revisionEstado !== revisionPropia) {
        return true;
      }
      set((state) => ({
        borrador: persistido,
        borradores: upsertBorradorEnLista(state.borradores, persistido),
        errorPersistencia: null,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  fusionarBorradorRemoto: async (servicioId, actaRemota, metadata) => {
    const revisionPropia = ++revisionEstado;
    try {
      const repo = new BorradorRepository();
      const usuarioId = metadata?.usuarioId ?? get().borrador?.usuarioId;
      const fusionado = await repo.fusionarBorradorRemoto(servicioId, actaRemota, {
        ...metadata,
        usuarioId,
      });
      if (revisionEstado !== revisionPropia) {
        return fusionado;
      }
      set((state) => ({
        borrador:
          !state.borrador ||
          (state.borrador.servicioId === servicioId &&
            (state.borrador.usuarioId ?? '') === (usuarioId ?? ''))
            ? fusionado
            : state.borrador,
        borradores: upsertBorradorEnLista(state.borradores, fusionado),
        errorPersistencia: null,
        revisionRemota: state.revisionRemota + 1,
      }));
      return fusionado;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return null;
    }
  },

  marcarBloqueada: async (servicioId, opciones) => {
    const revisionPropia = ++revisionEstado;
    try {
      const repo = new BorradorRepository();
      await repo.marcarBloqueada(servicioId, opciones);
      const actual = get().borrador;
      if (!actual || actual.servicioId !== servicioId) {
        set((state) => ({
          borradores: quitarBorradorDeLista(state.borradores, servicioId),
        }));
        return true;
      }
      const actualizado = await repo.obtenerPorServicioId(servicioId, actual.usuarioId);
      if (revisionEstado !== revisionPropia) {
        return true;
      }
      set((state) => ({
        borrador:
          state.borrador?.servicioId === servicioId && actualizado
            ? actualizado
            : state.borrador,
        borradores: quitarBorradorDeLista(state.borradores, servicioId, actual.usuarioId),
        errorPersistencia: null,
        revisionRemota: state.revisionRemota + 1,
      }));
      return true;
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
  },

  finalizarServicioDrt: async (acta, usuarioId, opciones) => {
    revisionEstado += 1;
    const repo = new BorradorRepository();
    const resultado = await repo.finalizarYEncolarDrt(acta, usuarioId, undefined, opciones);
    const restante = await repo.obtenerPorServicioId(acta.servicioId, usuarioId).catch(() => null);

    revisionEstado += 1;
    set((state) => {
      const nuevosBorradores = restante
        ? upsertBorradorEnLista(state.borradores, restante)
        : quitarBorradorDeLista(state.borradores, acta.servicioId, usuarioId);
      return {
        borrador: restante ?? nuevosBorradores[0] ?? null,
        borradores: nuevosBorradores,
        colaEnvioPendiente: true,
        errorPersistencia: null,
      };
    });

    return resultado;
  },

  finalizarServicioCampo: async (formulario, usuarioId) => {
    revisionEstado += 1;
    const repo = new BorradorRepository();
    const resultado = await repo.finalizarYEncolarCampo(formulario, usuarioId);
    // Solo se quitó la sección cerrada: si el servicio tiene también la otra (acta DRT o formulario de campo),
    // su borrador sigue en disco y en pantalla.
    const restante = await repo.obtenerPorServicioId(formulario.servicioId, usuarioId).catch(() => null);

    revisionEstado += 1;
    set((state) => {
      const nuevosBorradores = restante
        ? upsertBorradorEnLista(state.borradores, restante)
        : quitarBorradorDeLista(state.borradores, formulario.servicioId, usuarioId);
      return {
        borrador: restante ?? nuevosBorradores[0] ?? null,
        borradores: nuevosBorradores,
        colaEnvioPendiente: true,
        errorPersistencia: null,
      };
    });

    return resultado;
  },

  finalizarServicioUnificado: async (formulario, acta, usuarioId, opciones) => {
    revisionEstado += 1;
    const repo = new BorradorRepository();
    const resultado = await repo.finalizarYEncolarUnificado(
      formulario,
      acta,
      usuarioId,
      undefined,
      opciones,
    );

    revisionEstado += 1;
    set((state) => {
      const nuevosBorradores = quitarBorradorDeLista(
        state.borradores,
        formulario.servicioId,
        usuarioId,
      );
      return {
        borrador: nuevosBorradores[0] ?? null,
        borradores: nuevosBorradores,
        colaEnvioPendiente: true,
        errorPersistencia: null,
      };
    });

    return resultado;
  },

  marcarComoPendienteDeSincronizar: () => set({ colaEnvioPendiente: true }),

  restaurarBorrador: (borrador) => {
    revisionEstado += 1;
    set((state) => ({
      borrador,
      borradores: borrador ? upsertBorradorEnLista(state.borradores, borrador) : [],
      colaEnvioPendiente: false,
    }));
  },

  restaurarActivoDeUsuario: async (usuarioId, repo) => {
    if (!usuarioId) {
      revisionEstado += 1;
      set({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
      return null;
    }

    const revisionPropia = ++revisionEstado;
    const repositorio = repo ?? new BorradorRepository();
    let listaActivos: BorradorInspeccion[];
    let borradorActivo: BorradorInspeccion | null;

    if (typeof repositorio.listarActivos === 'function') {
      listaActivos = await repositorio.listarActivos(usuarioId);
      borradorActivo = listaActivos[0] ?? null;
    } else {
      borradorActivo = await repositorio.obtenerActivo(usuarioId);
      listaActivos = borradorActivo && !borradorActivo.bloqueada ? [borradorActivo] : [];
    }

    if (revisionEstado !== revisionPropia) {
      return get().borrador;
    }

    set({ borrador: borradorActivo, borradores: listaActivos, colaEnvioPendiente: false });
    return borradorActivo;
  },

  seleccionarBorrador: (servicioId) => {
    const encontrado = get().borradores.find((b) => b.servicioId === servicioId);
    if (!encontrado) {
      return get().borrador?.servicioId === servicioId;
    }
    revisionEstado += 1;
    set((state) => ({
      borrador: encontrado,
      borradores: upsertBorradorEnLista(state.borradores, encontrado),
    }));
    return true;
  },

  eliminarBorrador: async (servicioId) => {
    const objetivo =
      get().borradores.find((b) => b.servicioId === servicioId) ??
      (get().borrador?.servicioId === servicioId ? get().borrador : null);
    if (!objetivo) return;

    try {
      const repo = new BorradorRepository();
      await repo.eliminar(objetivo.servicioId, objetivo.usuarioId);
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return;
    }

    revisionEstado += 1;
    set((state) => {
      const restantes = quitarBorradorDeLista(
        state.borradores,
        objetivo.servicioId,
        objetivo.usuarioId,
      );
      const nuevoActual =
        state.borrador?.servicioId === objetivo.servicioId
          ? (restantes[0] ?? null)
          : state.borrador;
      return {
        borrador: nuevoActual,
        borradores: restantes,
        colaEnvioPendiente: false,
        errorPersistencia: null,
      };
    });
  },

  descargarDeMemoria: () => {
    revisionEstado += 1;
    set({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
  },

  limpiar: async () => {
    const actual = get().borrador;

    if (actual) {
      try {
        const repo = new BorradorRepository();
        await repo.eliminar(actual.servicioId, actual.usuarioId);
      } catch (error) {
        // Se conserva en pantalla: lo que está en disco y lo visible deben coincidir.
        set({ errorPersistencia: describirError(error) });
        return;
      }
    }

    revisionEstado += 1;
    set((state) => {
      const restantes = actual
        ? quitarBorradorDeLista(state.borradores, actual.servicioId, actual.usuarioId)
        : [];
      return {
        borrador: restantes[0] ?? null,
        borradores: restantes,
        colaEnvioPendiente: false,
        errorPersistencia: null,
      };
    });
  },

  descartarBorrador: async (servicioId) => {
    const actual = servicioId
      ? (get().borradores.find((b) => b.servicioId === servicioId) ??
        (get().borrador?.servicioId === servicioId ? get().borrador : null))
      : get().borrador;
    if (!actual) return true;
    let cierrePendiente = false;
    try {
      await new BorradorRepository().eliminar(actual.servicioId, actual.usuarioId);
      cierrePendiente = await new EnviosServicioRepository().solicitarCierreSiHayEnviado(actual.servicioId);
    } catch (error) {
      set({ errorPersistencia: describirError(error) });
      return false;
    }
    // Las fotos del borrador descartado no deben quedar en el teléfono ni subirse. Si otra sección ya se finalizó,
    // solo se borran las del borrador (las finalizadas esperan en la cola). Un fallo aquí no revive el borrador: la
    // foto queda DRAFT, que nunca se sube.
    try {
      await new ArchivosLocalRepository().descartarFotosDeServicio(actual.servicioId, {
        soloBorrador: cierrePendiente,
      });
    } catch {
      // Sin consecuencias para el servidor: una foto DRAFT nunca se registra ni se sube.
    }
    revisionEstado += 1;
    set((state) => {
      const restantes = quitarBorradorDeLista(state.borradores, actual.servicioId, actual.usuarioId);
      return {
        borrador: state.borrador?.servicioId === actual.servicioId ? (restantes[0] ?? null) : state.borrador,
        borradores: restantes,
        colaEnvioPendiente: cierrePendiente || state.colaEnvioPendiente,
        errorPersistencia: null,
      };
    });
    return true;
  },

  limpiarErrorPersistencia: () => set({ errorPersistencia: null }),
}));
