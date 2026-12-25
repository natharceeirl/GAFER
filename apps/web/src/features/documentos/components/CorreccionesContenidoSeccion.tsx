import { useEdicionContenido } from '../api/use-documentos';
import { etiquetaCampo, textoValor } from '../model/edicion-contenido';

/**
 * Quién corrigió qué en el contenido del informe (Spec §8.4): campo, valor anterior y nuevo, autor, fecha y, tras una
 * reapertura, el Administrador que la autorizó. Sin correcciones no se muestra.
 */
export function CorreccionesContenidoSeccion({ id, habilitada, momento }: { id: string; habilitada: boolean; momento: (iso: string) => string }) {
  const consulta = useEdicionContenido(id, habilitada);
  const correcciones = consulta.data?.correcciones ?? [];
  if (!habilitada || correcciones.length === 0) return null;
  return (
    <section className="documento-seccion" aria-labelledby="correcciones-titulo">
      <h2 id="correcciones-titulo">Correcciones del contenido</h2>
      <ol className="documento-historial" aria-label="Correcciones del contenido">
        {correcciones.map((c, i) => (
          <li key={`${c.fecha}-${c.campo}-${i}`} className="documento-historial__item">
            <span className="documento-historial__cambio">{etiquetaCampo(c.campo)}</span>
            <span className="documento-motivo">{`${textoValor(c.anterior)} → ${textoValor(c.nuevo)}`}</span>
            <span className="documento-meta">
              {c.actorUsuario} · {c.actorRol} ·{' '}
              <time className="tabular" dateTime={c.fecha}>{momento(c.fecha)}</time>
            </span>
            {c.autorizadoPor ? (
              <span className="documento-meta">{`Autorizado por ${c.autorizadoPor.usuario} (${c.autorizadoPor.rol})`}</span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
