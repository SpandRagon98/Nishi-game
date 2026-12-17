/**
 * The chapter card every story page opens on: the chapter's name, its story line by line, a loading mark,
 * the keys. No PLAY: when the page has loaded (and the story has had time to be read) the card fades and
 * the chapter starts by itself. Browsers keep sound and mouse capture for a gesture, so the first key or
 * click after that unlocks both (sound.start already listens for it; the mouse is captured here).
 *
 * Markup (inside #title):
 *   <h1 class="tc-name">…</h1>
 *   <div class="tc-story"><p>…</p><p>…</p></div>
 *   <div class="tc-load"><i></i><span>LOADING</span></div>
 *   <div class="keys">…</div>
 *   <span class="note">…</span>
 */
const CSS = `
#title { background: radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0.62), rgba(0,0,0,0.9) 72%); transition: opacity 1.1s ease; }
#title.tc-out { opacity: 0; }
#title .card { gap: 0; max-width: 760px; }
.tc-name { margin: 0 0 26px; font: 400 clamp(38px, 6.2vw, 76px)/1 'Cormorant Garamond', serif; letter-spacing: 0.12em; color: #ece9e2;
  text-shadow: 0 0 28px rgba(0,0,0,0.9), 0 0 60px rgba(120,20,20,0.25); animation: tcIn 2.2s ease both; }
.tc-name::after { content: ''; display: block; width: 64px; height: 1px; margin: 22px auto 0; background: linear-gradient(90deg, transparent, #7a2a24, transparent); }
.tc-story { display: grid; gap: 12px; margin-bottom: 34px; }
.tc-story p { margin: 0; font: italic 500 clamp(20px, 2.2vw, 29px)/1.4 'Cormorant Garamond', serif; color: #eef1ee; letter-spacing: 0.02em;
  text-shadow: 0 1px 3px #000, 0 0 18px #000; opacity: 0; animation: tcIn 1.1s ease forwards; }
.tc-story p:last-child { color: #f2cfc3; }
.tc-load { display: flex; align-items: center; gap: 16px; margin-bottom: 26px; font: 500 12px/1 'IBM Plex Mono', monospace; letter-spacing: 0.34em; color: #c4d3d4; }
.tc-load span { animation: tcPulse 1.4s ease-in-out infinite; }
.tc-load.done span, .tc-load.bad span { animation: none; }
.tc-load i { width: 220px; height: 2px; background: rgba(207,227,228,0.18); position: relative; overflow: hidden; }
.tc-load i::after { content: ''; position: absolute; inset: 0; width: 40%; background: linear-gradient(90deg, transparent, #fff, transparent); animation: tcRun 1.3s ease-in-out infinite; }
.tc-load.done i::after { width: 100%; animation: none; background: #cfe3e4; opacity: 0.6; }
.tc-load.bad { color: #d07a6a; }
#title .keys { opacity: 0; animation: tcIn 1.2s ease forwards; animation-delay: 0.8s; margin-bottom: 14px; }
/* opacity and transform only: the compositor keeps them moving while the page is busy loading the scene */
@keyframes tcIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes tcPulse { 50% { opacity: 0.35; } }
@keyframes tcRun { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) { .tc-name, .tc-story p, #title .keys { animation: none; opacity: 1; } .tc-load i::after, .tc-load span { animation: none; } }
`;

/** show the card until `ready` resolves (and at least long enough to read it), then fade and `start()` */
export function chapterCard(ready: Promise<unknown>, start: () => void, o: { canvas?: HTMLElement; readMs?: number } = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const title = document.getElementById('title')!;
  const lines = [...title.querySelectorAll<HTMLElement>('.tc-story p')];
  // the story appears a line at a time; the card stays until it has all been read
  lines.forEach((p, i) => (p.style.animationDelay = `${0.3 + i * 1.2}s`));
  const readMs = o.readMs ?? 2800 + lines.length * 1200;
  const load = title.querySelector<HTMLElement>('.tc-load');
  const label = load?.querySelector('span');
  const t0 = performance.now();
  ready
    .then(() => {
      load?.classList.add('done');
      if (label) label.textContent = 'READY';
      setTimeout(() => {
        title.classList.add('tc-out');
        setTimeout(() => {
          start();
          title.classList.remove('on', 'tc-out');
        }, 1100);
      }, Math.max(600, readMs - (performance.now() - t0)));
    })
    .catch((e) => {
      console.error('[chapter] loading failed', e);
      load?.classList.add('bad');
      if (label) label.textContent = 'COULD NOT LOAD — SEE THE CONSOLE';
    });
  // the first key or click once it has started captures the mouse (a browser needs a gesture for that)
  const canvas = o.canvas;
  if (canvas) {
    const grab = (e: Event) => {
      if (title.classList.contains('on') || (e instanceof KeyboardEvent && e.code === 'Escape')) return;
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
      removeEventListener('keydown', grab, true);
    };
    addEventListener('keydown', grab, true);
  }
}
