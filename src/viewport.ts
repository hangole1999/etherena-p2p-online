/** Keyboard geometry only; user pinch zoom never resizes the game's layout. */
export function mountViewport() {
  const root = document.documentElement;
  let layoutHeight = innerHeight;
  let pending = false;
  function setSize(name: string, value: number) {
    const text = value + 'px';
    if (root.style.getPropertyValue(name) !== text) root.style.setProperty(name, text);
  }
  function update() {
    pending = false;
    const v = window.visualViewport;
    const unzoomed = !v || v.scale === 1;
    if (unzoomed) layoutHeight = innerHeight;
    const typing = document.activeElement?.id === 'chat-input';
    const inset = v && unzoomed && typing ? Math.max(0, layoutHeight - v.height - v.offsetTop) : 0;
    setSize('--app-height', layoutHeight);
    setSize('--keyboard-inset', inset);
    setSize('--visible-height', v && unzoomed ? v.height : layoutHeight);
    document.body.classList.toggle('keyboard-open', inset > 80);
  }
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(update); } }
  window.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  update();
}
