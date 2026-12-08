#!/usr/bin/env node
/**
 * Runs after `expo export -p web` (Node ≥ 22.18 runs this .ts file directly). Makes dist/ a complete PWA:
 *  0. Compiles src/sw/sw.ts → dist/sw.js with Node's built-in type stripper (no bundler needed).
 *  1. Fills sw.js with a build id and the precache list (shell + hashed bundles + fonts).
 *  2. Rewrites root-absolute links for a sub-path deploy when EXPO_BASE_URL is set (GitHub Pages).
 *  3. Writes 404.html (= index.html) so GitHub Pages serves the SPA on deep links.
 *  4. Adds the Content-Security-Policy: as a header in _headers (Cloudflare Pages / Netlify) and
 *     as a <meta> tag in index.html (GitHub Pages can't set headers). See scripts/csp.ts.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";

import { buildCsp, type CspEnv } from "./csp.ts";

// `expo export` reads .env itself; this script runs separately, so load it too (if present).
try {
  process.loadEnvFile(".env");
} catch {
  // no .env: CI passes the variables in the environment
}

const dist = path.resolve(process.argv[2] ?? "dist");
const base = (process.env.EXPO_BASE_URL ?? "").replace(/\/$/, "");

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const files = await walk(dist);
const rel = (f: string): string => "/" + path.relative(dist, f).split(path.sep).join("/");

const precache = [
  "/index.html",
  "/manifest.webmanifest",
  ...files
    .map(rel)
    .filter((p) => p.startsWith("/_expo/static/") || p.startsWith("/icons/") || /\.(ttf|woff2?)$/.test(p))
    .filter((p) => !p.endsWith(".map")),
].map((p) => base + p);

const hash = createHash("sha256");
for (const f of files.sort()) {
  hash.update(rel(f));
  hash.update(String((await stat(f)).size));
}
const buildId = hash.digest("hex").slice(0, 12);

const swSource = await readFile(path.resolve("src/sw/sw.ts"), "utf8");
const sw = stripTypeScriptTypes(swSource, { mode: "strip" })
  .replace(/^export \{\};?$/m, "")
  .replace("__BUILD_ID__", buildId)
  .replace("__BASE_URL__", base)
  .replace("__PRECACHE__", JSON.stringify(precache, null, 2));
await writeFile(path.join(dist, "sw.js"), sw);

// Expo already prefixes its own bundles with baseUrl; only the links from public/ still need it.
const rewriteRoot = (text: string): string =>
  base ? text.replace(/(href|src)="(\/(?!\/)[^"]*)"/g, (m, attr: string, url: string) => (url.startsWith(`${base}/`) ? m : `${attr}="${base}${url}"`)).replace(/"(start_url|scope|id|src)": "\//g, `"$1": "${base}/`) : text;

const indexPath = path.join(dist, "index.html");
let index = rewriteRoot(await readFile(indexPath, "utf8"));

// --- Content-Security-Policy ---
const inlineHashes = [...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `sha256-${createHash("sha256").update(m[1]!).digest("base64")}`);
const cspEnv = process.env as CspEnv;
const metaCsp = buildCsp(cspEnv, inlineHashes, { forMeta: true });
index = index.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${metaCsp}" />`);
const headersPath = path.join(dist, "_headers");
const headers = await readFile(headersPath, "utf8");
await writeFile(headersPath, headers.replace(/^\/\*\n/m, `/*\n  Content-Security-Policy: ${buildCsp(cspEnv, inlineHashes)}\n`));
await writeFile(indexPath, index);
await writeFile(path.join(dist, "404.html"), index);

const manifestPath = path.join(dist, "manifest.webmanifest");
await writeFile(manifestPath, rewriteRoot(await readFile(manifestPath, "utf8")));

console.log(`postexport: build ${buildId}, ${precache.length} files precached, CSP with ${inlineHashes.length} inline-script hash(es)${base ? `, base ${base}` : ""}`);
