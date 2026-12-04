import { useCallback, useMemo, useRef } from 'react';
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import type { FormularioCampo } from '../../../model/formulario-campo';
import {
  aplicarCeboAEstacion,
  normalizarDrtLocal,
  propagarCeboVisita,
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
}: UseDrtLocalParams) {
  const drtLocal = useMemo(() => normalizarDrtLocal(formulario.drtLocal), [formulario.drtLocal]);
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
      setFormulario((prev) => ({ ...prev, drtLocal: cambio(normalizarDrtLocal(prev.drtLocal)) }));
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
    (numero: number) => {
      if (estaBloqueadaRef.current) return;
      actualizarLocal((previo) =>
        previo.ceboPropio.includes(numero) ? previo : { ...previo, ceboPropio: [...previo.ceboPropio, numero] },
      );
    },
    [actualizarLocal, estaBloqueadaRef],
  );

  /** "Usar el cebo de la visita": la estación vuelve al valor por defecto de la visita. */
  const usarCeboVisita = useCallback(
    (numero: number) => {
      if (estaBloqueadaRef.current) return;
      const cebo = drtLocalRef.current.ceboVisita;
      const sello = meta();
      actualizarLocal((previo) => ({ ...previo, ceboPropio: previo.ceboPropio.filter((n) => n !== numero) }));
      setActa((prev) => ({
        ...prev,
        planillaEstaciones: prev.planillaEstaciones.map((e) => (e.numero === numero ? aplicarCeboAEstacion(e, cebo, sello) : e)),
      }));
    },
    [actualizarLocal, estaBloqueadaRef, meta, setActa],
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
    editarResultado,
    volverAlCalculo,
  };
}
