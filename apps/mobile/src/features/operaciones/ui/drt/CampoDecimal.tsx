import React, { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { numeroOVacio } from '../../model/numeros';

/**
 * Entrada decimal que conserva lo que el técnico teclea ("12," o "0,") mientras escribe: si el campo mostrara
 * siempre el número ya convertido, la coma se borraría en cada tecla y "12,5" sería imposible de escribir.
 * Solo se resincroniza con `valor` cuando este cambia desde fuera (p. ej. al restaurar un borrador).
 */
export function CampoDecimal({
  valor,
  onCambio,
  vacioComo,
  ...props
}: Omit<React.ComponentProps<typeof TextInput>, 'value' | 'onChangeText' | 'keyboardType'> & {
  valor: number | undefined;
  onCambio: (n: number | undefined) => void;
  /** Valor que el modelo guarda cuando el campo queda vacío (p. ej. 0 en gramos); se muestra como vacío. */
  vacioComo?: number;
}) {
  const aTexto = (v: number | undefined) => (v === undefined || v === vacioComo ? '' : String(v));
  const [texto, setTexto] = useState(() => aTexto(valor));
  useEffect(() => {
    setTexto((actual) => ((numeroOVacio(actual) ?? vacioComo) === valor ? actual : aTexto(valor)));
    // aTexto depende solo de vacioComo, que es constante para cada campo.
  }, [valor, vacioComo]);
  return (
    <TextInput
      {...props}
      keyboardType="decimal-pad"
      value={texto}
      onChangeText={(t) => {
        setTexto(t);
        onCambio(numeroOVacio(t) ?? vacioComo);
      }}
    />
  );
}
