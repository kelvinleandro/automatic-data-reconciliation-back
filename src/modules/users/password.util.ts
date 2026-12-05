import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

// Precomputed dummy hash used when a user is not found so timing stays constant.
const DUMMY_SALT = '00000000000000000000000000000000';
const DUMMY_KEY = '00'.repeat(KEY_LENGTH);
const DUMMY_HASH = `${DUMMY_SALT}:${DUMMY_KEY}`;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;

  return `${salt}:${derivedKey.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const target = storedHash && storedHash.includes(':') ? storedHash : DUMMY_HASH;
  const [salt, keyHex] = target.split(':');

  if (!salt || !keyHex) {
    return false;
  }

  const derivedKey = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  const expectedKey = Buffer.from(keyHex, 'hex');

  if (derivedKey.length !== expectedKey.length) {
    return false;
  }

  const matches = timingSafeEqual(derivedKey, expectedKey);
  return Boolean(storedHash) && matches;
}
