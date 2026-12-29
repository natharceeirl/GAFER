import { useEffect, useState } from 'react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { SelectorArchivo } from '../../../shared/ui/molecules/SelectorArchivo';
import { descargarPdf } from '../api/almacenamiento-api';
import { useAbrirPdf, useSubirPdf } from '../api/use-almacenamiento';
import { validarPdf, type CarpetaPdf } from '../model/validaciones';
import './campo-pdf.css';

interface Props {
  id: string;
  etiqueta: string;
  carpeta: CarpetaPdf;
  /** Clave del PDF disponible para el formulario; vacía mientras no se haya subido uno. */
  clave: string;
  /** Cuando el formulario guarda la clave por separado, habilita su estado y la vista previa. */
  claveGuardada?: string;
  onCambiar: (clave: string) => void;
  /** Avisa al formulario cuándo hay una subida en curso, para que no se guarde a medias. */
  onSubiendoCambio?: (subiendo: boolean) => void;
  nombreDescarga?: string;
  deshabilitado?: boolean;
  obligatorio?: boolean;
  /** Error del formulario sobre este campo (falta el archivo, o lo rechazó el servidor). */
  error?: string;
}

function VisorPdf({ clave, etiqueta }: { clave: string; etiqueta: string }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let activo = true;
    let urlTemporal: string | undefined;

    async function cargar() {
      try {
        const pdf = await descargarPdf(clave);
        if (!activo) return;
        urlTemporal = URL.createObjectURL(pdf.slice(0, pdf.size, 'application/pdf'));
        setUrl(urlTemporal);
      } catch (error) {
        if (activo) setError(mensajeDeError(error));
      }
    }

    void cargar();
    return () => {
      activo = false;
      if (urlTemporal) URL.revokeObjectURL(urlTemporal);
    };
  }, [clave]);

  if (error) return <p className="mant-pdf__error" role="alert">{error}</p>;
  if (!url) return <p className="mant-pdf__estado" role="status">Cargando vista previa…</p>;
  return <iframe className="mant-pdf__visor" src={url} title={`Vista previa: ${etiqueta}`} />;
}

function VistaPreviaPdf({ clave, etiqueta }: { clave: string; etiqueta: string }) {
  const [abierta, setAbierta] = useState(false);

  return (
    <details className="mant-pdf__vista" onToggle={(e) => setAbierta(e.currentTarget.open)}>
      <summary>Ver vista previa</summary>
      {abierta && <VisorPdf clave={clave} etiqueta={etiqueta} />}
    </details>
  );
}

/**
 * Campo de PDF de Mantenimiento. Al elegir el archivo lo valida (tipo y tamaño),
 * lo sube de inmediato al almacenamiento y entrega la clave al formulario; si la subida falla se puede reintentar.
 */
export function CampoPdf({ id, etiqueta, carpeta, clave, claveGuardada, onCambiar, onSubiendoCambio, nombreDescarga, deshabilitado, obligatorio, error }: Props) {
  const subir = useSubirPdf();
  const abrir = useAbrirPdf(nombreDescarga);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subido, setSubido] = useState<{ clave: string; nombre: string } | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);

  useEffect(() => {
    onSubiendoCambio?.(subir.isPending);
  }, [subir.isPending, onSubiendoCambio]);

  function subirArchivo(elegido: File) {
    abrir.reset();
    subir.mutate(
      { archivo: elegido, carpeta },
      {
        onSuccess: (nuevaClave) => {
          setSubido({ clave: nuevaClave, nombre: elegido.name });
          onCambiar(nuevaClave);
        },
      },
    );
  }

  function elegir(elegido: File) {
    subir.reset();
    const problema = validarPdf(elegido);
    setErrorArchivo(problema);
    if (problema) {
      setArchivo(null);
      return;
    }
    setArchivo(elegido);
    subirArchivo(elegido);
  }

  const problema = errorArchivo ?? (subir.isError ? mensajeDeError(subir.error) : abrir.isError ? mensajeDeError(abrir.error) : null);
  const muestraGuardado = claveGuardada !== undefined;
  const pendiente = muestraGuardado && (subir.isPending || Boolean(clave && clave !== claveGuardada));
  const guardado = muestraGuardado && Boolean(clave && clave === claveGuardada);
  const nombreActual = subir.isPending
    ? `Subiendo ${archivo?.name ?? 'el archivo'}…`
    : !clave
      ? null
      : subido?.clave === clave
        ? subido.nombre
        : nombreDescarga ?? 'PDF guardado';

  return (
    <Campo id={id} label={etiqueta} error={error} ancho="completo" obligatorio={obligatorio}>
      <SelectorArchivo
        {...ariaError(id, error)}
        accept="application/pdf"
        required={obligatorio && !clave}
        tieneArchivo={Boolean(clave) || subir.isPending}
        nombreActual={nombreActual}
        textoElegir="Elegir PDF"
        textoReemplazar="Reemplazar PDF"
        onElegir={elegir}
        disabled={subir.isPending || deshabilitado}
        estado={
          pendiente ? (
            <span className="mant-pdf__estado" role="status">
              <span className="mant-pdf__badge mant-pdf__badge--pendiente">Pendiente</span>
              <span>Nuevo archivo seleccionado (guarde los cambios para aplicarlo)</span>
            </span>
          ) : guardado ? (
            <span className="mant-pdf__estado" role="status">
              <span className="mant-pdf__badge mant-pdf__badge--guardado">Guardado</span>
              <span>Archivo actual guardado</span>
            </span>
          ) : null
        }
        acciones={
          clave && !subir.isPending ? (
            <Button type="button" variant="secondary" onClick={() => abrir.mutate(clave)} disabled={abrir.isPending || deshabilitado}>
              {nombreDescarga ? 'Descargar PDF' : 'Ver PDF'}
            </Button>
          ) : null
        }
        vistaPrevia={clave && !subir.isPending ? <VistaPreviaPdf key={clave} clave={clave} etiqueta={etiqueta} /> : null}
      />
      {problema ? (
        <div className="mant-pdf__error" role="alert">
          <span>{problema}</span>
          {subir.isError && archivo ? (
            <Button type="button" variant="secondary" onClick={() => subirArchivo(archivo)} disabled={deshabilitado}>
              Reintentar
            </Button>
          ) : null}
        </div>
      ) : null}
    </Campo>
  );
}
