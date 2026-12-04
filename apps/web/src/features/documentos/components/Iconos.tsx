import type { ReactNode, SVGProps } from 'react';

/** Iconos de trazo de Documentos: 16 px, trazo 1.75, color del texto. Decorativos: el texto vecino da el nombre. */
function Icono({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IconoGenerado = () => (
  <Icono>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M5.25 8.25 7.1 10l3.65-3.9" />
  </Icono>
);

export const IconoPendiente = () => (
  <Icono>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M8 4.75V8l2.25 1.5" />
  </Icono>
);

export const IconoError = () => (
  <Icono>
    <path d="M8 1.9 14.6 13.6H1.4Z" />
    <path d="M8 6.25v3.1M8 11.6v.05" />
  </Icono>
);

export const IconoDescargar = () => (
  <Icono>
    <path d="M8 2.25v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.25h10.5" />
  </Icono>
);

export const IconoPestana = () => (
  <Icono>
    <path d="M9.25 2.75h4v4M13.25 2.75 7.5 8.5M11.5 9.5v3.75H2.75V4.5H6.5" />
  </Icono>
);

export const IconoVolver = () => (
  <Icono>
    <path d="M13.25 8H2.75M7 3.75 2.75 8 7 12.25" />
  </Icono>
);

export const IconoDocumento = () => (
  <Icono>
    <path d="M9.5 1.75H4a1 1 0 0 0-1 1v10.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.25Z" />
    <path d="M9.5 1.75v3.5H13M5.5 8.5h5M5.5 11h3.5" />
  </Icono>
);
