import { Buttons } from './input.ts';

/** Each finger owns an input source. The movement pad supports sliding across directions. */
export function bindTouchControls(root: HTMLElement, buttons: Buttons, enabled: () => boolean) {
  const held = new Map<number, { origin: HTMLButtonElement; current: HTMLButtonElement | null; movement: boolean }>();
  const pad = root.querySelector<HTMLElement>('.touch-move');
  const source = (id: number) => 'touch:' + id;
  const find = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLButtonElement>('button[data-key]') : null;
  // Resolve the entire pad, including its gap. A held thumb may drift 24px;
  // starting a gesture still requires touching the actual pad.
  function movementAt(x: number, y: number, margin: number) {
    if (!pad) return null;
    const r = pad.getBoundingClientRect();
    if (x < r.left - margin || x > r.right + margin || y < r.top - margin || y > r.bottom + margin) return null;
    const button = pad.querySelector<HTMLButtonElement>(`button[data-key="${x < (r.left + r.right) / 2 ? 1 : 2}"]`);
    return button && !button.disabled ? button : null;
  }
  function paint() {
    for (const button of root.querySelectorAll('button')) button.classList.toggle('active', [...held.values()].some(p => p.current === button));
  }
  function release(id: number, cancelled: boolean) {
    if (!held.delete(id)) return;
    if (cancelled) buttons.cancel(source(id)); else buttons.up(source(id));
    if (root.hasPointerCapture(id)) root.releasePointerCapture(id);
    paint();
  }
  root.addEventListener('pointerdown', e => {
    const onPad = e.target instanceof Element && !!e.target.closest('.touch-move');
    const button = onPad ? movementAt(e.clientX, e.clientY, 0) : find(e.target);
    if (!button || !root.contains(button) || button.disabled || e.button !== 0) return;
    e.preventDefault();
    if (!enabled()) return;
    held.set(e.pointerId, { origin: button, current: button, movement: !!button.closest('.touch-move') });
    buttons.down(source(e.pointerId), Number(button.dataset.key));
    root.setPointerCapture(e.pointerId); paint();
  });
  root.addEventListener('pointermove', e => {
    const finger = held.get(e.pointerId); if (!finger) return;
    e.preventDefault();
    if (!enabled()) { release(e.pointerId, true); return; }
    const hit = finger.movement ? movementAt(e.clientX, e.clientY, 24) : find(document.elementFromPoint(e.clientX, e.clientY));
    const next = hit && root.contains(hit) && !hit.disabled && (finger.movement || hit === finger.origin) ? hit : null;
    if (next === finger.current) return;
    finger.current = next;
    buttons.move(source(e.pointerId), next ? Number(next.dataset.key) : 0); paint();
  });
  root.addEventListener('pointerup', e => release(e.pointerId, false));
  for (const name of ['pointercancel', 'lostpointercapture']) root.addEventListener(name, e => release((e as PointerEvent).pointerId, true));
  root.addEventListener('contextmenu', e => e.preventDefault());
  return { clear() { for (const id of [...held.keys()]) release(id, true); } };
}
