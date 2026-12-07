import { VENDOR } from "./vendorPaths.gen";

/**
 * Lazy loader for the self-hosted parsing libraries in /vendor (see scripts/vendor.ts).
 * Nothing here runs until the student opens a file, so the app's first load stays small.
 */
const base = (process.env.EXPO_BASE_URL ?? "").replace(/\/$/, "");
export const vendorUrl = (key: keyof typeof VENDOR, file: string) => `${base}${VENDOR[key]}/${file}`;

const loaded = new Map<string, Promise<void>>();

function inject(src: string, type?: "module"): Promise<void> {
  const existing = loaded.get(src);
  if (existing) return existing;
  const p = new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    if (type) el.type = type;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      loaded.delete(src);
      reject(new Error(`Couldn't load ${src.split("/").pop()}. Check your connection and try again.`));
    };
    document.head.appendChild(el);
  });
  loaded.set(src, p);
  return p;
}

export async function loadScriptGlobal<T>(src: string, globalName: string): Promise<T> {
  await inject(src);
  const g = (globalThis as Record<string, unknown>)[globalName];
  if (!g) throw new Error(`${globalName} failed to initialise`);
  return g as T;
}

export async function loadModuleGlobal<T>(src: string, globalName: string): Promise<T> {
  await inject(src, "module");
  const g = (globalThis as Record<string, unknown>)[globalName];
  if (!g) throw new Error(`${globalName} failed to initialise`);
  return g as T;
}
