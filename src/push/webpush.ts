/**
 * Web Push on WebCrypto (no Node-only library), so it runs in the Cloudflare Worker:
 *  - RFC 8291 message encryption (aes128gcm): only the student's browser can read the text.
 *  - RFC 8292 VAPID: an ES256 token that identifies this server to the push service.
 */
export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;

export function b64urlDecode(s: string): Bytes {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)) as Bytes;
}

export function b64urlEncode(b: Uint8Array): string {
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)) as Bytes;
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hmac(key: Bytes, data: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data)) as Bytes;
}

/** A P-256 key pair as base64url: 65-byte uncompressed public point, 32-byte private scalar. */
function toJwk(publicKey: string, privateKey: string): JsonWebKey {
  const pub = b64urlDecode(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("Public key must be an uncompressed P-256 point");
  return { kty: "EC", crv: "P-256", x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)), d: privateKey, ext: true };
}

export async function generateKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return { publicKey: b64urlEncode(raw), privateKey: jwk.d! };
}

/** Encrypts one message. `fixed` exists for the RFC 8291 test vector only. */
export async function encryptPayload(
  payload: string,
  sub: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  fixed?: { salt: string; publicKey: string; privateKey: string },
): Promise<Bytes> {
  const server = fixed ?? (await generateKeyPair());
  const salt = fixed ? b64urlDecode(fixed.salt) : (crypto.getRandomValues(new Uint8Array(16)) as Bytes);
  const serverPub = b64urlDecode(server.publicKey);
  const clientPub = b64urlDecode(sub.p256dh);

  const ecdh = { name: "ECDH", namedCurve: "P-256" };
  const priv = await crypto.subtle.importKey("jwk", toJwk(server.publicKey, server.privateKey), ecdh, false, ["deriveBits"]);
  const pub = await crypto.subtle.importKey("raw", clientPub, ecdh, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256)) as Bytes;

  const one = new Uint8Array([1]);
  const ikm = await hmac(await hmac(b64urlDecode(sub.auth), shared), concat(utf8("WebPush: info\0"), clientPub, serverPub, one));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(utf8("Content-Encoding: aes128gcm\0"), one))).slice(0, 16);
  const nonce = (await hmac(prk, concat(utf8("Content-Encoding: nonce\0"), one))).slice(0, 12);

  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(utf8(payload), new Uint8Array([2]))));
  const header = concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([serverPub.length]), serverPub); // record size 4096
  return concat(header, body);
}

/** `Authorization` value for one push service origin (valid 12 hours). */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, nowMs: number): Promise<string> {
  const part = (o: unknown) => b64urlEncode(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: vapid.subject })}`;
  const key = await crypto.subtle.importKey("jwk", toJwk(vapid.publicKey, vapid.privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(unsigned)));
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${vapid.publicKey}`;
}
