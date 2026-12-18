/**
 * Phones and tablets on the prologue's pages (the game's own TouchControls.tsx, without React): the left
 * half of the screen is a floating thumbstick, the right half drags to look, and the buttons press the
 * same keys a keyboard would, so each page's own key handling does the rest. "E" prompts become "TAP"
 * and can be tapped themselves; the card's key list becomes the touch one.
 */
export const TOUCH = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;

// an iPhone has no fullscreen for pages: the nearest is drawing under the notch (viewport-fit=cover),
// which the player switches; the choice is kept for the other chapters
const IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
if (IOS) {
  const vp = document.querySelector<HTMLMetaElement>('meta[name=viewport]')!;
  const base = vp.content.replace(/,\s*viewport-fit=cover/, '');
  const css = document.createElement('style');
  css.textContent = `.tp-full { position: fixed; top: max(8px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); z-index: 60;
    padding: 6px 11px; border: 1px solid rgba(207,227,228,0.3); background: rgba(0,0,0,0.45); color: #cfe3e4;
    font: 500 10px/1 'IBM Plex Mono', monospace; letter-spacing: 0.18em; -webkit-tap-highlight-color: transparent; }`;
  document.head.appendChild(css);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tp-full';
  const set = (on: boolean) => {
    vp.content = on ? `${base}, viewport-fit=cover` : base;
    b.textContent = on ? 'FIT SCREEN' : 'FULL SCREEN';
    localStorage.setItem('nishi-ios-full', on ? '1' : '');
  };
  b.onclick = () => set(!vp.content.includes('cover'));
  set(localStorage.getItem('nishi-ios-full') === '1');
  document.body.appendChild(b);
}

const send = (type: 'keydown' | 'keyup', code: string) => dispatchEvent(new KeyboardEvent(type, { code }));

const CSS = `
html.touch, html.touch body { overscroll-behavior: none; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; }
.tp { position: fixed; inset: 0; z-index: 4; touch-action: none; }
.tp-stick { position: absolute; width: 112px; height: 112px; margin: -56px 0 0 -56px; border-radius: 50%; border: 1px solid rgba(239,232,216,0.3); background: rgba(0,0,0,0.3); pointer-events: none; }
.tp-stick.run { border-color: #c0392b; }
.tp-knob { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(239,232,216,0.32); }
.tp-hint { position: absolute; left: max(28px, env(safe-area-inset-left)); bottom: 26px; width: 92px; height: 92px; border-radius: 50%; border: 1px dashed rgba(239,232,216,0.25); display: grid; place-items: center; font: 400 10px 'IBM Plex Mono', monospace; letter-spacing: 0.2em; color: rgba(239,232,216,0.55); pointer-events: none; }
.tp-btns { position: absolute; right: max(16px, env(safe-area-inset-right)); bottom: 18px; display: flex; flex-wrap: wrap-reverse; justify-content: flex-end; align-items: flex-end; gap: 10px; max-width: 220px; }
.tp-btn { width: 58px; height: 58px; border-radius: 50%; border: 1px solid rgba(239,232,216,0.32); background: rgba(8,8,9,0.55); color: #efe8d8; font: 500 10px 'IBM Plex Mono', monospace; letter-spacing: 0.06em; padding: 0; touch-action: none; }
.tp-btn.big { width: 76px; height: 76px; font-size: 12px; }
.tp-btn.down { transform: scale(0.93); background: rgba(239,232,216,0.22); }
.tp-btn.ready { border-color: #e0574a; box-shadow: 0 0 18px rgba(190,40,30,0.6); }
html.touch .prompt.tp-tap { pointer-events: auto; width: fit-content; margin: 0 auto; padding: 12px 16px; z-index: 6; }
.tp.off { display: none; }
@media (orientation: portrait) { html.touch body::after { content: 'Turn your phone sideways'; position: fixed; inset: 0; z-index: 99; display: grid; place-items: center;
  background: #050505; color: #cfd6d4; font: italic 400 24px 'Cormorant Garamond', serif; letter-spacing: 0.08em; } }
`;

export type Pad = {
  /** 'walk': the stick is W A S D, pushed to the rim it hurries (Shift). 'steer': A D only. */
  stick: 'walk' | 'steer';
  buttons: { label: string; code: string; big?: boolean }[];
  /** drag on the right half, in screen px */
  look?: (dx: number, dy: number) => void;
  /** the card's key list, for thumbs */
  help: string;
  /** text to put in place of keyboard hints, by element id */
  text?: Record<string, string>;
  /** prompts ("E — …") that are tapped to do it; the big button glows while one is up */
  taps?: string[];
  /** when the pad is shown (playing, not a card or a cutscene) */
  active: () => boolean;
};

