import { useEffect, useState } from 'react';
import { CategoriaToxicologicaSchema, ETIQUETAS_CATEGORIA_TOXICOLOGICA, type PresentacionInsumo, type UnidadMedidaInsumo } from '@gafer/contracts';
import { AltaFormLayout } from '../../cliente-expediente/components/AltaForm';
import type { Errores } from '../../cliente-expediente/model/validaciones';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { useCatalogosPersonalizados } from '../api/use-formulario-configurable';
import { CampoPdf } from '../components/CampoPdf';
import { SelectorProveedor } from '../components/SelectorProveedor';
import { opcionesCatalogoMantenimiento, UNIDADES_MEDIDA } from '../model/catalogos-etiquetas';
import { FICHA_TECNICA_VACIA, type DatosInsumo, type IngredienteFormulario } from '../model/insumo-mapper';
import { validarInsumo } from '../model/validaciones';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  /** Con `inicial` el formulario edita un insumo ya registrado. */
  inicial?: DatosInsumo;
  /** Registros DIGESA de los demás insumos del catálogo (en edición, sin el del insumo que se edita). */
  registrosExistentes?: string[];
  /** Operación en curso: se deshabilitan los botones. */
  enviando?: boolean;
  /** Errores por campo devueltos por el servidor (400/409). */
  erroresServidor?: Errores<keyof DatosInsumo>;
  /** Error del servidor que no corresponde a un campo. */
  errorGeneral?: string | null;
  onRegistrar: (datos: DatosInsumo) => void;
  onCancelar: () => void;
}

const SIN_ERRORES: Errores<keyof DatosInsumo> = {};

const UNIDADES_SOLIDOS = ['G', 'KG', 'UNIDAD'] as const;
const UNIDADES_SUGERIDAS: Partial<Record<PresentacionInsumo, readonly UnidadMedidaInsumo[]>> = {
  LIQUIDO: ['ML', 'L'],
  POLVO: UNIDADES_SOLIDOS,
  BLOQUE: UNIDADES_SOLIDOS,
  SOBRE: [...UNIDADES_SOLIDOS, 'SOBRE'],
  GEL: UNIDADES_SOLIDOS,
  OTRO: [],
};

const INICIAL: DatosInsumo = {
  nombreComercial: '',
  principioActivo: '',
  presentacion: '',
  unidadMedida: '',
  registroDigesa: '',
  concentracion: '',
  dosisEstandar: '',
  proveedor: '',
  fichaTecnicaKey: '',
  hojaMsdsKey: '',
  resolucionKey: '',
  ...FICHA_TECNICA_VACIA,
};

type CampoTextoFicha = 'resolucionRegistro' | 'antidoto' | 'periodoReingreso' | 'titularRegistro' | 'formulacion' | 'grupoQuimico' | 'modoAccion' | 'claseUso' | 'presentacionesComerciales';

/**
 * Alta y edición de insumo químico — spec §7.5. La ficha técnica y la hoja MSDS se suben en PDF y se anexan
 * solas al documento cuando el insumo se consume (decisión C14). El estado no se elige aquí: el insumo nace
 * activo y se activa o desactiva desde la lista.
 */
