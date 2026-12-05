import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { TipoServicio } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../../shared/ui';
import {
  EPP_LRA,
  EPP_LTG,
  ESTADOS_DISPOSITIVO_INSECTOS,
  HERRAMIENTAS_LRA,
  HERRAMIENTAS_LTG,
  INSECTOS_OBJETIVO,
  OBJETIVOS_DESINFECCION,
  TIPOS_RESERVORIO,
  UBICACIONES_RESERVORIO,
  detalleServicioDe,
  type DetalleServicio,
  type DispositivoInsectos,
} from '../../model/detalle-servicio';
import { CampoDecimal } from '../drt/CampoDecimal';

export interface DetalleServicioProps {
  tipoServicio: TipoServicio;
  detalle: DetalleServicio | undefined;
  onCambio: (detalle: DetalleServicio) => void;
  /** Mensaje de error del campo (claves `detalle.*`), o `null`. */
  errorCampo: (clave: string) => string | null;
}

function alternar(lista: readonly string[], valor: string): string[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
}

let secuencia = 0;
function nuevoId(): string {
  secuencia += 1;
  return `disp-${Date.now().toString(36)}-${secuencia}`;
}

interface ChipsProps {
  clave: string;
  titulo: string;
  opciones: readonly string[];
  marcados: readonly string[];
  /** `true` = una sola opción; tocarla de nuevo no la quita. */
  unica?: boolean;
  onAlternar: (valor: string) => void;
  error?: string | null;
}

