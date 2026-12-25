export interface ContactoCliente {
  nombre: string;
  cargo: string;
  telefono: string;
  correo: string;
}

/** Cliente de la cartera con su ficha de datos generales (§3, §7.1). */
export interface ClienteFila {
  id: string;
  codigoCorto: string;
  razonSocial: string;
  ruc: string;
  giro: string;
  direccionFiscal: string;
  contacto: ContactoCliente;
  ultimoServicio: string | null;
  proximoVencimiento: string | null;
  /** Días de anticipación con que se avisa el vencimiento del certificado (§3, configurable). */
  anticipacionAlertaDias: number;
  /** Bolsa de campos personalizados del cliente (spec §7.1), tal como la guarda el API. */
  camposExtra?: Record<string, unknown>;
  estado: 'ACTIVO' | 'INACTIVO';
}