export function NuevoInsumoPage({ inicial, registrosExistentes = [], enviando = false, erroresServidor = SIN_ERRORES, errorGeneral = null, onRegistrar, onCancelar }: Props) {
  const edicion = inicial !== undefined;
  const [datos, setDatos] = useState<DatosInsumo>(inicial ?? INICIAL);
  useCambiosSinGuardar(datos);
  const [intentado, setIntentado] = useState(false);
  const [subiendoFicha, setSubiendoFicha] = useState(false);
  const [subiendoMsds, setSubiendoMsds] = useState(false);
  const [subiendoResolucion, setSubiendoResolucion] = useState(false);
  const subiendo = subiendoFicha || subiendoMsds || subiendoResolucion;
  const { data: personalizadas } = useCatalogosPersonalizados();
  const presentaciones = opcionesCatalogoMantenimiento('presentaciones-insumo', personalizadas, datos.presentacion);
  const sugeridas = UNIDADES_SUGERIDAS[datos.presentacion] ?? [];
  /** Spec §7.4: la autorización DIGESA es obligatoria en el alta; un insumo antiguo sin ella se edita con un aviso. */
  const exigirResolucion = !edicion || inicial.resolucionKey !== '';

  /** Campos que se tocaron después del último error del servidor: su error ya no aplica. */
  const [corregidos, setCorregidos] = useState<Array<keyof DatosInsumo>>([]);
  useEffect(() => setCorregidos([]), [erroresServidor]);

  const errores = validarInsumo(datos, registrosExistentes, { exigirResolucion });
  const delServidor: Errores<keyof DatosInsumo> = {};
  for (const campo of Object.keys(erroresServidor) as Array<keyof DatosInsumo>) {
    if (!corregidos.includes(campo)) delServidor[campo] = erroresServidor[campo];
  }
  const visibles = { ...(intentado ? errores : {}), ...delServidor };

  function set<K extends keyof DatosInsumo>(campo: K, valor: DatosInsumo[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    setCorregidos((prev) => (prev.includes(campo) ? prev : [...prev, campo]));
  }

  function setIngrediente(indice: number, cambio: Partial<IngredienteFormulario>) {
    set(
      'ingredientesActivos',
      datos.ingredientesActivos.map((x, i) => (i === indice ? { ...x, ...cambio } : x)),
    );
  }

  /** Campo de texto libre de la ficha técnica. */
  function texto(campo: CampoTextoFicha, id: string, label: string, opciones: { placeholder?: string; ayuda?: string; completo?: boolean } = {}) {
    return (
      <Campo id={id} label={label} error={visibles[campo]} ayuda={opciones.ayuda} ancho={opciones.completo ? 'completo' : undefined}>
        <input {...ariaError(id, visibles[campo])} type="text" value={datos[campo]} onChange={(e) => set(campo, e.target.value)} placeholder={opciones.placeholder} />
      </Campo>
    );
  }

  function registrar() {
    setIntentado(true);
    if (enviando || subiendo || Object.keys(errores).length > 0) return;
    onRegistrar(datos);
  }

  return (
    <AltaFormLayout
      code={edicion ? `INSUMO · ${inicial.registroDigesa}` : 'ALTA DE INSUMO'}
      title={edicion ? 'Editar insumo' : 'Nuevo insumo'}
      meta={
        edicion
          ? `${inicial.nombreComercial} · los cambios no alteran lo ya registrado en visitas y documentos`
          : 'Producto químico o biológico del catálogo; solo lo autorizado en un servicio puede usarse en campo'
      }
      textoConfirmar={edicion ? 'Guardar insumo' : 'Registrar insumo'}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={enviando}
      bloqueado={subiendo}
      errorGeneral={errorGeneral}
      onSubmit={registrar}
      onCancelar={onCancelar}
    >
      <Bloque titulo="Producto">
        <Campo obligatorio id="ins-nombre" label="Nombre comercial" error={visibles.nombreComercial} ancho="completo">
          <input
            required {...ariaError('ins-nombre', visibles.nombreComercial)}
            type="text"
            value={datos.nombreComercial}
            onChange={(e) => set('nombreComercial', e.target.value)}
            placeholder="Ej.: Producto X 10 %"
          />
        </Campo>
        <Campo obligatorio id="ins-principio" label="Principio activo" error={visibles.principioActivo}>
          <input
            required {...ariaError('ins-principio', visibles.principioActivo)}
            type="text"
            value={datos.principioActivo}
            onChange={(e) => set('principioActivo', e.target.value)}
            placeholder="Ej.: Principio activo"
          />
        </Campo>
        <Campo obligatorio id="ins-digesa" label="Registro DIGESA" error={visibles.registroDigesa} ayuda="Registro oficial del producto; no se repite entre insumos.">
          <input
            required {...ariaError('ins-digesa', visibles.registroDigesa)}
            className="ff-campo__mono"
            type="text"
            value={datos.registroDigesa}
            onChange={(e) => set('registroDigesa', e.target.value)}
            placeholder="Ej.: DIG-0000-XX"
          />
        </Campo>
        <Campo obligatorio id="ins-presentacion" label="Presentación" error={visibles.presentacion}>
          <select required {...ariaError('ins-presentacion', visibles.presentacion)} value={datos.presentacion} onChange={(e) => set('presentacion', e.target.value)}>
            <option value="">Seleccione…</option>
            {presentaciones.map((p) => (
              <option key={p.codigo} value={p.codigo}>
                {p.etiqueta}
              </option>
            ))}
          </select>
        </Campo>
        <Campo obligatorio id="ins-unidad" label="Unidad de medida" error={visibles.unidadMedida} ayuda="Unidad en que se descuentan el stock y los consumos.">
          <select required {...ariaError('ins-unidad', visibles.unidadMedida)} value={datos.unidadMedida} onChange={(e) => set('unidadMedida', e.target.value as DatosInsumo['unidadMedida'])}>
            <option value="">Seleccione…</option>
            {sugeridas.length > 0 && (
              <optgroup label="Unidades sugeridas">
                {UNIDADES_MEDIDA.filter((u) => sugeridas.includes(u.codigo)).map((u) => (
                  <option key={u.codigo} value={u.codigo}>{u.etiqueta}</option>
                ))}
              </optgroup>
            )}
            <optgroup label="Otras unidades">
              {UNIDADES_MEDIDA.filter((u) => !sugeridas.includes(u.codigo)).map((u) => (
                <option key={u.codigo} value={u.codigo}>{u.etiqueta}</option>
              ))}
            </optgroup>
          </select>
        </Campo>
        <Campo obligatorio id="ins-concentracion" label="Concentración" error={visibles.concentracion}>
          <input
            required {...ariaError('ins-concentracion', visibles.concentracion)}
            type="text"
            value={datos.concentracion}
            onChange={(e) => set('concentracion', e.target.value)}
            placeholder="0.005%"
          />
        </Campo>
        <Campo obligatorio id="ins-dosis" label="Dosis estándar" error={visibles.dosisEstandar} ayuda="Es la dosis que se propone al contratar un servicio.">
          <input
            required {...ariaError('ins-dosis', visibles.dosisEstandar)}
            type="text"
            value={datos.dosisEstandar}
            onChange={(e) => set('dosisEstandar', e.target.value)}
            placeholder="1 bloque por estación"
          />
        </Campo>
        <Campo id="ins-proveedor" label="Proveedor (opcional)" error={visibles.proveedor} ancho="completo" ayuda="Es el proveedor que se propone al registrar una entrada de este insumo.">
          <SelectorProveedor id="ins-proveedor" valor={datos.proveedor} error={visibles.proveedor} onCambiar={(proveedor) => set('proveedor', proveedor)} />
        </Campo>
      </Bloque>

      <Bloque titulo="Registro sanitario y seguridad (opcional)">
        {texto('resolucionRegistro', 'ins-resolucion', 'Resolución de registro', { placeholder: 'R.D. N° 0000-2026/DCEA/DIGESA/SA' })}
        <Campo id="ins-vencimiento" label="Vencimiento del registro" error={visibles.fechaVencimientoRegistro} ayuda="La autorización sanitaria vale tres años desde su notificación.">
          <CampoFecha
            {...ariaError('ins-vencimiento', visibles.fechaVencimientoRegistro)}
            valor={datos.fechaVencimientoRegistro}
            atajos={['mas1Anio']}
            onCambiar={(fecha) => set('fechaVencimientoRegistro', fecha)}
          />
        </Campo>
        <Campo id="ins-categoria" label="Categoría toxicológica (OMS)" error={visibles.categoriaToxicologica} ayuda="Se imprime en el informe del servicio.">
          <select
            {...ariaError('ins-categoria', visibles.categoriaToxicologica)}
            value={datos.categoriaToxicologica}
            onChange={(e) => set('categoriaToxicologica', e.target.value as DatosInsumo['categoriaToxicologica'])}
          >
            <option value="">Sin dato</option>
            {CategoriaToxicologicaSchema.options.map((c) => (
              <option key={c} value={c}>
                {ETIQUETAS_CATEGORIA_TOXICOLOGICA[c]}
              </option>
            ))}
          </select>
        </Campo>
        {texto('periodoReingreso', 'ins-reingreso', 'Período de reingreso', { placeholder: '2 a 4 horas', ayuda: 'Se imprime en el informe del servicio.' })}
        {texto('antidoto', 'ins-antidoto', 'Antídoto', { placeholder: 'Tratamiento sintomático', ayuda: 'Se imprime en el informe del servicio.', completo: true })}
        {texto('titularRegistro', 'ins-titular', 'Titular del registro', { completo: true })}
      </Bloque>

      <Bloque titulo="Ficha técnica (opcional)" error={visibles.ingredientesActivos}>
        {texto('formulacion', 'ins-formulacion', 'Formulación', { placeholder: 'Concentrado emulsionable (EC)' })}
        {texto('grupoQuimico', 'ins-grupo', 'Grupo químico', { placeholder: 'Piretroide' })}
        {texto('modoAccion', 'ins-modo', 'Modo de acción (IRAC / RRAC)', { completo: true })}
        {texto('claseUso', 'ins-clase', 'Clase de uso', { completo: true })}
        {texto('presentacionesComerciales', 'ins-envases', 'Presentaciones comerciales', { placeholder: '1 L, 4 L, 20 L', ayuda: 'Envases autorizados, separados por comas.', completo: true })}
        {datos.ingredientesActivos.map((ingrediente, i) => (
          <div key={i} className="ff-campo ff-campo--completo mant-ingrediente">
            <label htmlFor={`ins-ingrediente-${i}`}>{`Ingrediente activo ${i + 1}`}</label>
            <div className="mant-ingrediente__fila">
              <input
                id={`ins-ingrediente-${i}`}
                type="text"
                aria-invalid={visibles.ingredientesActivos && !ingrediente.nombre.trim() ? true : undefined}
                value={ingrediente.nombre}
                onChange={(e) => setIngrediente(i, { nombre: e.target.value })}
              />
              <input
                type="text"
                aria-label={`Concentración del ingrediente ${i + 1}`}
                aria-invalid={visibles.ingredientesActivos && !ingrediente.concentracion.trim() ? true : undefined}
                placeholder="Concentración"
                value={ingrediente.concentracion}
                onChange={(e) => setIngrediente(i, { concentracion: e.target.value })}
              />
              <button
                type="button"
                className="mant-enlace"
                aria-label={`Quitar ingrediente activo ${i + 1}`}
                onClick={() => set('ingredientesActivos', datos.ingredientesActivos.filter((_, j) => j !== i))}
              >
                Quitar
              </button>
            </div>
          </div>
        ))}
        <div className="ff-campo ff-campo--completo">
          <button type="button" className="mant-enlace" onClick={() => set('ingredientesActivos', [...datos.ingredientesActivos, { nombre: '', concentracion: '' }])}>
            Agregar ingrediente activo
          </button>
        </div>
      </Bloque>

      <Bloque titulo="Anexos del PDF">
        <CampoPdf
          obligatorio
          id="ins-ficha"
          etiqueta="Ficha técnica (PDF)"
          carpeta="ficha-tecnica"
          clave={datos.fichaTecnicaKey}
          onCambiar={(clave) => set('fichaTecnicaKey', clave)}
          onSubiendoCambio={setSubiendoFicha}
          error={visibles.fichaTecnicaKey}
        />
        <CampoPdf
          obligatorio
          id="ins-msds"
          etiqueta="Hoja de seguridad MSDS (PDF)"
          carpeta="hoja-msds"
          clave={datos.hojaMsdsKey}
          onCambiar={(clave) => set('hojaMsdsKey', clave)}
          onSubiendoCambio={setSubiendoMsds}
          error={visibles.hojaMsdsKey}
        />
        <CampoPdf
          obligatorio={exigirResolucion}
          id="ins-resolucion-directoral"
          etiqueta="Autorización DIGESA — resolución directoral (PDF)"
          carpeta="resolucion-directoral"
          clave={datos.resolucionKey}
          onCambiar={(clave) => set('resolucionKey', clave)}
          onSubiendoCambio={setSubiendoResolucion}
          error={visibles.resolucionKey}
        />
        {edicion && datos.resolucionKey === '' ? (
          <p className="mant-aviso mant-aviso--warn ff-campo--completo" role="status">
            Falta la autorización DIGESA (resolución directoral). Adjúntela para completar la ficha.
          </p>
        ) : null}
      </Bloque>
    </AltaFormLayout>
  );
}
