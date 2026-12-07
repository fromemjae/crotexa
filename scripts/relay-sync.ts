/**
 * Copies the shared relay code (src/llm + src/config/relay.ts) into
 * supabase/functions/_shared/cortexa so the Supabase CLI can bundle it (it only bundles files
 * under supabase/functions). The Cloudflare Worker imports src/llm directly.
 * Run: node scripts/relay-sync.ts
 */
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "supabase/functions/_shared/cortexa");

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "config"), { recursive: true });
await cp(path.join(root, "src/llm"), path.join(out, "llm"), { recursive: true });
await cp(path.join(root, "src/config/relay.ts"), path.join(out, "config/relay.ts"));
console.log(`relay code copied to ${path.relative(root, out)}`);
