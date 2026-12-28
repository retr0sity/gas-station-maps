// Login tokens (JWT, HS256) that are valid for one day
const DAY = 24 * 60 * 60;
const encoder = new TextEncoder();
const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const decode = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const importKey = (secret) => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function makeToken(payload, secret, now = Date.now() / 1000) {
  const part = (value) => encode(encoder.encode(JSON.stringify(value)));
  const text = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ ...payload, exp: Math.floor(now) + DAY })}`;
  return `${text}.${encode(new Uint8Array(await crypto.subtle.sign('HMAC', await importKey(secret), encoder.encode(text))))}`;
}

/** The contents of the token, or null if it is not one of ours or too old. */
export async function readToken(token, secret, now = Date.now() / 1000) {
  try {
    const [head, body, signature] = token.split('.');
    if (!(await crypto.subtle.verify('HMAC', await importKey(secret), decode(signature), encoder.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(body)));
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}
