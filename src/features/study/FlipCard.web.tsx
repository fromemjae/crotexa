import type { ReactNode } from "react";

/**
 * 3D flip (web): CSS transform on the compositor, so the turn stays at 60 fps on iPhone.
 * Reduced-motion users get an instant swap (web.css).
 */
export function FlipCard({ flipped, front, back }: { flipped: boolean; front: ReactNode; back: ReactNode }) {
  return (
    <div className="cx-flip" style={{ width: "100%", height: "100%" }}>
      <div className="cx-flip-inner" data-flipped={flipped ? "true" : "false"}>
        <div className="cx-flip-face" aria-hidden={flipped}>
          {front}
        </div>
        <div className="cx-flip-face cx-flip-back" aria-hidden={!flipped}>
          {back}
        </div>
      </div>
    </div>
  );
}
