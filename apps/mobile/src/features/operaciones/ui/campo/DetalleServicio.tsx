import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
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
  /** Muestra un botón compacto «Marcar todo» / «Limpiar» junto al título. */
  permitirMarcarTodo?: boolean;
  onMarcarTodos?: () => void;
  onLimpiarTodos?: () => void;
  error?: string | null;
}

/** Opciones cerradas como chips de 40 dp (píldora). Con `unica` se comporta como grupo de radio. */
const Chips: React.FC<ChipsProps> = ({
  clave,
  titulo,
  opciones,
  marcados,
  unica,
  onAlternar,
  permitirMarcarTodo,
  onMarcarTodos,
  onLimpiarTodos,
  error,
}) => {
  const todosMarcados = opciones.length > 0 && opciones.every((op) => marcados.includes(op));
  return (
    <View testID={`detalle-${clave}`}>
      <View style={permitirMarcarTodo ? estilos.cabeceraChips : undefined}>
        <Text style={[estilos.etiqueta, permitirMarcarTodo ? estilos.etiquetaFlex : null]}>{titulo}</Text>
        {permitirMarcarTodo && (onMarcarTodos || onLimpiarTodos) ? (
          <Pressable
            testID={`detalle-${clave}-todos`}
            onPress={todosMarcados ? onLimpiarTodos : onMarcarTodos}
            accessibilityRole="button"
            accessibilityLabel={todosMarcados ? `Limpiar ${titulo}` : `Marcar todo en ${titulo}`}
            style={({ pressed }) => [estilos.accionTodos, pressed && estilos.presionado]}
          >
            <Text style={estilos.textoAccionTodos}>{todosMarcados ? 'Limpiar' : 'Marcar todo'}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={[estilos.chips, error ? estilos.grupoConError : null]}>
        {opciones.map((op) => {
          const activo = marcados.includes(op);
          return (
            <TouchableOpacity
              key={op}
              testID={`detalle-${clave}-${op}`}
              onPress={() => onAlternar(op)}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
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
};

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
const VolumenSolucionCampo: React.FC<{
  valor: number | undefined;
  ayuda: string;
  error?: string | null;
  onCambio: (n: number | undefined) => void;
}> = ({ valor, ayuda, error, onCambio }) => (
  <View style={estilos.bloqueVolumen}>
    <CampoConUnidad
      clave="volumenSolucionL"
      titulo="Volumen de solución preparada (opcional)"
      unidad="L"
      valor={valor}
      onCambio={onCambio}
      error={error}
    />
    <Text style={estilos.ayudaCampo}>{ayuda}</Text>
    <View style={estilos.chips}>
      {([5, 10, 15, 20] as const).map((v) => {
        const activo = valor === v;
        return (
          <TouchableOpacity
            key={v}
            testID={`detalle-volumen-chip-${v}`}
            onPress={() => onCambio(activo ? undefined : v)}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            style={[estilos.chip, activo && estilos.chipActivo]}
            accessibilityRole="button"
            accessibilityState={{ selected: activo }}
            accessibilityLabel={`Volumen de solución: ${v} litros`}
          >
            <View style={estiloFilaIcono}>
              {activo ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marca} /> : null}
              <Text style={[estilos.textoChip, activo && estilos.textoChipActivo]}>{v} L</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

export const DetalleServicioPaso: React.FC<DetalleServicioProps> = ({ tipoServicio, detalle, onCambio, errorCampo }) => {
  const [dispositivosManualAbiertos, setDispositivosManualAbiertos] = useState(false);
  const d = detalleServicioDe(tipoServicio, detalle);
  if (!d) return null;

  switch (d.tipo) {
    case 'DSS': {
      const totalDispositivos = d.trampasLuz.length + d.estacionesInsectos.length;
      const mostrarDispositivos = dispositivosManualAbiertos || totalDispositivos > 0;
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-DSS">
          <VolumenSolucionCampo
            valor={d.volumenSolucionL}
            ayuda="Mezcla final con agua (ej. 15 L); déjelo vacío si usó gel o polvo."
            error={errorCampo('detalle.volumenSolucionL')}
            onCambio={(n) => onCambio({ ...d, volumenSolucionL: n })}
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
          <Pressable
            testID="detalle-toggle-dispositivos"
            onPress={() => setDispositivosManualAbiertos((abierto) => !abierto)}
            accessibilityRole="button"
            accessibilityState={{ expanded: mostrarDispositivos }}
            style={({ pressed }) => [estilos.botonPlegable, pressed && estilos.presionado]}
          >
            <Text style={estilos.textoPlegable}>
              {totalDispositivos > 0
                ? `Trampas de luz y estaciones de insectos (${totalDispositivos})`
                : 'Trampas de luz y estaciones de insectos (opcional)'}
            </Text>
            <Icono nombre={mostrarDispositivos ? 'plegar' : 'desplegar'} color={TOKENS.inkSoft} />
          </Pressable>
          {mostrarDispositivos ? (
            <View style={estilos.cuerpo}>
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
          ) : null}
        </View>
      );
    }
    case 'DSF':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-DSF">
          <VolumenSolucionCampo
            valor={d.volumenSolucionL}
            ayuda="Mezcla final con agua (ej. 20 L al 1%)."
            error={errorCampo('detalle.volumenSolucionL')}
            onCambio={(n) => onCambio({ ...d, volumenSolucionL: n })}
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
          <Chips
            clave="tipoReservorio"
            titulo="Tipo de reservorio (*)"
            opciones={TIPOS_RESERVORIO}
            marcados={d.tipoReservorio ? [d.tipoReservorio] : []}
            unica
            onAlternar={(v) => {
              if (v === 'Cisterna subterránea' && (!d.ubicacion || d.ubicacion === 'Elevado')) {
                onCambio({ ...d, tipoReservorio: v, ubicacion: 'Subterráneo', piso: '' });
              } else if (v === 'Tanque elevado' && (!d.ubicacion || d.ubicacion === 'Subterráneo')) {
                onCambio({ ...d, tipoReservorio: v, ubicacion: 'Elevado' });
              } else {
                onCambio({ ...d, tipoReservorio: v });
              }
            }}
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
            permitirMarcarTodo
            onMarcarTodos={() => onCambio({ ...d, epp: [...EPP_LRA] })}
            onLimpiarTodos={() => onCambio({ ...d, epp: [] })}
            onAlternar={(v) => onCambio({ ...d, epp: alternar(d.epp, v) })}
          />
          <Chips
            clave="herramientas"
            titulo="Implementos menores de limpieza"
            opciones={HERRAMIENTAS_LRA}
            marcados={d.herramientas}
            permitirMarcarTodo
            onMarcarTodos={() => onCambio({ ...d, herramientas: [...HERRAMIENTAS_LRA] })}
            onLimpiarTodos={() => onCambio({ ...d, herramientas: [] })}
            onAlternar={(v) => onCambio({ ...d, herramientas: alternar(d.herramientas, v) })}
          />
        </View>
      );
    case 'LTG':
      return (
        <View style={estilos.cuerpo} testID="detalle-servicio-LTG">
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
            permitirMarcarTodo
            onMarcarTodos={() => onCambio({ ...d, epp: [...EPP_LTG] })}
            onLimpiarTodos={() => onCambio({ ...d, epp: [] })}
            onAlternar={(v) => onCambio({ ...d, epp: alternar(d.epp, v) })}
          />
          <Chips
            clave="herramientas"
            titulo="Implementos menores de limpieza"
            opciones={HERRAMIENTAS_LTG}
            marcados={d.herramientas}
            permitirMarcarTodo
            onMarcarTodos={() => onCambio({ ...d, herramientas: [...HERRAMIENTAS_LTG] })}
            onLimpiarTodos={() => onCambio({ ...d, herramientas: [] })}
            onAlternar={(v) => onCambio({ ...d, herramientas: alternar(d.herramientas, v) })}
          />
        </View>
      );
  }
};

const estilos = StyleSheet.create({
  cuerpo: { gap: 12 },
  bloqueVolumen: { gap: 6 },
  ayudaCampo: { fontSize: TOKENS.fs.etiqueta, ...fuente('400'), color: TOKENS.inkSoft },
  botonPlegable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: TOKENS.toque,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panel,
  },
  textoPlegable: { flex: 1, fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.ink },
  presionado: { opacity: 0.75 },
  etiqueta: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 4 },
  etiquetaFlex: { flex: 1, marginBottom: 0 },
  cabeceraChips: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  accionTodos: {
    minHeight: 36,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panelRaised,
  },
  textoAccionTodos: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.marca },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grupoConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.xs,
    backgroundColor: TOKENS.rojoInk,
  },
  chip: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: 20,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
  },
  chipActivo: { backgroundColor: TOKENS.verdeInk, borderColor: TOKENS.marca, borderWidth: 1.5 },
  textoChip: { fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.ink },
  textoChipActivo: { color: TOKENS.marca },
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
