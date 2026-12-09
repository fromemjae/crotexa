/**
 * Keyboard behaviour of a radio group (WAI-ARIA): one Tab stop, arrow keys move and choose.
 * Spread `group` on the radiogroup and `option(i)` on each radio. Web only; ignored elsewhere.
 */
export function radioKeys(selected: number) {
  const onKeyDown = (e: { key: string; currentTarget: HTMLElement; preventDefault: () => void }) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = radios.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault(); // the page would scroll
    const next = radios[(at + step + radios.length) % radios.length]!;
    next.focus();
    next.click();
  };
  return {
    group: { onKeyDown } as object,
    option: (i: number) => ({ tabIndex: i === Math.max(0, selected) ? 0 : -1 }) as const,
  };
}

/** True when a key press belongs to the focused control, so page shortcuts must leave it alone. */
export const onControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, textarea, button, a, [role="button"], [role="link"], [role="switch"]') !== null;
