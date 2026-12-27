import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../../shared/ui';

/** Alto mínimo de los botones de esta sección: 56 dp. */
const ALTO_BOTON = 56;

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
            <TouchableOpacity
              testID={`boton-guardar-firma-habitual-${testIdBase}`}
              onPress={onGuardarHabitual}
              style={[styles.botonSecundarioAncho, styles.botonGuardarHabitual]}
              accessibilityRole="button"
            >
              <Text style={styles.textoSecundario}>Guardar como mi firma habitual</Text>
            </TouchableOpacity>
          ) : null}
          {!bloqueado ? (
            <View style={styles.fila}>
              <TouchableOpacity
                testID={`boton-volver-a-firmar-${testIdBase}`}
                onPress={onCapturar}
                style={styles.botonSecundario}
                accessibilityRole="button"
                accessibilityLabel={`Volver a firmar: ${titulo}`}
              >
                <Text style={styles.textoSecundario}>Volver a firmar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`boton-borrar-firma-${testIdBase}`}
                onPress={onBorrar}
                style={styles.botonBorrar}
                accessibilityRole="button"
                accessibilityLabel={`Borrar firma: ${titulo}`}
              >
                <Text style={styles.textoBorrar}>Borrar firma</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : !bloqueado ? (
        <View style={styles.acciones}>
          <TouchableOpacity
            testID={`boton-firmar-${testIdBase}`}
            onPress={onCapturar}
            style={styles.botonPrimario}
            accessibilityRole="button"
            accessibilityLabel={`Capturar firma: ${titulo}`}
          >
            <Text style={styles.textoPrimario}>Capturar firma</Text>
          </TouchableOpacity>
          {onUsarGuardada ? (
            <TouchableOpacity
              testID={`boton-usar-firma-guardada-${testIdBase}`}
              onPress={onUsarGuardada}
              style={styles.botonSecundarioAncho}
              accessibilityRole="button"
              accessibilityLabel="Usar mi firma guardada"
            >
              <Text style={styles.textoSecundario}>Usar mi firma guardada</Text>
            </TouchableOpacity>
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
    gap: 8,
    marginTop: 8,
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
  botonPrimario: {
    minHeight: ALTO_BOTON,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.marca,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  textoPrimario: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marcaInk,
  },
  botonSecundario: {
    flex: 1,
    minHeight: ALTO_BOTON,
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    borderColor: TOKENS.marca,
    backgroundColor: TOKENS.panel,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  botonSecundarioAncho: {
    minHeight: ALTO_BOTON,
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    borderColor: TOKENS.marca,
    backgroundColor: TOKENS.panel,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  botonGuardarHabitual: {
    width: '100%',
    marginBottom: 8,
  },
  textoSecundario: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  botonBorrar: {
    minHeight: ALTO_BOTON,
    minWidth: ALTO_BOTON,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBorrar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.rojo,
  },
  textoError: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 6,
  },
});
