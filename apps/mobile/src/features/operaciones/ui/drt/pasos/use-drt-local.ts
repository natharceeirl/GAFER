import { useCallback, useMemo, useRef } from 'react';
import type { ActaServicioDrtBorrador, ItemEstacionPlanilla } from '@gafer/contracts';
import { claveEstacion } from '../../../model/estaciones-drt';
import type { FormularioCampo } from '../../../model/formulario-campo';
import {
  aplicarCeboAEstacion,
  normalizarDrtLocal,
  propagarCeboVisita,
  renombrarClaveCeboPropio,
  type CampoResultado,
  type CeboVisita,
  type DrtLocal,
} from '../../../model/drt-visita';

export interface UseDrtLocalParams {
  formulario: FormularioCampo;
  setFormulario: React.Dispatch<React.SetStateAction<FormularioCampo>>;
  setActa: React.Dispatch<React.SetStateAction<ActaServicioDrtBorrador>>;
  estaBloqueadaRef: React.MutableRefObject<boolean>;
  tecnicoNombre: string;
  /** Planilla actual: solo sirve para leer el cebo propio guardado en el formato viejo (números sueltos). */
  estaciones?: readonly ItemEstacionPlanilla[];
}

/**
 * Cebo de la visita, cebo propio por estación y totales corregidos a mano. Todo vive en `formulario.drtLocal`
 * (se guarda y restaura con el borrador); los cambios del cebo de la visita se reflejan en las estaciones que lo siguen.
 */
export function useDrtLocal({
  formulario,
  setFormulario,
  setActa,
  estaBloqueadaRef,
  tecnicoNombre,
  estaciones,
}: UseDrtLocalParams) {
  const estacionesRef = useRef(estaciones);
  estacionesRef.current = estaciones;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drtLocal = useMemo(() => normalizarDrtLocal(formulario.drtLocal, estaciones), [formulario.drtLocal, estaciones]);
  const drtLocalRef = useRef<DrtLocal>(drtLocal);
  drtLocalRef.current = drtLocal;
  const ceboVisitaRef = useRef<CeboVisita | undefined>(drtLocal.ceboVisita);
  ceboVisitaRef.current = drtLocal.ceboVisita;

  const meta = useCallback(
    () => ({ actualizadoEn: new Date().toISOString(), actualizadoPor: tecnicoNombre }),
    [tecnicoNombre],
  );

  const actualizarLocal = useCallback(
    (cambio: (previo: DrtLocal) => DrtLocal) => {
      setFormulario((prev) => ({ ...prev, drtLocal: cambio(normalizarDrtLocal(prev.drtLocal, estacionesRef.current)) }));
    },
    [setFormulario],
  );

  const cambiarCeboVisita = useCallback(
    (cambios: Partial<CeboVisita>) => {
      if (estaBloqueadaRef.current) return;
      const anterior = drtLocalRef.current.ceboVisita;
      const propias = drtLocalRef.current.ceboPropio;
      const nuevo: CeboVisita = { ...anterior, ...cambios };
      const sello = meta();
      actualizarLocal((previo) => ({ ...previo, ceboVisita: nuevo }));
      setActa((prev) => ({
        ...prev,
        tipoCebo: nuevo.tipoCebo,
        planillaEstaciones: propagarCeboVisita(prev.planillaEstaciones, anterior, nuevo, propias, sello),
      }));
      // La referencia se adelanta para que una segunda edición antes del próximo render parta del valor nuevo.
      ceboVisitaRef.current = nuevo;
      drtLocalRef.current = { ...drtLocalRef.current, ceboVisita: nuevo };
    },
    [actualizarLocal, estaBloqueadaRef, meta, setActa],
  );

  /** "Cambiar para esta estación": la estación deja de seguir el cebo de la visita. */
  const marcarCeboPropio = useCallback(
    (clave: string) => {
      if (estaBloqueadaRef.current) return;
      actualizarLocal((previo) =>
        previo.ceboPropio.includes(clave) ? previo : { ...previo, ceboPropio: [...previo.ceboPropio, clave] },
      );
    },
    [actualizarLocal, estaBloqueadaRef],
  );

  /** "Usar el cebo de la visita": la estación vuelve al valor por defecto de la visita. */
  const usarCeboVisita = useCallback(
    (clave: string) => {
      if (estaBloqueadaRef.current) return;
      const cebo = drtLocalRef.current.ceboVisita;
      const sello = meta();
      actualizarLocal((previo) => ({ ...previo, ceboPropio: previo.ceboPropio.filter((c) => c !== clave) }));
      setActa((prev) => ({
        ...prev,
        planillaEstaciones: prev.planillaEstaciones.map((e) => (claveEstacion(e) === clave ? aplicarCeboAEstacion(e, cebo, sello) : e)),
      }));
    },
    [actualizarLocal, estaBloqueadaRef, meta, setActa],
  );

  /** Una estación cambió de clave (se ubicó en un plano o se renumeró): su cebo propio no se pierde. */
  const renombrarEstacion = useCallback(
    (anterior: string, nueva: string) => {
      actualizarLocal((previo) => {
        const ceboPropio = renombrarClaveCeboPropio(previo.ceboPropio, anterior, nueva);
        return ceboPropio === previo.ceboPropio ? previo : { ...previo, ceboPropio };
      });
    },
    [actualizarLocal],
  );

  /** El técnico corrige a mano un total de Resultados DRT; queda marcado "editado a mano". */
  const editarResultado = useCallback(
    (campo: CampoResultado, valor: number | undefined) => {
      if (estaBloqueadaRef.current) return;
      actualizarLocal((previo) =>
        previo.resultadosManual.includes(campo)
          ? previo
          : { ...previo, resultadosManual: [...previo.resultadosManual, campo] },
      );
      setActa((prev) => ({ ...prev, [campo]: valor }));
    },
    [actualizarLocal, estaBloqueadaRef, setActa],
  );

  /** "Volver al cálculo": el total vuelve a calcularse desde las estaciones. */
  const volverAlCalculo = useCallback(
    (campo: CampoResultado) => {
      if (estaBloqueadaRef.current) return;
      actualizarLocal((previo) => ({
        ...previo,
        resultadosManual: previo.resultadosManual.filter((c) => c !== campo),
      }));
    },
    [actualizarLocal, estaBloqueadaRef],
  );

  return {
    drtLocal,
    ceboVisitaRef,
    cambiarCeboVisita,
    marcarCeboPropio,
    usarCeboVisita,
    renombrarEstacion,
    editarResultado,
    volverAlCalculo,
  };
}
