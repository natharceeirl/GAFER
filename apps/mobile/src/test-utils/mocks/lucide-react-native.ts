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
export const X = crear('X');
