import type { ButtonHTMLAttributes } from 'react';
import './button.css';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
  /** `chico` para acciones dentro de un formulario, junto a los campos. */
  tamano?: 'normal' | 'chico';
};

export function Button({ variant = 'primary', tamano = 'normal', className, ...props }: ButtonProps) {
  return <button className={['btn', `btn--${variant}`, tamano === 'chico' && 'btn--chico', className].filter(Boolean).join(' ')} {...props} />;
}
