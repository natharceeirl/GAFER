import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Button, Icono, estiloFilaIcono } from '../../../../shared/ui';

export interface QuienFirma {
  nombre: string;
  cargo: string;
}

interface BloqueFirmaProps {
  testIdBase: string;
  titulo: string;
  obligatoria: boolean;
  quien: QuienFirma | null;
  firma: string | null | undefined;
  error: string | null;
  bloqueado: boolean;
  onCapturar: () => void;
  onBorrar: () => void;
  /** Solo el técnico: reutilizar la firma que ya guardó en este teléfono. */
  onUsarGuardada?: () => void;
  onGuardarHabitual?: () => void;
  esFirmaHabitual?: boolean;
}

const BloqueFirma: React.FC<BloqueFirmaProps> = ({
  testIdBase,
  titulo,
  obligatoria,
  quien,
  firma,
  error,
  bloqueado,
  onCapturar,
  onBorrar,
  onUsarGuardada,
  onGuardarHabitual,
  esFirmaHabitual,
}) => {
  const pie = quien ? [quien.nombre, quien.cargo].filter(Boolean).join(' · ') : '';
  return (
    <View testID={`firma-${testIdBase}`} style={[styles.bloque, error ? styles.bloqueConError : null]}>
      <Text style={styles.titulo}>
        {titulo}
        {obligatoria ? ' (*)' : ' (opcional)'}
      </Text>
      {pie ? <Text style={styles.pie}>{pie}</Text> : null}

      {firma ? (
        <View style={styles.registrada}>
          <View style={styles.marco}>
            <Image
              testID={`preview-firma-${testIdBase}`}
              source={{ uri: firma }}
              style={styles.imagen}
              resizeMode="contain"
              accessibilityLabel={`Vista previa de la firma: ${titulo}`}
            />
          </View>
          <View style={[estiloFilaIcono, styles.filaRegistrada]}>
            <Icono nombre="confirmar" tamano="sm" color={TOKENS.verde} />
            <Text accessibilityLiveRegion="polite" style={styles.textoRegistrada}>
              {esFirmaHabitual ? 'Firma habitual registrada' : 'Firma registrada'}
            </Text>
          </View>
          {!bloqueado && onGuardarHabitual ? (
            <Button
              testID={`boton-guardar-firma-habitual-${testIdBase}`}
              titulo="Guardar como mi firma habitual"
              variante="secundario"
              onPress={onGuardarHabitual}
              style={styles.botonAncho}
            />
          ) : null}
          {!bloqueado ? (
            <View style={styles.fila}>
              <Button
                testID={`boton-volver-a-firmar-${testIdBase}`}
                titulo="Volver a firmar"
                variante="secundario"
                onPress={onCapturar}
                style={styles.botonFila}
                accessibilityLabel={`Volver a firmar: ${titulo}`}
              />
              <Button
                testID={`boton-borrar-firma-${testIdBase}`}
                titulo="Borrar firma"
                variante="secundario"
                onPress={onBorrar}
                style={styles.botonFila}
                textoStyle={styles.textoBorrar}
                accessibilityLabel={`Borrar firma: ${titulo}`}
              />
            </View>
          ) : null}
        </View>
      ) : !bloqueado ? (
        <View style={styles.acciones}>
          <Button
            testID={`boton-firmar-${testIdBase}`}
            titulo="Capturar firma"
            onPress={onCapturar}
            accessibilityLabel={`Capturar firma: ${titulo}`}
          />
          {onUsarGuardada ? (
            <Button
              testID={`boton-usar-firma-guardada-${testIdBase}`}
              titulo="Usar mi firma guardada"
              variante="secundario"
              onPress={onUsarGuardada}
            />
          ) : null}
        </View>
      ) : null}
      {error ? <Text style={styles.textoError}>{error}</Text> : null}
    </View>
  );
};

export interface FirmasPersonalProps {
  tecnico: QuienFirma | null;
  firmaTecnico: string | null | undefined;
  hayFirmaGuardada: boolean;
  esFirmaHabitual: boolean;
  onGuardarFirmaHabitual?: () => void;
  /** Integrante con cargo Supervisor de campo; sin él no se pide la firma del supervisor. */
  supervisor: QuienFirma | null;
  firmaSupervisor: string | null | undefined;
  errorTecnico: string | null;
  errorSupervisor: string | null;
  bloqueado?: boolean;
  onCapturarTecnico: () => void;
  onUsarFirmaGuardada: () => void;
  onBorrarTecnico: () => void;
  onCapturarSupervisor: () => void;
  onBorrarSupervisor: () => void;
}

/** Firmas del acta del personal: técnico responsable (obligatoria) y supervisor de campo (opcional). */
export const FirmasPersonal: React.FC<FirmasPersonalProps> = ({
  tecnico,
  firmaTecnico,
  hayFirmaGuardada,
  esFirmaHabitual,
  onGuardarFirmaHabitual,
  supervisor,
  firmaSupervisor,
  errorTecnico,
  errorSupervisor,
  bloqueado = false,
  onCapturarTecnico,
  onUsarFirmaGuardada,
  onBorrarTecnico,
  onCapturarSupervisor,
  onBorrarSupervisor,
}) => (
  <View testID="firmas-personal" style={styles.contenedor}>
    <BloqueFirma
      testIdBase="tecnico"
      titulo="Firma del técnico responsable"
      obligatoria
      quien={tecnico}
      firma={firmaTecnico}
      error={errorTecnico}
      bloqueado={bloqueado}
      onCapturar={onCapturarTecnico}
      onBorrar={onBorrarTecnico}
      onUsarGuardada={hayFirmaGuardada ? onUsarFirmaGuardada : undefined}
      onGuardarHabitual={onGuardarFirmaHabitual}
      esFirmaHabitual={esFirmaHabitual}
    />
    {supervisor ? (
      <BloqueFirma
        testIdBase="supervisor"
        titulo="Firma del supervisor de campo"
        obligatoria={false}
        quien={supervisor}
        firma={firmaSupervisor}
        error={errorSupervisor}
        bloqueado={bloqueado}
        onCapturar={onCapturarSupervisor}
        onBorrar={onBorrarSupervisor}
      />
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  contenedor: {
    gap: 12,
    marginTop: 12,
  },
  bloque: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: 12,
  },
  bloqueConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    backgroundColor: TOKENS.rojoInk,
  },
  titulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  pie: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginTop: 2,
    marginBottom: 8,
  },
  acciones: {
    gap: TOKENS.esp.xs,
    marginTop: TOKENS.esp.xs,
  },
  registrada: {
    marginTop: 8,
    backgroundColor: TOKENS.verdeInk,
    borderWidth: 1,
    borderColor: TOKENS.verde,
    borderRadius: TOKENS.radius,
    padding: 12,
    alignItems: 'center',
  },
  marco: {
    width: '100%',
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: 8,
    marginBottom: 8,
  },
  imagen: {
    width: '100%',
    height: 120,
  },
  textoRegistrada: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.verde,
  },
  filaRegistrada: {
    marginBottom: 6,
  },
  fila: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  botonFila: {
    flex: 1,
    paddingHorizontal: TOKENS.esp.sm,
  },
  botonAncho: {
    width: '100%',
  },
  textoBorrar: {
    color: TOKENS.rojo,
  },
  textoError: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 6,
  },
});
