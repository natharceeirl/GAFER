import React from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CloudAlert,
  CloudCheck,
  CloudUpload,
  Images,
  List,
  Map as MapaIcono,
  House,
  LogOut,
  Maximize,
  Redo2,
  RefreshCw,
  Trash2,
  CircleDot,
  Circle,
  Info,
  Minus,
  Pencil,
  Plus,
  Save,
  Square,
  SquareCheck,
  Triangle,
  TriangleAlert,
  Undo2,
  User,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { TOKENS } from '../theme/tokens';

/**
 * Íconos de la interfaz (Lucide). Un solo punto de entrada: los componentes piden un nombre del mapa cerrado
 * y un tamaño de token, así toda la app comparte trazo, tamaños y color. Para sumar un ícono, agréguelo aquí
 * y en `src/test-utils/mocks/lucide-react-native.ts`.
 */
export const ICONOS = {
  guardar: Save,
  editar: Pencil,
  confirmar: Check,
  cerrar: X,
  mas: Plus,
  menos: Minus,
  siguiente: ChevronRight,
  anterior: ChevronLeft,
  desplegar: ChevronDown,
  plegar: ChevronUp,
  advertencia: TriangleAlert,
  info: Info,
  completo: CircleCheck,
  circulo: Circle,
  enCurso: CircleDot,
  casilla: Square,
  casillaMarcada: SquareCheck,
  triangulo: Triangle,
  camara: Camera,
  centrar: Maximize,
  reintentar: RefreshCw,
  inicio: House,
  salir: LogOut,
  galeria: Images,
  eliminar: Trash2,
  envioOk: CloudCheck,
  envioPendiente: CloudUpload,
  envioError: CloudAlert,
  lista: List,
  mapa: MapaIcono,
  deshacer: Undo2,
  rehacer: Redo2,
  usuario: User,
} as const satisfies Record<string, LucideIcon>;

export type NombreIcono = keyof typeof ICONOS;

/** Tamaños fijos (dp): sm junto a texto de 13-15, md en botones y filas, lg en controles que van solos. */
export const TAMANOS_ICONO = { sm: 16, md: 20, lg: 24 } as const;
export type TamanoIcono = keyof typeof TAMANOS_ICONO;

export interface IconoProps {
  nombre: NombreIcono;
  tamano?: TamanoIcono;
  /** Por defecto, la tinta del tema. Úsese el mismo color que el texto contiguo. */
  color?: string;
  testID?: string;
}

/** Fila ícono + texto: el ícono va a la altura del texto contiguo, separado por 6 dp. */
export const estiloFilaIcono = { flexDirection: 'row', alignItems: 'center', gap: 6 } as const;

/**
 * Decorativo siempre: la etiqueta accesible la lleva el botón o la fila que lo contiene, así que el lector de
 * pantalla no lo anuncia.
 */
export const Icono: React.FC<IconoProps> = ({ nombre, tamano = 'md', color = TOKENS.ink, testID }) => {
  const Componente = ICONOS[nombre];
  return (
    <Componente
      testID={testID}
      size={TAMANOS_ICONO[tamano]}
      color={color}
      strokeWidth={tamano === 'lg' ? 1.75 : 2}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
};
