import { useState } from 'react';
import type { Proveedor } from '@gafer/contracts';
import { toast } from '../../../shared/lib/toast';
import { InputTelefono } from '../../../shared/ui/atoms/InputTelefono';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { AltaFormLayout } from '../../cliente-expediente/components/AltaForm';
import { useActualizarProveedor, useCrearProveedor } from '../api/use-proveedores';
import { camposDeErrorProveedor, datosDeProveedor, registroDeProveedor, type DatosProveedor } from '../model/proveedor-mapper';
import { validarProveedor } from '../model/validaciones';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  /** Proveedor que se edita; sin él, el formulario da de alta uno nuevo. */
  proveedor?: Proveedor;
  /** Vuelve a la lista con el id guardado, para mostrarlo primero y resaltado. */
  onTerminar: (id: string) => void;
  onCancelar: () => void;
}

const VACIO: DatosProveedor = { razonSocial: '', ruc: '', contactoNombre: '', contactoTelefono: '', contactoCorreo: '' };

/** Alta y edición de un proveedor de insumos. El estado se cambia desde la lista. */
export function ProveedorFormulario({ proveedor, onTerminar, onCancelar }: Props) {
  const crear = useCrearProveedor();
  const actualizar = useActualizarProveedor();
  const mutacion = proveedor ? actualizar : crear;
  const [datos, setDatos] = useState(proveedor ? datosDeProveedor(proveedor) : VACIO);
  useCambiosSinGuardar(datos);
  const [intentado, setIntentado] = useState(false);

  const errores = validarProveedor(datos);
  const servidor = mutacion.error ? camposDeErrorProveedor(mutacion.error) : null;
  const visibles = { ...servidor?.campos, ...(intentado ? errores : {}) };

  function set(campo: keyof DatosProveedor, valor: string) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    // El error del servidor era de lo que se envió: al corregir ya no aplica.
    if (mutacion.isError) mutacion.reset();
  }

  async function guardar() {
    setIntentado(true);
    if (mutacion.isPending || Object.keys(errores).length > 0) return;
    const cuerpo = registroDeProveedor(datos);
    let guardado: Proveedor;
    try {
      guardado = proveedor ? await actualizar.mutateAsync({ id: proveedor.id, cambios: cuerpo }) : await crear.mutateAsync(cuerpo);
    } catch {
      // El error queda en el formulario (junto al campo o en el resumen): no se repite en un toast.
      return;
    }
    toast.exito(proveedor ? 'Proveedor actualizado.' : 'Proveedor registrado.');
    onTerminar(guardado.id);
  }

  return (
    <AltaFormLayout
      code={proveedor ? 'EDICIÓN DE PROVEEDOR' : 'ALTA DE PROVEEDOR'}
      title={proveedor ? 'Editar proveedor' : 'Nuevo proveedor'}
      meta={proveedor ? proveedor.razonSocial : 'Se ofrece al registrar entradas de inventario y en la ficha del insumo'}
      textoConfirmar={proveedor ? 'Guardar proveedor' : 'Registrar proveedor'}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={mutacion.isPending}
      errorGeneral={servidor?.general ?? null}
      onSubmit={() => void guardar()}
      onCancelar={onCancelar}
    >
      <Bloque titulo="Proveedor">
        <Campo
          obligatorio
          id="prov-razon"
          label="Razón social"
          error={visibles.razonSocial}
          ayuda={proveedor ? 'Las entradas ya registradas conservan el nombre anterior.' : undefined}
        >
          <input
            {...ariaError('prov-razon', visibles.razonSocial)}
            required
            type="text"
            value={datos.razonSocial}
            onChange={(e) => set('razonSocial', e.target.value)}
            placeholder="Ej.: Distribuidora Demo S.A.C."
          />
        </Campo>
        <Campo id="prov-ruc" label="RUC (opcional)" error={visibles.ruc}>
          <input
            {...ariaError('prov-ruc', visibles.ruc)}
            className="ff-campo__mono"
            type="text"
            inputMode="numeric"
            value={datos.ruc}
            onChange={(e) => set('ruc', e.target.value.replace(/\D/g, '').slice(0, 11))}
            placeholder="11 dígitos"
          />
        </Campo>
      </Bloque>
      <Bloque titulo="Contacto (opcional)">
        <Campo id="prov-contacto" label="Persona de contacto" error={visibles.contactoNombre} ancho="completo">
          <input
            {...ariaError('prov-contacto', visibles.contactoNombre)}
            type="text"
            value={datos.contactoNombre}
            onChange={(e) => set('contactoNombre', e.target.value)}
          />
        </Campo>
        <Campo id="prov-telefono" label="Teléfono" error={visibles.contactoTelefono}>
          <InputTelefono
            {...ariaError('prov-telefono', visibles.contactoTelefono)}
            value={datos.contactoTelefono}
            onCambiar={(v) => set('contactoTelefono', v)}
            placeholder="Ej.: 958 123 456"
          />
        </Campo>
        <Campo id="prov-correo" label="Correo" error={visibles.contactoCorreo}>
          <input
            {...ariaError('prov-correo', visibles.contactoCorreo)}
            type="email"
            value={datos.contactoCorreo}
            onChange={(e) => set('contactoCorreo', e.target.value)}
            placeholder="ventas@empresa.pe"
          />
        </Campo>
      </Bloque>
    </AltaFormLayout>
  );
}
