import type { Transaction } from 'kysely';
import type { GaferDatabase } from '../../../database/types';
import { Personal } from '../personal';

export const PERSONAL_REPOSITORY = Symbol('PERSONAL_REPOSITORY');

export type AuditarDesbloqueoPersonal = (personal: Personal, trx: Transaction<GaferDatabase>) => Promise<void>;

export interface PersonalRepository {
  guardar(personal: Personal, auditarDesbloqueo?: AuditarDesbloqueoPersonal): Promise<void>;
  buscarPorId(id: string): Promise<Personal | null>;
  buscarPorDni(dni: string): Promise<Personal | null>;
  buscarPorUsuario(usuario: string): Promise<Personal | null>;
  listarActivos(): Promise<Personal[]>;
  listarTodos(): Promise<Personal[]>;
}
