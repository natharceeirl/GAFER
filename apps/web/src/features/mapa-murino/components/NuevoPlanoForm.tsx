import { useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { useCrearPlano } from '../api/use-mapa';
import type { PlanoVista } from '../model/mapa-mapper';
import type { Punto } from '../model/aura';
import { TerrenoCanvas } from './TerrenoCanvas';

interface Props {
  proyectoId: string;
  onCreado: (plano: PlanoVista) => void;
  onCancelar: () => void;
}

/** Los 400 traen un mensaje por campo; el resto (409 por límite o nombre repetido) un único mensaje del servidor. */
function mensajesDe(error: unknown): string[] {
  return error instanceof ErrorApi ? error.mensajes : [mensajeDeError(error)];
}

/**
 * Alta de un plano: nombre y contorno del terreno, que se traza punto por punto. Las estaciones no se ubican
 * aquí: las registra el técnico en cada visita.
 */
export function NuevoPlanoForm({ proyectoId, onCreado, onCancelar }: Props) {
  const crear = useCrearPlano();
  const [nombre, setNombre] = useState('');
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [cerrado, setCerrado] = useState(false);
  const [faltaNombre, setFaltaNombre] = useState(false);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (nombre.trim() === '') {
      setFaltaNombre(true);
      return;
    }
    setFaltaNombre(false);
    crear.mutate({ proyectoId, datos: { nombre, puntos, cerrado } }, { onSuccess: onCreado });
  }

  const errores = faltaNombre ? ['Escriba el nombre del plano.'] : crear.isError ? mensajesDe(crear.error) : [];

  return (
    <form className="mapa-nuevo-plano" onSubmit={enviar} noValidate>
      <label className="mapa-selector">
        <span>Nombre del plano</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} placeholder="Planta baja" />
      </label>

      <p className="mapa-terreno__ayuda">
        Marque el contorno del local punto por punto y vuelva a hacer clic en el primer punto para cerrarlo. El contorno solo se puede dibujar
        al crear el plano: después no se agrega ni se modifica. Si lo deja vacío, el plano se crea sin contorno.
      </p>
      <TerrenoCanvas
        puntos={puntos}
        cerrado={cerrado}
        estaciones={[]}
        seleccionadaId={null}
        onAgregarPunto={(punto) => setPuntos((prev) => [...prev, punto])}
        onCerrarTerreno={() => setCerrado(true)}
        onDeshacerPunto={() => setPuntos((prev) => prev.slice(0, -1))}
        onReabrirTerreno={() => setCerrado(false)}
        onLimpiarPlano={() => {
          setPuntos([]);
          setCerrado(false);
        }}
        onColocar={() => {}}
        onSeleccionar={() => {}}
      />

      {errores.length > 0 ? (
        <div className="mapa-aviso mapa-aviso--error" role="alert">
          {errores.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      ) : null}

      <div className="mapa-base__acciones">
        <Button type="submit" disabled={crear.isPending}>
          {crear.isPending ? 'Creando…' : 'Crear plano'}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancelar} disabled={crear.isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
