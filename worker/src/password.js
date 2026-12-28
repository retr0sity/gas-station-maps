// Passwords are stored as "salt:hash", never as text.
// The free plan allows 10 ms of computing per request, so there are fewer rounds than one would take on an own server.
const ROUNDS = 10000;
const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

export async function hashPassword(password, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: ROUNDS }, key, 256);
  return `${salt}:${hex(bits)}`;
}

export async function isPassword(password, stored) {
  return (await hashPassword(password, stored.split(':')[0])) === stored;
}
