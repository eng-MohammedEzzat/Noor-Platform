import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const tokenPattern = /^[a-f0-9]{64}$/;
export const newToken = () => randomBytes(32).toString('hex');
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

const saltBytes = 16;
const keyBytes = 64;
const dummyHash = '0'.repeat(saltBytes * 2) + ':' + '0'.repeat(keyBytes * 2);

function derive(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyBytes, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password) {
  const salt = randomBytes(saltBytes);
  const key = await derive(password, salt);
  return salt.toString('hex') + ':' + key.toString('hex');
}

export async function matchesPassword(password, stored) {
  const [salt, digest] = (stored ?? dummyHash).split(':');
  const expected = Buffer.from(digest, 'hex');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
  return Boolean(stored) && matches;
}
