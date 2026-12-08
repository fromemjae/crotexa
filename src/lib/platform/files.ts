import { Platform } from "react-native";

/**
 * Hands a generated file to the student: the share sheet on phones (Save to Files, AirDrop,
 * Messages), a normal download elsewhere. Resolves false if they closed the share sheet.
 */
export async function saveTextFile(name: string, text: string, mime: string): Promise<boolean> {
  if (Platform.OS !== "web") throw new Error("Saving files works in the web app.");
  const file = new File([text], name, { type: mime });
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return false;
      // Not allowed right now (the tap is too long ago): fall through to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export const safeFileName = (s: string) => s.normalize("NFKD").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "cortexa";
