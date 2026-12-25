import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  ActividadDrt,
  EspecieRoedorDrt,
  TipoCeboDrt,
  TipoTrampaDrt,
} from '@gafer/contracts';
import type { OpcionChip } from '../../../../../shared/ui';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { etiquetasCebo, opcionesCebo, useEtiquetasFormulario } from '../../../model/etiquetas-formulario';

export const LABELS_ACTIVIDAD: Record<ActividadDrt, string> = {
  EVALUACION: 'Evaluación',
  INSTALACION: 'Instalación',
  MONITOREO: 'Monitoreo',
  EMERGENCIA: 'Emergencia',
};

/** Etiquetas de fábrica de los tipos de cebo; las vigentes (editables en Mantenimiento, §13) las da `useLabelsCebo`. */
export const LABELS_CEBO: Record<TipoCeboDrt, string> = etiquetasCebo(null);

/** Etiquetas vigentes de los tipos de cebo (última configuración descargada). */
export function useLabelsCebo(): Record<TipoCeboDrt, string> {
  const etiquetas = useEtiquetasFormulario((s) => s.etiquetas);
  return useMemo(() => etiquetasCebo(etiquetas), [etiquetas]);
}

/** Opciones de tipo de cebo con las etiquetas vigentes, en el orden de Mantenimiento. */
export function useOpcionesCebo(): OpcionChip<TipoCeboDrt>[] {
  const etiquetas = useEtiquetasFormulario((s) => s.etiquetas);
  return useMemo(() => opcionesCebo(etiquetas), [etiquetas]);
}

export const LABELS_TRAMPA: Record<TipoTrampaDrt, string> = {
  MECANICA: 'Mecánica',
  PEGATINA: 'Pegatina',
  JAULA: 'Jaula',
  NINGUNA: 'Ninguna',
};

export const LABELS_ROEDOR: Record<EspecieRoedorDrt, string> = {
  R_RATTUS: 'R. rattus (Tejado)',
  R_NORVEGICUS: 'R. norvegicus (Alcantarilla)',
  MUS_MUSCULUS: 'Mus musculus (Casero)',
};

/** Opciones de fábrica (sin configuración descargada). */
export const OPCIONES_CEBO: OpcionChip<TipoCeboDrt>[] = opcionesCebo(null);

export type CantidadTexto = '1' | '5' | '10';

export const OPCIONES_CANTIDAD: OpcionChip<CantidadTexto>[] = [
  { valor: '1', etiqueta: '1' },
  { valor: '5', etiqueta: '5' },
  { valor: '10', etiqueta: '10' },
];

/** Texto de un campo numérico: vacío mientras el técnico no lo haya llenado. */
export function textoNumero(valor: number | undefined): string {
  return valor === undefined ? '' : String(valor);
}

/** Entero de un campo de conteo: solo dígitos, sin decimales ni signos; undefined si está vacío. */
export function enteroOVacio(texto: string): number | undefined {
  const digitos = texto.replace(/\D/g, '');
  return digitos === '' ? undefined : Number(digitos);
}

export const pasosDrtStyles = StyleSheet.create({
  pasoCuerpo: {
    gap: TOKENS.esp.xs,
  },
  instruccionTexto: {
    ...fuente('400'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.sm,
  },
  campoEtiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginBottom: TOKENS.esp.xs,
    marginTop: TOKENS.esp.sm,
  },
  inputTexto: {
    ...fuente('400'),
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  inputBloqueado: {
    backgroundColor: TOKENS.panel,
    color: TOKENS.inkFaint,
  },
  inputConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 2,
  },
  grupoConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.xs,
    backgroundColor: TOKENS.rojoInk,
  },
  textoErrorCampo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 4,
  },
  controlBloqueado: {
    opacity: 0.55,
  },
  filaInputs: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
  },
  columnaInput: {
    flex: 1,
  },
  chipsContenedor: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
    marginTop: TOKENS.esp.xs,
    marginBottom: TOKENS.esp.sm,
  },
  chip: {
    minHeight: TOKENS.toque,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  chipActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  chipTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  chipTextoActivo: {
    color: TOKENS.sobreColor,
  },
  botonAutoSuma: {
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    borderRadius: TOKENS.radius,
    marginTop: TOKENS.esp.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoAutoSuma: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.verde,
  },
  contenedorPrimeraVisita: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
    gap: TOKENS.esp.sm,
  },
  filaPrimeraVisita: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
  },
  etiquetaPrimeraVisita: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  chipsContenedorCompacto: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  chipCompacto: {
    minHeight: TOKENS.toque,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  chipCompactoTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  chipCompactoTextoActivo: {
    color: TOKENS.sobreColor,
  },
  chipCompactoActivoVerde: {
    backgroundColor: TOKENS.verde,
    borderColor: TOKENS.verde,
  },
  bannerPrimeraVisita: {
    backgroundColor: TOKENS.verdeInk,
    borderColor: TOKENS.verde,
    borderWidth: 1,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.sm,
  },
  bannerPrimeraVisitaTexto: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.verde,
    ...fuente('600'),
  },
  panelAgregarEstaciones: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    marginBottom: TOKENS.esp.sm,
  },
  agregarEstacionesTitulo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.ink,
    marginBottom: TOKENS.esp.sm,
  },
  agregarEstacionesFila: {
    flexDirection: 'row',
    gap: TOKENS.esp.sm,
    marginBottom: TOKENS.esp.sm,
  },
  botonAgregarEstacionGrande: {
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  textoBotonAgregarGrande: {
    color: TOKENS.marcaInk,
    ...fuente('800'),
    fontSize: TOKENS.fs.cuerpo,
  },
  botonCopiarCebo: {
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.infoInk,
    borderColor: TOKENS.info,
    borderWidth: 1,
    borderRadius: TOKENS.radius,
    paddingVertical: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.md,
    marginTop: TOKENS.esp.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoBotonCopiarCebo: {
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.info,
    ...fuente('800'),
  },
});
