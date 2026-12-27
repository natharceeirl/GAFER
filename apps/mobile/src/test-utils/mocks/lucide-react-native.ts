/**
 * Doble de `lucide-react-native` para Vitest (Node): `react-native-svg` necesita el runtime nativo.
 * Cada ícono se pinta como un nodo `Icono` con `nombre` (el nombre de Lucide), para consultarlo en las pruebas.
 * Hay que exportar aquí cada ícono que use `src/shared/ui/Icono.tsx`.
 */
type PropsIcono = Record<string, unknown>;
export type LucideIcon = (props: PropsIcono) => unknown;

const crear =
  (nombre: string): LucideIcon =>
  (props) => ({ type: 'Icono', props: { ...props, nombre } });

export const Camera = crear('Camera');
export const CloudAlert = crear('CloudAlert');
export const CloudCheck = crear('CloudCheck');
export const CloudUpload = crear('CloudUpload');
export const House = crear('House');
export const LogOut = crear('LogOut');
export const RefreshCw = crear('RefreshCw');
export const Maximize = crear('Maximize');
export const Images = crear('Images');
export const List = crear('List');
export const Map = crear('Map');
export const Trash2 = crear('Trash2');
export const Check = crear('Check');
export const ChevronDown = crear('ChevronDown');
export const ChevronLeft = crear('ChevronLeft');
export const ChevronRight = crear('ChevronRight');
export const ChevronUp = crear('ChevronUp');
export const CircleCheck = crear('CircleCheck');
export const CircleDot = crear('CircleDot');
export const Circle = crear('Circle');
export const Info = crear('Info');
export const Minus = crear('Minus');
export const Pencil = crear('Pencil');
export const Plus = crear('Plus');
export const Save = crear('Save');
export const Square = crear('Square');
export const SquareCheck = crear('SquareCheck');
export const Triangle = crear('Triangle');
export const TriangleAlert = crear('TriangleAlert');
export const Undo2 = crear('Undo2');
export const Redo2 = crear('Redo2');
export const User = crear('User');
export const X = crear('X');
