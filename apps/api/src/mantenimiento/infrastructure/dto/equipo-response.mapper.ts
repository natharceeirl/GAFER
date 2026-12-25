import { Equipo } from '../../domain/equipo';
import { EquipoResponseDto } from './mantenimiento-response.dto';

/** Respuesta única de los endpoints de equipo: alta, consulta, lista, edición y cambio de estado. */
export function equipoAResponse(equipo: Equipo): EquipoResponseDto {
  return {
    id: equipo.id,
    codigoInterno: equipo.codigoInterno,
    nombre: equipo.nombre,
    tipo: equipo.tipo,
    marcaModelo: equipo.marcaModelo,
    estadoOperativo: equipo.getEstadoOperativo(),
    fechaAdquisicion: equipo.fechaAdquisicion,
    ultimoMantenimiento: equipo.ultimoMantenimiento,
    proximoMantenimiento: equipo.proximoMantenimiento,
    observaciones: equipo.observaciones,
  };
}
