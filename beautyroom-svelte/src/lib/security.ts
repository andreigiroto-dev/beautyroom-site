import { SERVICES } from './config';

/**
 * Sanitiza texto livre removendo caracteres de controle e HTML perigosos.
 */
export function sanitizeText(input: unknown, maxLength = 120): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Valida CPF brasileiro usando o algoritmo oficial (Módulo 11)
 * e rejeita sequências repetidas (ex: 000.000.000-00, 111.111.111-11).
 */
export function isValidCPF(rawCpf: string): boolean {
  const cpf = String(rawCpf || '').replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== parseInt(cpf.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  return remainder === parseInt(cpf.charAt(10), 10);
}

/**
 * Validação estrita de e-mail.
 */
export function isValidEmail(rawEmail: string): boolean {
  const email = String(rawEmail || '').trim();
  if (email.length < 5 || email.length > 100) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * Validação de telefone/WhatsApp brasileiro (DDD válido + 8 ou 9 dígitos).
 */
export function isValidPhoneBR(rawPhone: string): boolean {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length !== 10 && digits.length !== 11) return false;
  const ddd = parseInt(digits.substring(0, 2), 10);
  return ddd >= 11 && ddd <= 99;
}

/**
 * Valida formato de data ISO (YYYY-MM-DD).
 */
export function isValidIsoDate(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

/**
 * Valida formato de horário (HH:MM).
 */
export function isValidTimeSlot(timeStr: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

/**
 * Filtra e deduplica IDs de procedimentos contra o catálogo oficial (whitelist).
 */
export function resolveValidServiceIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const unique = new Set<string>();
  for (const item of input) {
    if (typeof item === 'string' && Object.prototype.hasOwnProperty.call(SERVICES, item)) {
      unique.add(item);
      if (unique.size >= 10) break;
    }
  }
  return Array.from(unique);
}
