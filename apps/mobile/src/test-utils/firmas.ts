import { generarPngFirmaBase64 } from '../features/operaciones/model/firma-png';
import type { FormularioCampo } from '../features/operaciones/model/formulario-campo';
import { conIntegrantes } from '../features/operaciones/model/personal-firmas';

/** Firma PNG válida, generada igual que la del pad de firma. */
export const FIRMA_PNG_PRUEBA = generarPngFirmaBase64([
  [
    { x: 10, y: 20 },
    { x: 80, y: 60 },
    { x: 150, y: 30 },
  ],
]);

/**
 * Deja completos los datos del personal (cargo y DNI) y la firma del técnico responsable, que el cierre exige.
 * Modifica y devuelve el mismo formulario.
 */
export function completarPersonalYFirmaTecnico(f: FormularioCampo): FormularioCampo {
  const nombres = f.personal.length > 0 ? f.personal : ['Técnico de prueba'];
  Object.assign(
    f,
    conIntegrantes(
      f,
      nombres.map((nombre, i) => ({ nombre, cargo: i === 0 ? 'Técnico' : 'Ayudante', dni: String(45678912 + i) })),
    ),
    { firmaTecnico: FIRMA_PNG_PRUEBA },
  );
  return f;
}
