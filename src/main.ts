import {prepareInviteIntent} from './invite-intent.ts';
prepareInviteIntent(document,location.href);
import { setInterfaceText } from './interface-text.ts';
import { createMatchSnapshot } from './match-snapshot.ts';
import { startI18n, mountLanguageSwitch, lang, englishCopy } from './i18n.ts';
import { playerName, selfPlayerName } from './player-identity.ts';
import { setIdentityLabel } from './identity-label.ts';
import { completeInviteIntent } from './invite-intent.ts';
import {installSelectControls} from './vendor/ui-controls/custom-select.mjs';
import { bindTouchControls } from './touch.ts';
import { mountViewport } from './viewport.ts';
import { mountChat } from './chat.ts';
import { mountGameUI } from './ui.ts';
import {mountSharing} from './sharing.ts';
import { TickClock } from './core.ts';
import { createGame, cpu, step, type Rules, type Game } from './sim.ts';
import { render } from './render.ts';
import { Online } from './net.ts';
import { PRESETS, passwordPreset } from './presets.ts';
import { createOfflineMatch, nextSecret, matchDescription, type MatchSetup } from './match.ts';
import { OriginalAudio } from './audio.ts';
import { Buttons } from './input.ts';
startI18n();
mountLanguageSwitch(document.querySelector('.site-header nav'));
installSelectControls({theme:'etherena'});
// Sharing stays usable while the game data loads.
mountSharing();
const ui = mountGameUI();
mountViewport();
const $ = <T extends HTMLElement,>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game'),
  context = canvas.getContext('2d')!;
// Keep the simulation in800×500 coordinates; rasterize vectors at display density.
function resizeCanvas() {
  const width = Math.max(1, Math.round(canvas.getBoundingClientRect().width * Math.min(2, window.devicePixelRatio || 1)));
  const height = Math.max(1, Math.round(width * 500 / 800));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}
new ResizeObserver(resizeCanvas).observe(canvas);
window.addEventListener('resize', resizeCanvas);
resizeCanvas();
let game = createGame(rules()),
  mode: 'solo' | 'local' | 'dummy' | 'online' = 'solo',
  started = false,
  paused = false,
  online: Online | null = null,
  sound = false;
const chat = mountChat(() => canvas.focus({ preventScroll: true }));
let offlineSetup: MatchSetup | null = null;
const audio = new OriginalAudio(state => $('sound').title = state);
const player1 = new Buttons(),
  player2 = new Buttons();
const touch = bindTouchControls(document.querySelector<HTMLElement>('.touch')!, player1, () => started && !paused && !ui.menuOpen && !online?.remotePaused && game.phase !== 'over');
const keys1 = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyF', 'KeyG', 'KeyH', 'KeyV', 'KeyB', 'KeyN'],
  keys2 = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI', 'KeyO'];
