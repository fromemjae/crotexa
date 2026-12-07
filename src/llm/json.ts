/**
 * Pulls a JSON value out of model text: tolerates ```json fences, leading prose and trailing
 * commentary by taking the outermost balanced object/array. Returns undefined when none parses.
 */
export function extractJson(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(text);
  } catch {
    // fall through to scanning
  }
  const start = text.search(/[[{]/);
  if (start === -1) return undefined;
  const open = text[start]!;
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) {
      const candidate = text.slice(start, i + 1);
      try {
        return JSON.parse(candidate);
      } catch {
        // Trailing commas are the most common model slip.
        try {
          return JSON.parse(candidate.replace(/,\s*([}\]])/g, "$1"));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}

/** The single-retry repair prompt (plan §5.2: invalid → one repair attempt → next provider). */
export function repairPrompt(raw: string, problem: string, shape: string): string {
  return [
    "The JSON below is invalid for the required shape. Return ONLY the corrected JSON, nothing else.",
    `Problem: ${problem.slice(0, 600)}`,
    `Required shape: ${shape}`,
    "Broken JSON:",
    raw.slice(0, 24_000),
  ].join("\n\n");
}
