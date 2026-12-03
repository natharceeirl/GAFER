/** Nombres para mostrar del registro de auditoría (GAF-75). Un valor desconocido se muestra tal cual. */
export const NOMBRE_ROL_AUDITORIA: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor',
  TECNICO_OPERADOR: 'Técnico Operador',
};

export const NOMBRE_MODULO: Record<string, string> = {
  MANTENIMIENTO: 'Mantenimiento',
  OPERACIONES: 'Operaciones',
  DOCUMENTOS: 'Documentos',
  CONFIGURACION: 'Configuración',
  PERSONAL: 'Personal',
  AUTH: 'Acceso',
  INVENTARIO: 'Inventario',
  AUDITORIA: 'Auditoría',
};

export function nombreDe(nombres: Record<string, string>, valor: string): string {
  return nombres[valor.toUpperCase()] ?? valor;
}

const dos = (n: string) => n.padStart(2, '0');

/** "AAAA-MM-DD HH:MM:SS" en hora de Lima, la misma zona con la que el API filtra por fechas. */
export function fechaHoraLima(iso: string): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${partes.year}-${dos(partes.month)}-${dos(partes.day)} ${dos(partes.hour)}:${dos(partes.minute)}:${dos(partes.second)}`;
}