function rules(): Rules {
  return {
    stage: Number($<HTMLSelectElement>('stage').value),
    fighters: [Number($<HTMLSelectElement>('p1').value), Number($<HTMLSelectElement>('p2').value)],
    legacyProjectile: true,
    modes: [...document.querySelectorAll<HTMLInputElement>('input[name="secret-mode"]:checked')].map(x => x.value),
    hyper: $('hyper') instanceof HTMLSelectElement && $<HTMLSelectElement>('hyper').value === '1',
    hp: [Number($<HTMLSelectElement>('hp1').value), Number($<HTMLSelectElement>('hp2').value)]
  };
}
function resetControls() {
  touch.clear();
  player1.clear();
  player2.clear();
  for (const el of document.querySelectorAll('.touch button')) el.classList.remove('active');
}
window.addEventListener('orientationchange', resetControls);
function status(s: string) {
  setInterfaceText($('connection'), s);
}
function setPause(v: boolean) {
  last = performance.now();
  clock = new TickClock(35);
  paused = v;
  online?.pause(v);
  $('pause').textContent = '메뉴';
  $('pause').setAttribute('aria-expanded', String(paused && started));
  $('pause-menu').hidden = !paused || !started;
  if (paused) ui.closeSettings();
  resetControls();
}
function endOnline() {
  connecting = false;
  $<HTMLButtonElement>('host').disabled = false;
  $('join-form').querySelector<HTMLButtonElement>('button')!.disabled = false;
  online?.close();
  online = null;
  chat.bind(null);
  $<HTMLButtonElement>('copy').disabled = true;
  $<HTMLButtonElement>('send').disabled = $<HTMLButtonElement>('copy').disabled;
}
function syncRules(r: Rules) {
  $<HTMLSelectElement>('stage').value = String(r.stage);
  $<HTMLSelectElement>('p1').value = String(r.fighters[0]);
  $<HTMLSelectElement>('p2').value = String(r.fighters[1]);
  $<HTMLSelectElement>('hyper').value = r.hyper ? '1' : '0';
  for (const [i, id] of ['hp1', 'hp2'].entries()) $<HTMLSelectElement>(id).value = String(r.hp?.[i] ?? 100);
  for (const box of document.querySelectorAll<HTMLInputElement>('input[name="secret-mode"]')) box.checked = r.modes?.includes(box.value) ?? false;
}
function launchOffline(setup: MatchSetup) {
  endOnline();
  offlineSetup = structuredClone(setup);
  syncRules(setup.rules);
  $<HTMLSelectElement>('difficulty').value = String(setup.difficulty);
  mode = setup.kind;
  ui.selectTab(setup.preset ? 'challenge' : 'play');
  game = createOfflineMatch(setup);
  audio.reset();
  $('match-details').textContent = matchDescription(game, mode);
  started = true;
  setPause(false);
  ui.begin();
  $('overlay').hidden = true;
  $('overlay').classList.remove('result');
  $('next-secret').hidden = true;
  $('mode-label').textContent = setup.preset ? PRESETS.find(p => p[0] === setup.preset)![1] : {
    solo: 'CPU 대전',
    local: '로컬 2인',
    dummy: '조작 연습'
  }[setup.kind];
  $('mode-label').textContent += ' · ' + ['Treetop', 'Pitfall', 'City', 'Snow'][game.engine.S.lvl - 1];
  // Phones play with the on-screen buttons; keyboard keys mean nothing there.
  const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
  status(setup.kind === 'local' ? (touch ? '화면 버튼은 P1 · P2는 키보드 방향키' : 'P1 WASD · P2 방향키') : touch ? '아래 버튼으로 이동 · 점프 · 기술' : 'WASD 이동 · FGH / VBN 기술');
  canvas.focus({ preventScroll: true });
}
function start(next: 'solo' | 'local' | 'dummy') {
  launchOffline({
    kind: next,
    rules: rules(),
    difficulty: Number($<HTMLSelectElement>('difficulty').value)
  });
}
for (const name of ['solo', 'local', 'dummy'] as const) $(name).onclick = () => start(name);
for (const [value, label] of PRESETS) {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  $('preset').append(o);
}
$('start-preset').onclick = () => launchOffline({
  kind: 'solo',
  rules: rules(),
  difficulty: Number($<HTMLSelectElement>('difficulty').value),
  preset: $<HTMLSelectElement>('preset').value
});
$('password-form').onsubmit = e => {
  e.preventDefault();
  const code = $<HTMLInputElement>('password').value.trim().toUpperCase();
  const preset = passwordPreset(code);
  if (preset) {
    $<HTMLSelectElement>('preset').value = preset[0];
    $('password-status').textContent = preset[1] + ' 선택됨';
  } else $('password-status').textContent = '비밀번호를 확인하세요.';
};
$('quick').onclick = () => {
  if (mode === 'online' && online) { if (online.failure) void connect(); else online.ready(); return; }
  if (started && mode !== 'online' && offlineSetup) launchOffline(offlineSetup);else start('solo');
};
$('next-secret').onclick = () => {
  if (!offlineSetup) return;
  const id = nextSecret(offlineSetup.preset, game.winner);
  if (id) {
    $<HTMLSelectElement>('preset').value = id;
    launchOffline({
      ...offlineSetup,
      preset: id
    });
  }
};
$('pause').onclick = () => { setPause(!paused); if (paused) $('resume-game').focus({ preventScroll: true }); else canvas.focus({ preventScroll: true }); };
$('resume-game').onclick = () => { setPause(false); canvas.focus({ preventScroll: true }); };
$('setup-leave').onclick = () => $('menu').click();
$('pause-exit').onclick = () => $('menu').click();
$('pause-settings').onclick = () => { $('pause-menu').hidden = true; ui.openSettings(); };
$('setup-toggle').onclick = () => {
  if (ui.menuOpen && started) { ui.closeSettings(); canvas.focus({ preventScroll: true }); }
  else { if (started && (mode !== 'online' || online?.running)) setPause(true); $('pause-menu').hidden = true; ui.openSettings(); }
};
$('lobby-copy').onclick = () => $('copy').click();
$('online-ready').onclick = () => online?.ready();
$('online-retry').onclick = () => { void connect(); };
$('online-cancel').onclick = () => $('menu').click();
$('menu').onclick = () => {
  ui.restoreLayout();
  started = false;
  ui.home();
  endOnline();
  audio.reset();
  resetControls();
  paused = false;
  $('pause-menu').hidden = true;
  mode = 'solo';
  $('pause').textContent = '메뉴'; $('pause').setAttribute('aria-expanded', 'false');
  $('mode-label').textContent = '대기 중';
  $('match-details').textContent = '';
  status('설정을 고른 뒤 다시 시작하세요.');
  $('overlay').hidden = true;
  $('overlay').classList.remove('result');
  $('overlay').querySelector('h2')!.textContent = '대기 중';
  $('overlay').querySelector('p:not(.eyebrow)')!.textContent = '경기 설정을 고른 뒤 시작하세요.';
  $('quick').textContent = 'CPU 대전 시작';
  $('next-secret').hidden = true;
};
$('sound').onclick = () => {
  sound = !sound;
  audio.set(sound);
  if (sound && started) {
    audio.resumeMusic(game.engine.S.music);
  }
  $('sound').textContent = sound ? '소리 켬' : '소리 끔';
  $('sound').setAttribute('aria-pressed', String(sound));
};
window.addEventListener('keydown', e => {
  if (e.defaultPrevented || !started || (e.target as HTMLElement).closest('input,select,textarea,[role=combobox],[role=listbox],[role=option]')) return;
  if (e.code === 'Enter' && e.target === canvas && mode === 'online') {
    e.preventDefault(); if (!e.repeat) { resetControls(); chat.focus(); } return;
  }
  if (e.code === 'Escape' || e.code === 'Enter' && e.target === canvas) {
    e.preventDefault();
    if (!e.repeat) setPause(!paused);
    return;
  }
  if ((e.target as HTMLElement).matches('button,summary') && !(e.target as HTMLElement).closest('.touch')) return;
  for (const [keys, buttons] of [[keys1, player1], [keys2, player2]] as const) {
    const aliases = ['Numpad4', 'Numpad5', 'Numpad6', 'Numpad1', 'Numpad2', 'Numpad3'];
    const index = keys === keys2 && aliases.includes(e.code) ? aliases.indexOf(e.code) + 4 : keys.indexOf(e.code);
    if (index >= 0) {
      e.preventDefault();
      if (!e.repeat) buttons.down(e.code, 1 << index);
    }
  }
});
document.addEventListener('focusin', e => { if ((e.target as HTMLElement).matches('input,select,textarea,button,summary')) resetControls(); });
window.addEventListener('keyup', e => {
  player1.up(e.code);
  player2.up(e.code);
});
window.addEventListener('blur', () => {
  if (started) setPause(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && started) setPause(true);
  // Phones background the page while someone shares the invite in another app (0.11.0).
  online?.setAway(document.hidden);
});
addEventListener('pagehide', e => { if (!e.persisted) online?.close(); });
addEventListener('pageshow', e => { if (e.persisted) online?.resume(); });
addEventListener('online', () => online?.resume());
$('help-toggle').onclick = () => {
  const guide = $<HTMLDetailsElement>('controls-panel');
  guide.open = true;
  if (started) setPause(true);
  $<HTMLDialogElement>('help-dialog').showModal();
};
$('help-close').onclick = () => $<HTMLDialogElement>('help-dialog').close();
$('setup-close').addEventListener('click', () => { if (paused) $('pause-menu').hidden = false; });
let connecting = false;
async function connect(code?: string) {
  if (connecting) return;
  ui.restoreLayout();
  endOnline();
  connecting = true;
  $<HTMLButtonElement>('host').disabled = true;
  $('join-form').querySelector<HTMLButtonElement>('button')!.disabled = true;
  resetControls();
  paused = false;
  mode = 'online';
  ui.selectTab('online');
  last = performance.now();
  clock = new TickClock(35);
  started = true;
  ui.begin();
  $('overlay').hidden = true;
  $('overlay').classList.remove('result');
  $('mode-label').textContent = '온라인 대전';
  $('pause').textContent = '메뉴'; $('pause').setAttribute('aria-expanded', 'false');
  $('pause-menu').hidden = true;
  const selected = rules();
  game = createGame(selected);
  $('match-details').textContent = '상대 연결 후 경기 조건이 표시됩니다.';
  game.engine.audio.length = 0;
  audio.reset();
  const session = online = new Online(selected, status, { delay: Number($<HTMLSelectElement>('net-delay').value) });
  chat.bind(session);
  lastOnlineRules = null;
  try {
    await session.connect(code);
    if (online !== session) {
      session.close();
      return;
    }
    $<HTMLInputElement>('code').value = session.code;
    $<HTMLButtonElement>('copy').disabled = false;
    $<HTMLButtonElement>('send').disabled = $<HTMLButtonElement>('copy').disabled;
  } catch (e) {
    session.close();
    if (online === session) status(e instanceof Error ? e.message : '연결 실패');
  } finally {
    if (online === session) {
      connecting = false;
      $<HTMLButtonElement>('host').disabled = false;
      $('join-form').querySelector<HTMLButtonElement>('button')!.disabled = false;
    }
  }
}
$('host').onclick = () => {
  void connect();
};
$('join-form').onsubmit = e => {
  e.preventDefault();
  const code = $<HTMLInputElement>('code').value.trim().toUpperCase();
  if (!/^[A-Z2-9]{8}$/.test(code)) {
    status('8자리 초대 코드를 확인해 주세요.');
    return;
  }
  void connect(code);
};
function inviteHref(): string | null {
  if (!online?.code || online.failure || online.connected || online.signalingLost) return null;
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('room', online.code);
  return u.href;
}
// 0.11.2: the invite says which game and room it opens (no names).
const inviteText = () => (online?.code ? (lang !== 'ko' ? englishCopy(`Etherena 1:1 match invite — room code ${online.code}. Open the link to join right away.`) : `천공대전 1:1 대전 초대 — 방 코드 ${online.code}. 링크를 열면 바로 참가해요.`) : '');
$('copy').onclick = () => {
  const href = inviteHref();
  if (!href) return;
  void navigator.clipboard.writeText(inviteText() + '\n' + href).then(() => status('초대 링크를 복사했어요.'), () => status('복사가 안 되면 화면의 8자리 코드를 전달해 주세요.'));
};
// 0.11.1: send the invite straight to a messenger with the phone's share sheet (title + link only). The sheet
// opens over the game; picking an app switches to it and the room waits up to 3 minutes (0.11.0).
const canShareInvite = typeof navigator.share === 'function';
$('send').hidden = $('lobby-send').hidden = !canShareInvite;
$('send').onclick = $('lobby-send').onclick = () => {
  const href = inviteHref();
  if (!href) return;
  navigator.share({ title: document.title, text: inviteText(), url: href }).catch((error: unknown) => {
    if ((error as DOMException)?.name !== 'AbortError') $('copy').click();
  });
};
completeInviteIntent(document, location.href);
let last = performance.now(),
  clock = new TickClock(35);
