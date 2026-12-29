import { LeyendaObligatorios } from '../../../shared/ui/molecules/FormFields';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useConfiguracionSistema } from '../api/use-configuracion';
import { ErrorLectura } from '../components/ErrorLectura';
import { ConfiguracionSeccion } from './ConfiguracionSeccion';
import { EmpresaSeccion } from './EmpresaSeccion';

/**
 * Lo que identifica a GAFER en los PDF: datos de la empresa a la izquierda; firma, resolución y licencia a la derecha.
 * Cada formulario conserva su botón, que dice qué guarda. El Supervisor solo lee la firma y la resolución.
 */
export function EmpresaFirmaSeccion({ soloLectura }: { soloLectura: boolean }) {
  const configuracion = useConfiguracionSistema();

  if (configuracion.isPending) return <EstadoCargando mensaje="Cargando datos de la empresa y firma…" />;
  if (configuracion.isError) {
    return <ErrorLectura error={configuracion.error} recurso="los datos de la empresa y la firma" onReintentar={() => void configuracion.refetch()} />;
  }
  if (soloLectura) return <ConfiguracionSeccion soloLectura />;

  return (
    <div className="mant-seccion">
      <LeyendaObligatorios />
      <div className="mant-empresa">
        <EmpresaSeccion />
        <ConfiguracionSeccion />
      </div>
    </div>
  );
}
