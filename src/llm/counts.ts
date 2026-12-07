/** Splits a question total by the type mix (dependency-free: imported by the app shell). */
export function questionCounts(total: number, mix: { mcq: number; tf: number; identification: number }) {
  const sum = mix.mcq + mix.tf + mix.identification || 1;
  const tf = Math.round((total * mix.tf) / sum);
  const identification = Math.round((total * mix.identification) / sum);
  return { mcq: Math.max(0, total - tf - identification), tf, identification };
}
