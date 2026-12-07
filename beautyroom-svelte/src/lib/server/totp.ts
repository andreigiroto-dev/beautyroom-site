import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { readSecret } from './secrets';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Gera segredo TOTP de 160 bits (padrão Google Authenticator / RFC 6238).
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

function generateHotp(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;

  return String(code).padStart(6, '0');
}

/**
 * Valida código TOTP de 6 dígitos (janela de ±30s para tolerar leve desvio de relógio)
 * e retorna o step correspondente para proteção anti-replay.
 */
export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  lastUsedStep?: number | null,
  windowSteps = 1
): { valid: boolean; step: number | null } {
  const code = String(rawCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, step: null };
  }

  const currentStep = Math.floor(Date.now() / 30000);
  const candidateBuf = Buffer.from(code, 'utf8');

  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const step = currentStep + delta;
    if (typeof lastUsedStep === 'number' && step <= lastUsedStep) {
      continue;
    }
    const expected = generateHotp(secretBase32, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return { valid: true, step };
    }
  }

  return { valid: false, step: null };
}

export function buildOtpAuthUri(username: string, secretBase32: string): string {
  const issuer = 'Beauty Room Admin';
  const label = `${issuer}:${username}`;
  return (
    `otpauth://totp/${encodeURIComponent(label)}` +
    `?secret=${encodeURIComponent(secretBase32)}` +
    `&issuer=${encodeURIComponent(issuer)}` +
    `&algorithm=SHA1&digits=6&period=30`
  );
}

/**
 * Gera QR Code 100% localmente no servidor (Data URL PNG), sem enviar o segredo 2FA a terceiros.
 */
export async function generateLocalQrDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#3e2a20',
      light: '#fffaf4'
    }
  });
}

function deriveEncryptionKey(): Buffer {
  const master = readSecret('admin_password', 'ADMIN_PASSWORD') || 'beautyroom-local-dev-key';
  return crypto.createHash('sha256').update(`beautyroom-totp-aes256:${master}`).digest();
}

/**
 * Criptografa o segredo TOTP em repouso no MongoDB usando AES-256-GCM.
 */
export function encryptTotpSecret(plainSecret: string): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `aes256gcm$${iv.toString('hex')}$${tag.toString('hex')}$${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(stored: string): string {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'aes256gcm') {
    throw new Error('Formato de segredo 2FA inválido.');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = deriveEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}
