/**
 * GAFER Design Tokens para App Móvil
 * Dirección de diseño: "Garita de control industrial", legible al sol y con guantes.
 * Mantiene coherencia cromática y de identidad con la web (apps/web/src/shared/ui/tokens.css).
 *
 * Reglas de uso (Fase A de la auditoría UX):
 * - Todo texto sobre una superficie usa un par con contraste >= 4.5:1 (anotado junto a cada tinta).
 * - Ningún control táctil mide menos de TOKENS.toque (48 dp); las acciones principales usan toquePrincipal.
 * - El contenido que el técnico lee o escribe va en fs.cuerpo o mayor; fs.nota solo para distintivos y pies.
 */

export const TOKENS = {
  // Superficies industriales: piedra cálida y paneles de control
  bg: '#d3cec5',
  panel: '#e6e2db',
  panelRaised: '#f2efea',
  rule: '#b9b2a8',
  ruleStrong: '#8e867d',

  // Tintas de alto contraste para lectura en exteriores y luz de sol
  ink: '#0f1110',
  inkSoft: '#3f3b37', // 7.1:1 sobre bg
  inkFaint: '#4f4944', // 6.9:1 sobre panel, 5.7:1 sobre bg
  placeholder: '#736b63', // ~4.5:1 sobre panelRaised; solo para textos de ayuda de campos, nunca para valores reales

  // Marca GAFER oficial (verde bosque de marca y hoja)
  marca: '#056138',
  marcaInk: '#eef5ef', // 6.8:1 sobre marca
  marcaInkSoft: '#cfe6d3', // 5.7:1 sobre marca: textos secundarios de la cabecera
  marcaBorde: '#034527',
  hoja: '#8fb961', // solo decorativo (líneas, indicadores); nunca como texto sobre marca

  // Información técnica
  info: '#2f5a8c', // 5.5:1 sobre panel; 7.1:1 con texto blanco
  infoInk: '#eef3fa',

  // Semáforo operacional (Mapa Murino y estados de inspección).
  // Tinta = texto o relleno; *Ink = fondo suave de la misma familia (contraste >= 6:1 entre ambos).
  verde: '#056138',
  verdeInk: '#e8f2ea',
  amarillo: '#6e5210',
  amarilloInk: '#fbf3e1',
  amarilloRelleno: '#e0b84a', // relleno de distintivo con texto ink (10:1)
  naranja: '#8a3d15',
  naranjaInk: '#fbeee1',
  rojo: '#9c2c21',
  rojoInk: '#fbe9e6',
  rojoBorde: '#7a1f16',

  // Texto sobre rellenos de color (verde, naranja, rojo, info): >= 7:1
  sobreColor: '#ffffff',

  // Geometría industrial: bordes precisos tipo chapa/ficha técnica
  radiusSm: 2,
  radius: 4,
  radiusMd: 6,

  // Tamaños táctiles (dp). Con guantes, 48 es el mínimo absoluto.
  toque: 48,
  toquePrincipal: 52,
  /** hitSlop para íconos pequeños que no pueden crecer visualmente. */
  hitSlop: { top: 12, bottom: 12, left: 12, right: 12 },

  // Espaciado (dp)
  esp: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },

  // Escala tipográfica (px). Mínimo de contenido: cuerpo (15).
  fs: {
    nota: 12, // distintivos, pies, metadatos
    etiqueta: 13, // etiquetas de campo
    cuerpo: 15, // contenido, valores y entradas
    destacado: 17, // títulos de tarjeta y de sección
    titulo: 20, // título de pantalla
    display: 24,
  },
} as const;