let lastOnlineRules: Rules | null = null;
let wasRemotePaused = false;
let failedSession: Online | null = null;
for (const id of ['stage', 'p1', 'p2', 'hyper', 'hp1', 'hp2', 'net-delay']) $(id).addEventListener('change', () => {
  if (!started) { game = createGame(rules()); game.engine.audio.length = 0; }
  if (mode !== 'online' || !online || online.failure) return;
  if (online.slot) { if (id === 'p2') online.chooseFighter(Number($<HTMLSelectElement>('p2').value)); }
  else online.setRules(rules(), Number($<HTMLSelectElement>('net-delay').value));
});
for (const box of document.querySelectorAll<HTMLInputElement>('input[name="secret-mode"]')) box.addEventListener('change', () => {
  if (!started) { game = createGame(rules()); game.engine.audio.length = 0; }
  if (mode === 'online' && online && !online.slot) online.setRules(rules());
});
const matchSnapshot = createMatchSnapshot();
function frame(now: number) {
  chat.update();
  if (mode === 'online' && online) {
    if (online.rules !== lastOnlineRules) {
      lastOnlineRules = online.rules;
      syncRules(online.rules);
      ui.portraits();
      $<HTMLSelectElement>('net-delay').value = String(online.delay);
      const preview = createGame(online.rules);
      $('match-details').textContent = matchDescription(preview, 'online');
    }
    if (online.game && game !== online.game) {
      audio.reset(); game = online.game;
      last = now; clock = new TickClock(35); paused = false;
      resetControls(); $('pause').textContent = '메뉴'; $('pause').setAttribute('aria-expanded', 'false');
      $('overlay').hidden = true; $('overlay').classList.remove('result');
      ui.begin(); $('pause-menu').hidden = true;
      $('next-secret').hidden = true; if (!document.activeElement?.closest('#room-chat')) canvas.focus({ preventScroll: true });
      $('mode-label').textContent = `온라인 · 내 캐릭터 P${online.slot + 1} · ${online.round}번째 경기`;
    }
    if (wasRemotePaused !== online.remotePaused) {
      wasRemotePaused = online.remotePaused; resetControls(); clock = new TickClock(35); last = now;
    }
    if (online.failure && failedSession !== online) { audio.reset(); resetControls(); failedSession = online; }
    $('online-lobby').hidden = !online.failure && online.running && game.phase !== 'over';
    $('invite-bar').hidden = !!online.connected || !!online.failure;
    if ($('online-code').textContent !== online.code) $('online-code').textContent = online.code;
    $<HTMLButtonElement>('lobby-copy').disabled = !online.code || !!online.failure;
    if (online.failure) setInterfaceText($('online-role'), '대전 연결 종료');
    else setIdentityLabel($('online-role'), playerName('P'+(online.slot+1),online.slot), online.slot ? ' · 참가자' : ' · 방장');
    setInterfaceText($('online-players'), online.failure || `나: ${online.localReady ? '준비 완료' : '준비 전'} / 상대: ${online.connected ? online.remoteReady ? '준비 완료' : '준비 전' : '연결 대기'}`);
    $('online-ready').hidden = !!online.failure;
    $('online-retry').hidden = !online.failure;
    $<HTMLButtonElement>('online-ready').disabled = !online.canConfigure;
    setInterfaceText($('online-ready'), online.localReady ? '준비 취소' : game.phase === 'over' && online.game ? '재대전 준비' : '준비 완료');
    status(online.message);
  } else $('online-lobby').hidden = true;
  const elapsed = Math.min(1000000, Math.max(0, Math.round((now - last) * 1000)));
  last = now;
  if (started && !paused) {
    for (let n = clock.advance(elapsed, 8); n > 0; n--) {
      if (mode === 'online') {
        if (online?.advance(player1.read())) player1.consumed();
      } else {
        game = step(game, [player1.read(), mode === 'local' ? player2.read() : mode === 'dummy' ? 0 : cpu(game, 1)]);
        player1.consumed();
        player2.consumed();
      }
    }
  }
  const settingsTitle = document.querySelector('.settings > h2')!;
  const title = started && (mode !== 'online' || game.phase === 'over') ? '다음 경기 설정' : '천공대전';
  setInterfaceText(settingsTitle, title);
  render(context, game, paused || !!online?.remotePaused);
  canvas.dataset.tick = String(game.tick);
  canvas.dataset.stage = String(game.engine.S.lvl);
  canvas.dataset.mode = mode;
  canvas.dataset.preset = mode === 'online' ? '' : offlineSetup?.preset ?? '';
  canvas.dataset.phase = game.phase;
  canvas.dataset.hp = game.fighters.map(f => f.hp).join(',');
  const snapshot = matchSnapshot(game);
  if (canvas.dataset.match !== snapshot) canvas.dataset.match = snapshot;
  $<HTMLButtonElement>('copy').disabled=!online?.code || !!online.failure || !!online.connected || !!online.signalingLost;
  $<HTMLButtonElement>('send').disabled = $<HTMLButtonElement>('copy').disabled;
  canvas.dataset.connected = String(online?.running ?? false);
  canvas.dataset.agreedTick = String(online?.agreedTick ?? 0);
  canvas.dataset.round = String(online?.round ?? 0);
  canvas.dataset.networkState = online?.state ?? 'offline';
  canvas.dataset.ready = online ? [online.localReady, online.remoteReady].join(',') : '';
  canvas.dataset.delay = String(online?.delay ?? 0);
  canvas.dataset.rtt = String(online?.rtt ?? '');
  const inRoom = mode === 'online' && started && online && !online.failure;
  const editable = inRoom && online!.state !== 'starting' && (!online!.game || online!.game.phase === 'over');
  for (const id of ['stage', 'p1', 'p2', 'hyper', 'hp1', 'hp2', 'difficulty', 'net-delay']) {
    $<HTMLSelectElement>(id).disabled = !!inRoom && (!editable || id === 'difficulty' || (online!.slot ? id !== 'p2' || !online!.canConfigure : id === 'p2' && !!online!.connected));
  }
  for (const box of document.querySelectorAll<HTMLInputElement>('input[name="secret-mode"]')) box.disabled = !!inRoom && (!editable || !!online!.slot);
  $<HTMLButtonElement>('menu').disabled = !started;
  $<HTMLButtonElement>('pause').disabled = !started || mode === 'online' && !online?.running;
  audio.consume(game.engine.audio);
  if (started && game.phase === 'over') {
    $('overlay').hidden = false;
    $('overlay').classList.add('result');
    const resultTitle = $('overlay').querySelector('h2')!;
    if (game.winner < 0) setInterfaceText(resultTitle, '무승부');
    else setIdentityLabel(resultTitle, mode === 'online' ? playerName('P'+(game.winner+1),game.winner) : game.winner === 0 ? selfPlayerName('P1') : mode === 'local' ? playerName('P2') : 'P2', ' 승리');
    const next = offlineSetup && mode !== 'online' ? nextSecret(offlineSetup.preset, game.winner) : null;
    $('next-secret').hidden = !next;
    setInterfaceText($('overlay').querySelector('p:not(.eyebrow)')!, next ? '다음 시크릿 레벨로 진행할 수 있습니다.' : mode === 'online' ? online?.failure || (online?.localReady ? '상대의 재대전 준비를 기다립니다.' : '양쪽이 준비하면 같은 방에서 다시 시작합니다.') : '');
    setInterfaceText($('quick'), mode === 'online' ? online?.failure ? '새 초대 방 만들기' : online?.localReady ? '준비 취소' : '재대전 준비' : '같은 설정으로 다시하기');
  }
  requestAnimationFrame(frame);
}
window.addEventListener('error', event => {
  document.body.dataset.error = event.message;
  status('게임을 실행하지 못했어요. 새로고침해 주세요.');
});
$('overlay').hidden = true;
requestAnimationFrame(frame);
for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-await]')) button.disabled = false;
$('overlay').querySelector('p:not(.eyebrow)')!.textContent = '경기 설정을 고른 뒤 시작하세요.';


window.addEventListener('pagehide', () => { online?.close(); audio.reset(); });
window.addEventListener('pageshow', event => { if (event.persisted && mode === 'online') $('menu').click(); });
