import { renderMenuArt } from './render.ts';
export type SetupPanel = 'play' | 'online' | 'challenge';
/** UI-only navigation. It never changes the current match or network settings. */
export function mountGameUI() {
  const setup = document.getElementById('setup')!;
  const close = document.getElementById('setup-close')!;
  const toggle = document.getElementById('setup-toggle')!;
  let active = false;
  const setMenu = (open: boolean) => {
    setup.hidden = !open;
    document.body.classList.toggle('menu-visible', open);
    close.hidden = !active;
    document.getElementById('setup-leave')!.hidden = !active;
    toggle.setAttribute('aria-expanded', String(open));
  };
  close.onclick = () => { setMenu(false); document.getElementById('game')!.focus({ preventScroll: true }); };
  setup.addEventListener('keydown', event => {
    if (!event.defaultPrevented && !(event.target as HTMLElement).closest('[role=combobox],[role=listbox],[role=option]') && event.key === 'Escape' && !event.isComposing && active) { event.preventDefault(); event.stopPropagation(); close.click(); }
  });
  function portraits() {
    for (const id of ['p1', 'p2']) {
      const c = document.getElementById('portrait-' + id) as HTMLCanvasElement;
      renderMenuArt(c.getContext('2d')!, (document.getElementById(id) as HTMLSelectElement).value === '0' ? 98 : 94);
    }
  }
  for (const id of ['p1', 'p2']) document.getElementById(id)!.addEventListener('change', portraits);
  const art = document.getElementById('menu-art') as HTMLCanvasElement;
  renderMenuArt(art.getContext('2d')!, 558); portraits();
  setMenu(true);
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.setup-tabs [role="tab"]')];
  const orientation = () => tabs[0].parentElement!.setAttribute('aria-orientation', matchMedia('(max-width:1000px), (pointer:coarse)').matches && !matchMedia('(orientation:landscape) and (max-height:600px)').matches ? 'horizontal' : 'vertical');
  orientation(); window.addEventListener('resize', orientation);
  const selectTab = (name: SetupPanel, focus = false) => {
    for (const tab of tabs) {
      const selected = tab.dataset.panel === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !selected;
      if (selected && focus) tab.focus({ preventScroll: true });
    }
  };
  for (const tab of tabs) {
    tab.onclick = () => selectTab(tab.dataset.panel as SetupPanel);
    tab.onkeydown = event => {
      const i = tabs.indexOf(tab);
      const next = ['ArrowRight', 'ArrowDown'].includes(event.key) ? (i + 1) % tabs.length : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? (i + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault();
      selectTab(tabs[next].dataset.panel as SetupPanel, true);
    };
  }
  const expand = document.getElementById('screen-size')!;
  const setExpanded = (active: boolean) => {
    document.body.classList.toggle('play-focus', active);
    expand.setAttribute('aria-pressed', String(active));
    expand.textContent = active ? '기본 화면' : matchMedia('(max-width:1000px), (pointer:coarse)').matches ? '집중 화면' : '화면 확대';
  };
  setExpanded(false);
  window.addEventListener('resize', () => setExpanded(document.body.classList.contains('play-focus')));
  expand.onclick = () => setExpanded(!document.body.classList.contains('play-focus'));
  return {
    selectTab, portraits,
    restoreLayout: () => setExpanded(false),
    begin: () => { active = true; document.body.classList.add('match-active'); setMenu(false); },
    home: () => { active = false; document.body.classList.remove('match-active'); setMenu(true); },
    openSettings: () => { setMenu(true); document.getElementById('stage')!.focus({ preventScroll: true }); },
    closeSettings: () => setMenu(false),
    get menuOpen() { return !setup.hidden; }
  };
}
