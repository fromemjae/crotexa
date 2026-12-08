/** "20:00" or "20:00:00" → "8 PM"; "07:30" → "7:30 AM". */
export function timeLabel(time: string): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
