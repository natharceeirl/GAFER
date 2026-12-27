import { create } from 'zustand';

type TipoToast = 'exito' | 'error' | 'info';

export interface AvisoToast {
  id: number;
  tipo: TipoToast;
  mensaje: string;
  vence: number;
}

export const useToasts = create<{ toasts: AvisoToast[] }>(() => ({ toasts: [] }));

let siguienteId = 0;

function publicar(tipo: TipoToast, mensaje: string) {
  const aviso = { id: ++siguienteId, tipo, mensaje, vence: Date.now() + 4500 };
  useToasts.setState(({ toasts }) => ({ toasts: [...toasts, aviso] }));
}

export const toast = {
  exito: (mensaje: string) => publicar('exito', mensaje),
  error: (mensaje: string) => publicar('error', mensaje),
  info: (mensaje: string) => publicar('info', mensaje),
};

export function cerrarToast(id: number) {
  useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((aviso) => aviso.id !== id) }));
}