/** Opciones cerradas como chips de 48 dp. Con `unica` se comporta como grupo de radio. */
const Chips: React.FC<ChipsProps> = ({ clave, titulo, opciones, marcados, unica, onAlternar, error }) => (
  <View testID={`detalle-${clave}`}>
    <Text style={estilos.etiqueta}>{titulo}</Text>
    <View style={[estilos.chips, error ? estilos.grupoConError : null]}>
      {opciones.map((op) => {
        const activo = marcados.includes(op);
        return (
          <TouchableOpacity
            key={op}
            testID={`detalle-${clave}-${op}`}
            onPress={() => onAlternar(op)}
            style={[estilos.chip, activo && estilos.chipActivo]}
            accessibilityRole={unica ? 'radio' : 'checkbox'}
            accessibilityState={unica ? { selected: activo } : { checked: activo }}
            accessibilityLabel={`${titulo}: ${op}`}
          >
            <View style={estiloFilaIcono}>
              {activo ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marca} /> : null}
              <Text style={[estilos.textoChip, activo && estilos.textoChipActivo]}>{op}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
    {error ? <Text style={estilos.textoError}>{error}</Text> : null}
  </View>
);

interface CampoConUnidadProps {
  clave: string;
  titulo: string;
  unidad: string;
  valor: number | undefined;
  onCambio: (n: number | undefined) => void;
  obligatorio?: boolean;
  error?: string | null;
}

/** Número con teclado numérico y la unidad siempre visible junto al campo. */
const CampoConUnidad: React.FC<CampoConUnidadProps> = ({ clave, titulo, unidad, valor, onCambio, obligatorio, error }) => (
  <View style={estilos.campoNumero}>
    <Text style={estilos.etiqueta}>
      {titulo}
      {obligatorio ? ' (*)' : ''}
    </Text>
    <View style={estilos.filaNumero}>
      <CampoDecimal
        testID={`detalle-${clave}`}
        style={[estilos.input, estilos.inputNumero, error ? estilos.inputError : null]}
        valor={valor}
        onCambio={onCambio}
        placeholder="0"
        placeholderTextColor={TOKENS.placeholder}
        accessibilityLabel={`${titulo} en ${unidad}`}
      />
      <Text style={estilos.unidad}>{unidad}</Text>
    </View>
    {error ? <Text style={estilos.textoError}>{error}</Text> : null}
  </View>
);

interface ListaDispositivosProps {
  clave: string;
  titulo: string;
  singular: string;
  items: DispositivoInsectos[];
  onCambio: (items: DispositivoInsectos[]) => void;
  errorCampo: (clave: string) => string | null;
}

/** Lista repetible de trampas de luz o estaciones de insectos: código, ubicación, estado y capturas. */
const ListaDispositivos: React.FC<ListaDispositivosProps> = ({ clave, titulo, singular, items, onCambio, errorCampo }) => {
  const cambiar = (id: string, cambio: Partial<DispositivoInsectos>) =>
    onCambio(items.map((it) => (it.id === id ? { ...it, ...cambio } : it)));
  return (
    <View testID={`detalle-${clave}`}>
      <Text style={estilos.etiqueta}>
        {titulo} ({items.length})
      </Text>
      {items.map((it, idx) => {
        const errorCapturas = errorCampo(`detalle.${clave}.${idx}.capturas`);
        return (
          <View key={it.id} testID={`detalle-${clave}-item-${idx}`} style={estilos.tarjeta}>
            <View style={estilos.cabeceraTarjeta}>
              <Text style={estilos.tituloTarjeta}>
                {singular} {idx + 1}
              </Text>
              <TouchableOpacity
                testID={`detalle-${clave}-quitar-${idx}`}
                onPress={() => onCambio(items.filter((x) => x.id !== it.id))}
                style={estilos.botonQuitar}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${singular.toLowerCase()} ${idx + 1}`}
              >
                <Text style={estilos.textoQuitar}>Quitar</Text>
              </TouchableOpacity>
            </View>
            <View style={estilos.filaCampos}>
              <View style={estilos.campoMedio}>
                <Text style={estilos.etiqueta}>Código</Text>
                <TextInput
                  testID={`detalle-${clave}-codigo-${idx}`}
                  style={estilos.input}
                  value={it.codigo}
                  onChangeText={(t) => cambiar(it.id, { codigo: t })}
                  placeholder="Ej. TL-01"
                  placeholderTextColor={TOKENS.placeholder}
                  autoCapitalize="characters"
                  accessibilityLabel={`Código de ${singular.toLowerCase()} ${idx + 1}`}
                />
              </View>
              <View style={estilos.campoMedio}>
                <Text style={estilos.etiqueta}>Ubicación</Text>
                <TextInput
                  testID={`detalle-${clave}-ubicacion-${idx}`}
                  style={estilos.input}
                  value={it.ubicacion}
                  onChangeText={(t) => cambiar(it.id, { ubicacion: t })}
                  placeholder="Ej. Cocina, junto a la puerta"
                  placeholderTextColor={TOKENS.placeholder}
                  accessibilityLabel={`Ubicación de ${singular.toLowerCase()} ${idx + 1}`}
                />
              </View>
            </View>
            <Chips
              clave={`${clave}-estado-${idx}`}
              titulo="Estado"
              opciones={ESTADOS_DISPOSITIVO_INSECTOS}
              marcados={it.estado ? [it.estado] : []}
              unica
              onAlternar={(v) => cambiar(it.id, { estado: v })}
            />
            <CampoConUnidad
              clave={`${clave}-capturas-${idx}`}
              titulo="Capturas"
              unidad="insectos"
              valor={it.capturas}
              onCambio={(n) => cambiar(it.id, { capturas: n })}
              error={errorCapturas}
            />
          </View>
        );
      })}
      <TouchableOpacity
        testID={`detalle-${clave}-agregar`}
        onPress={() => onCambio([...items, { id: nuevoId(), codigo: '', ubicacion: '', estado: '', capturas: undefined }])}
        style={estilos.botonAgregar}
        accessibilityRole="button"
        accessibilityLabel={`Agregar ${singular.toLowerCase()}`}
      >
        <View style={estiloFilaIcono}>
          <Icono nombre="mas" color={TOKENS.marca} />
          <Text style={estilos.textoAgregar}>Agregar {singular.toLowerCase()}</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
};

/**
 * Paso "Detalle del servicio": los datos propios de DSS, DSF, LRA y LTG que no capturan Insumos ni Métodos.
 * Controles de campo: chips para opciones cerradas, números con unidad visible y listas repetibles. Se adapta al ancho
 * (los pares de campos pasan a una columna en celular y quedan lado a lado en tablet).
 */
export const DetalleServicioPaso: React.FC<DetalleServicioProps> = ({ tipoServicio, detalle, onCambio, errorCampo }) => {
  const d = detalleServicioDe(tipoServicio, detalle);
  if (!d) return null;

  switch (d.tipo) {
    case 'DSS':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-DSS">
          <Text style={estilos.indicacion}>
            El método se elige arriba y el producto, en el paso Insumos y dosis.
          </Text>
          <CampoConUnidad
            clave="volumenSolucionL"
            titulo="Volumen de solución"
            unidad="L"
            valor={d.volumenSolucionL}
            onCambio={(n) => onCambio({ ...d, volumenSolucionL: n })}
            error={errorCampo('detalle.volumenSolucionL')}
          />
          <Chips
            clave="insectosObjetivo"
            titulo="Insecto objetivo (*)"
            opciones={INSECTOS_OBJETIVO}
            marcados={d.insectosObjetivo}
            onAlternar={(v) => onCambio({ ...d, insectosObjetivo: alternar(d.insectosObjetivo, v) })}
            error={errorCampo('detalle.insectosObjetivo')}
          />
          {d.insectosObjetivo.includes('Otros') ? (
            <View>
              <Text style={estilos.etiqueta}>¿Cuál otro insecto? (*)</Text>
              <TextInput
                testID="detalle-insectoOtro"
                style={[estilos.input, errorCampo('detalle.insectoOtro') ? estilos.inputError : null]}
                value={d.insectoOtro}
                onChangeText={(t) => onCambio({ ...d, insectoOtro: t })}
                placeholder="Escriba el insecto"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel="Otro insecto objetivo"
              />
              {errorCampo('detalle.insectoOtro') ? (
                <Text style={estilos.textoError}>{errorCampo('detalle.insectoOtro')}</Text>
              ) : null}
            </View>
          ) : null}
          <ListaDispositivos
            clave="trampasLuz"
            titulo="Trampas de luz"
            singular="Trampa de luz"
            items={d.trampasLuz}
            onCambio={(items) => onCambio({ ...d, trampasLuz: items })}
            errorCampo={errorCampo}
          />
          <ListaDispositivos
            clave="estacionesInsectos"
            titulo="Estaciones de control de insectos"
            singular="Estación de insectos"
            items={d.estacionesInsectos}
            onCambio={(items) => onCambio({ ...d, estacionesInsectos: items })}
            errorCampo={errorCampo}
          />
        </View>
      );
    case 'DSF':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-DSF">
          <Text style={estilos.indicacion}>
            El químico y su cantidad se registran en el paso Insumos y dosis.
          </Text>
          <CampoConUnidad
            clave="volumenSolucionL"
            titulo="Volumen de solución"
            unidad="L"
            valor={d.volumenSolucionL}
            onCambio={(n) => onCambio({ ...d, volumenSolucionL: n })}
            error={errorCampo('detalle.volumenSolucionL')}
          />
          <Chips
            clave="objetivos"
            titulo="Objetivo de la desinfección (*)"
            opciones={OBJETIVOS_DESINFECCION}
            marcados={d.objetivos}
            onAlternar={(v) => onCambio({ ...d, objetivos: alternar(d.objetivos, v) })}
            error={errorCampo('detalle.objetivos')}
          />
          {d.objetivos.includes('Otros') ? (
            <View>
              <Text style={estilos.etiqueta}>¿Cuál otro objetivo? (*)</Text>
              <TextInput
                testID="detalle-objetivoOtro"
                style={[estilos.input, errorCampo('detalle.objetivoOtro') ? estilos.inputError : null]}
                value={d.objetivoOtro}
                onChangeText={(t) => onCambio({ ...d, objetivoOtro: t })}
                placeholder="Escriba el objetivo"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel="Otro objetivo de la desinfección"
              />
              {errorCampo('detalle.objetivoOtro') ? (
                <Text style={estilos.textoError}>{errorCampo('detalle.objetivoOtro')}</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    case 'LRA':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-LRA">
          <Text style={estilos.indicacion}>
            El hipoclorito y su cantidad se registran en el paso Insumos y dosis.
          </Text>
          <Chips
            clave="tipoReservorio"
            titulo="Tipo de reservorio (*)"
            opciones={TIPOS_RESERVORIO}
            marcados={d.tipoReservorio ? [d.tipoReservorio] : []}
            unica
            onAlternar={(v) => onCambio({ ...d, tipoReservorio: v })}
            error={errorCampo('detalle.tipoReservorio')}
          />
          <Chips
            clave="ubicacion"
            titulo="Ubicación"
            opciones={UBICACIONES_RESERVORIO}
            marcados={d.ubicacion ? [d.ubicacion] : []}
            unica
            onAlternar={(v) => onCambio({ ...d, ubicacion: v })}
          />
          {d.ubicacion === 'Elevado' ? (
            <View>
              <Text style={estilos.etiqueta}>N° de piso</Text>
              <TextInput
                testID="detalle-piso"
                style={[estilos.input, estilos.inputNumero]}
                value={d.piso}
                onChangeText={(t) => onCambio({ ...d, piso: t })}
                keyboardType="number-pad"
                placeholder="Ej. 4"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel="Número de piso del reservorio"
              />
            </View>
          ) : null}
          <CampoConUnidad
            clave="capacidadM3"
            titulo="Capacidad"
            unidad="m³"
            obligatorio
            valor={d.capacidadM3}
            onCambio={(n) => onCambio({ ...d, capacidadM3: n })}
            error={errorCampo('detalle.capacidadM3')}
          />
          <Chips
            clave="epp"
            titulo="EPP utilizado"
            opciones={EPP_LRA}
            marcados={d.epp}
            onAlternar={(v) => onCambio({ ...d, epp: alternar(d.epp, v) })}
          />
          <Chips
            clave="herramientas"
            titulo="Herramientas y equipos"
            opciones={HERRAMIENTAS_LRA}
            marcados={d.herramientas}
            onAlternar={(v) => onCambio({ ...d, herramientas: alternar(d.herramientas, v) })}
          />
        </View>
      );
    case 'LTG':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-LTG">
          <Text style={estilos.indicacion}>El insumo de limpieza se registra en el paso Insumos y dosis.</Text>
          <CampoConUnidad
            clave="capacidadL"
            titulo="Capacidad de la trampa"
            unidad="L"
            obligatorio
            valor={d.capacidadL}
            onCambio={(n) => onCambio({ ...d, capacidadL: n })}
            error={errorCampo('detalle.capacidadL')}
          />
          <Chips
            clave="epp"
            titulo="EPP utilizado"
            opciones={EPP_LTG}
            marcados={d.epp}
            onAlternar={(v) => onCambio({ ...d, epp: alternar(d.epp, v) })}
          />
          <Chips
            clave="herramientas"
            titulo="Herramientas"
            opciones={HERRAMIENTAS_LTG}
            marcados={d.herramientas}
            onAlternar={(v) => onCambio({ ...d, herramientas: alternar(d.herramientas, v) })}
          />
        </View>
      );
  }
};

const estilos = StyleSheet.create({
  cuerpo: { gap: 12 },
  indicacion: { fontSize: TOKENS.fs.etiqueta, ...fuente('400'), color: TOKENS.inkSoft },
  etiqueta: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grupoConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.xs,
    backgroundColor: TOKENS.rojoInk,
  },
  chip: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  chipActivo: { backgroundColor: TOKENS.verdeInk, borderColor: TOKENS.marca },
  textoChip: { fontSize: TOKENS.fs.cuerpo, ...fuente('400'), color: TOKENS.ink },
  textoChipActivo: { color: TOKENS.marca, ...fuente('700') },
  input: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.ink,
  },
  inputError: { borderColor: TOKENS.rojo, borderWidth: 1.5 },
  inputNumero: { minWidth: 110, flexGrow: 1, maxWidth: 220 },
  campoNumero: { alignSelf: 'flex-start', minWidth: 200 },
  filaNumero: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unidad: { fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.inkSoft, minWidth: 28 },
  textoError: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.rojo, marginTop: 4 },
  tarjeta: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  cabeceraTarjeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tituloTarjeta: { fontSize: TOKENS.fs.cuerpo, ...fuente('800'), color: TOKENS.ink },
  botonQuitar: {
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoQuitar: { fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.rojo },
  filaCampos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  campoMedio: { flexGrow: 1, flexBasis: 220 },
  botonAgregar: {
    minHeight: TOKENS.toque,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  textoAgregar: { fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.marca },
});
