const INCIDENCIA = /(?:^|[^\p{L}\p{N}])(?:consumos?|activad[ao]s?|danad[ao]s?|danos?|rot[ao]s?|extraviad[ao]s?|roedor(?:es)?|capturas?|critic[ao]s?)(?=$|[^\p{L}\p{N}])/iu;

/** Ordena las candidatas antes del límite del PDF, conservando el orden de entrada dentro de cada grupo. */
export function priorizarFotosReporteRoedores<T>(
  fotos: readonly T[],
  textosDeFoto: (foto: T) => readonly (string | null | undefined)[],
): T[] {
  const prioritarias: T[] = [];
  const restantes: T[] = [];
  for (const foto of fotos) {
    const tieneIncidencia = textosDeFoto(foto).some((texto) =>
      texto && INCIDENCIA.test(texto.normalize('NFD').replace(/\p{M}/gu, '')),
    );
    (tieneIncidencia ? prioritarias : restantes).push(foto);
  }
  return [...prioritarias, ...restantes];
}
