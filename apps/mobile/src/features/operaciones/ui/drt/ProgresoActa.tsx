import React from 'react';
import { ProgresoPasos, type ProgresoPasosProps } from '../pasos/ProgresoPasos';

export type ProgresoActaProps = Omit<ProgresoPasosProps, 'tituloLista'>;

export const ProgresoActa: React.FC<ProgresoActaProps> = (props) => (
  <ProgresoPasos {...props} tituloLista="Pasos del acta" />
);
