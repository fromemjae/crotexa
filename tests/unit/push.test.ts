import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from "node:crypto";
import { describe, expect, it } from "vitest";

import { PUSH } from "@/config/push";
import { supabaseAdmin, type Admin } from "@/llm/relay/supabaseAdmin";
import { pushMessage } from "@/push/messages";
import { isAllowedEndpoint, runPush } from "@/push/sender";
import { b64urlDecode, b64urlEncode, encryptPayload, generateKeyPair, vapidAuthorization } from "@/push/webpush";

const b64 = (s: string) => Buffer.from(s, "base64url");

/** What a browser does with a push (independent implementation on node:crypto). */
function decrypt(body: Uint8Array, client: ReturnType<typeof createECDH>, auth: Buffer): string {
  const b = Buffer.from(body);
  const [salt, serverPub, cipher] = [b.subarray(0, 16), b.subarray(21, 86), b.subarray(86)];
  const mac = (k: Buffer, ...d: Buffer[]) => createHmac("sha256", k).update(Buffer.concat(d)).digest();
  const one = Buffer.from([1]);
  const ikm = mac(mac(auth, client.computeSecret(serverPub)), Buffer.from("WebPush: info\0"), client.getPublicKey(), serverPub, one);
  const prk = mac(salt, ikm);
  const d = createDecipheriv("aes-128-gcm", mac(prk, Buffer.from("Content-Encoding: aes128gcm\0"), one).subarray(0, 16), mac(prk, Buffer.from("Content-Encoding: nonce\0"), one).subarray(0, 12));
  d.setAuthTag(cipher.subarray(-16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, -16)), d.final()]);
  expect(plain.at(-1)).toBe(2); // last-record delimiter
  return plain.subarray(0, -1).toString("utf8");
}

describe("web push crypto", () => {
  it("matches the RFC 8291 Appendix A test vector byte for byte", async () => {
    const out = await encryptPayload(
      "When I grow up, I want to be a watermelon",
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      {
        salt: "DGv6ra1nlYgDCS1FRnbzlw",
        publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
        privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      },
    );
    expect(b64urlEncode(out)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("signs a VAPID token the push service can verify", async () => {
    const keys = await generateKeyPair();
    const now = Date.parse("2026-12-09T00:00:00Z");
    const header = await vapidAuthorization("https://web.push.apple.com/abc", { ...keys, subject: "mailto:ops@example.com" }, now);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(keys.publicKey);
    const [h, p, s] = jwt!.split(".");
    expect(JSON.parse(b64(p!).toString())).toEqual({ aud: "https://web.push.apple.com", exp: now / 1000 + 43200, sub: "mailto:ops@example.com" });
    const pub = b64urlDecode(keys.publicKey);
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) } });
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, b64(s!))).toBe(true);
  });
});

describe("push sender", () => {
  const client = createECDH("prime256v1");
  client.generateKeys();
  const auth = Buffer.alloc(16, 7);
  const sub = (id: string, endpoint: string) => ({ id, endpoint, p256dh: client.getPublicKey().toString("base64url"), auth: auth.toString("base64url") });
  const limits = { newPerDay: 20, maxReviews: 200 };

  async function setup(claimed: unknown[], statusFor: (url: string) => number = () => 201) {
    const keys = await generateKeyPair();
    const rpcs: [string, Record<string, unknown>][] = [];
    const sent: { url: string; init: RequestInit }[] = [];
    const admin = { rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push([fn, args]), fn === "claim_due_pushes" ? claimed : null) } as unknown as Admin;
    const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "s", VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: "mailto:a@b.c" };
    const fetchFn = (async (url: string, init: RequestInit) => (sent.push({ url, init }), new Response(null, { status: statusFor(url) }))) as unknown as typeof fetch;
    return { env, rpcs, sent, deps: { admin, fetch: fetchFn, log: () => undefined } };
  }

  it("sends an encrypted reminder the phone can read", async () => {
    const { env, sent, deps, rpcs } = await setup([{ user_id: "u", kind: "reminder", count: 12, subscriptions: [sub("s1", "https://web.push.apple.com/one")] }]);
    expect(await runPush(env, limits, deps)).toEqual({ claimed: 1, sent: 1, gone: 0, failed: 0 });
    expect(rpcs[0]![1]).toMatchObject({ p_max_users: PUSH.maxUsersPerRun, p_new_per_day: 20 });
    const msg = JSON.parse(decrypt(sent[0]!.init.body as Uint8Array, client, auth));
    expect(msg).toEqual({ title: "12 cards to review today", body: "A short session now keeps them fresh.", url: "/review", tag: "reminder" });
  });

  it("removes expired and disallowed subscriptions and survives a refused one", async () => {
    const { env, sent, deps, rpcs } = await setup(
      [
        { user_id: "u", kind: "reminder", count: 1, subscriptions: [sub("dead", "https://fcm.googleapis.com/gone"), sub("evil", "https://169.254.169.254/latest")] },
        { user_id: "v", kind: "ai_ready", count: 1, lesson_id: "L1", subscriptions: [sub("busy", "https://fcm.googleapis.com/busy"), sub("ok", "https://fcm.googleapis.com/ok")] },
      ],
      (u) => (u.endsWith("/gone") ? 410 : u.endsWith("/busy") ? 500 : 201),
    );
    expect(await runPush(env, limits, deps)).toEqual({ claimed: 2, sent: 1, gone: 2, failed: 1 });
    expect(sent.some((s) => s.url.includes("169.254"))).toBe(false); // never contacted
    expect((rpcs.at(-1)![1].p_ids as string[]).sort()).toEqual(["dead", "evil"]);
  });

  it("claims nothing while VAPID keys are missing", async () => {
    const { env, rpcs, deps } = await setup([]);
    expect((await runPush({ ...env, VAPID_PRIVATE_KEY: undefined }, limits, deps)).skipped).toBeTruthy();
    expect(rpcs).toHaveLength(0);
  });

  it("stays within the Workers Free limit of 50 outgoing requests per run", () => {
    expect(PUSH.maxUsersPerRun * PUSH.maxDevicesPerUserPerRun + 2).toBeLessThanOrEqual(50);
  });

  it("allows real push services only", () => {
    for (const ok of ["https://web.push.apple.com/x", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-sg2p.notify.windows.com/w/?token=x"]) expect(isAllowedEndpoint(ok)).toBe(true);
    for (const bad of ["http://web.push.apple.com/x", "https://web.push.apple.com.evil.test/x", "https://evil.test/fcm.googleapis.com", "https://fcm.googleapis.com:8443/x", "nope"]) expect(isAllowedEndpoint(bad)).toBe(false);
  });

  it("links an ai_ready push to its lesson", () => {
    expect(pushMessage({ kind: "ai_ready", count: 1, lesson_id: "L1" })).toMatchObject({ url: "/lesson/L1", body: "Open Cortexa to finish your reviewer." });
  });
});

describe("relay database client", () => {
  it("accepts the empty 204 reply of functions that return nothing", async () => {
    const admin = supabaseAdmin("https://x.supabase.co", "k", (async () => new Response(null, { status: 204 })) as unknown as typeof fetch);
    expect(await admin.rpc("record_provider_usage", {})).toBeNull();
  });
});