/** on a phone: the pad, the touch help, the TAP prompts. Does nothing with a mouse and keyboard. */
export function touchpad(p: Pad) {
  if (!TOUCH) return;
  document.documentElement.classList.add('touch');
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const keys = document.querySelector('#title .keys');
  if (keys) keys.innerHTML = p.help;
  for (const [id, t] of Object.entries(p.text ?? {})) {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  }

  const pad = document.createElement('div');
  pad.className = 'tp off';
  pad.innerHTML = `<div class="tp-hint">${p.stick === 'steer' ? 'STEER' : 'MOVE'}</div><div class="tp-btns"></div>`;
  const hint = pad.querySelector<HTMLElement>('.tp-hint')!;
  const row = pad.querySelector<HTMLElement>('.tp-btns')!;
  document.body.appendChild(pad);

  /** a button holds its key while the thumb is on it */
  const hold = (el: HTMLElement, code: string) => {
    el.addEventListener('touchstart', (e) => (e.preventDefault(), e.stopPropagation(), el.classList.add('down'), send('keydown', code)));
    for (const t of ['touchend', 'touchcancel']) el.addEventListener(t, (e) => (e.stopPropagation(), el.classList.remove('down'), send('keyup', code)));
  };
  let use: HTMLElement | null = null;
  for (const b of p.buttons) {
    const el = document.createElement('button');
    el.className = `tp-btn${b.big ? ' big' : ''}`;
    el.textContent = b.label;
    hold(el, b.code);
    row.appendChild(el);
    if (b.code === 'KeyE') use = el;
  }
  for (const id of p.taps ?? []) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.add('tp-tap');
    hold(el, 'KeyE');
    // the Use button glows while there is something to use
    new MutationObserver(() => use?.classList.toggle('ready', el.classList.contains('on'))).observe(el, { attributes: true, attributeFilter: ['class'] });
  }

  // the thumbstick: wherever the left thumb lands; it holds the keys it points at
  const R = 56;
  const t = { move: -1, look: -1, ox: 0, oy: 0, lx: 0, ly: 0 };
  let stickEl: HTMLElement | null = null;
  const down = new Set<string>();
  const want = (codes: string[]) => {
    for (const c of down) if (!codes.includes(c)) (down.delete(c), send('keyup', c));
    for (const c of codes) if (!down.has(c)) (down.add(c), send('keydown', c));
  };
  pad.addEventListener('touchstart', (e) => {
    e.preventDefault();
    for (const q of Array.from(e.changedTouches)) {
      if (q.clientX < innerWidth * 0.45 && t.move < 0) {
        t.move = q.identifier;
        t.ox = q.clientX;
        t.oy = q.clientY;
        stickEl = document.createElement('div');
        stickEl.className = 'tp-stick';
        stickEl.innerHTML = '<div class="tp-knob"></div>';
        stickEl.style.left = `${t.ox}px`;
        stickEl.style.top = `${t.oy}px`;
        pad.appendChild(stickEl);
        hint.style.opacity = '0';
      } else if (t.look < 0) {
        t.look = q.identifier;
        t.lx = q.clientX;
        t.ly = q.clientY;
      }
    }
  }, { passive: false });
  pad.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const q of Array.from(e.changedTouches)) {
      if (q.identifier === t.move) {
        let dx = q.clientX - t.ox;
        let dy = q.clientY - t.oy;
        const d = Math.hypot(dx, dy);
        if (d > R) (dx *= R / d), (dy *= R / d);
        (stickEl!.firstChild as HTMLElement).style.transform = `translate(${dx}px, ${dy}px)`;
        const x = dx / R;
        const y = dy / R;
        const run = p.stick === 'walk' && d > R * 0.92;
        stickEl!.classList.toggle('run', run);
        const k: string[] = [];
        if (x < -0.35) k.push('KeyA');
        if (x > 0.35) k.push('KeyD');
        if (p.stick === 'walk') {
          if (y < -0.35) k.push('KeyW');
          if (y > 0.35) k.push('KeyS');
          if (run) k.push('ShiftLeft');
        }
        want(k);
      } else if (q.identifier === t.look) {
        p.look?.(q.clientX - t.lx, q.clientY - t.ly);
        t.lx = q.clientX;
        t.ly = q.clientY;
      }
    }
  }, { passive: false });
  const end = (e: TouchEvent) => {
    for (const q of Array.from(e.changedTouches)) {
      if (q.identifier === t.move) {
        t.move = -1;
        want([]);
        stickEl?.remove();
        stickEl = null;
        hint.style.opacity = '';
      } else if (q.identifier === t.look) t.look = -1;
    }
  };
  pad.addEventListener('touchend', end);
  pad.addEventListener('touchcancel', end);
  // shown only while playing; let go of everything when it hides, or she would keep walking
  setInterval(() => {
    const on = p.active();
    if (on === !pad.classList.contains('off')) return;
    pad.classList.toggle('off', !on);
    if (!on) (want([]), (t.move = t.look = -1), stickEl?.remove(), (stickEl = null), (hint.style.opacity = ''));
  }, 200);

  // in a browser tab (not the installed app): fullscreen and sideways, which browsers allow only from a tap
  addEventListener('touchend', () => {
    if (matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || document.fullscreenElement) return;
    void document.documentElement.requestFullscreen?.().then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
  }, { once: true });
}
