import { FORCE_MUTE } from '../audio/engine';
import { cue, HANDED, park } from './handoff';

/**
 * The chapter card every story page opens on: the chapter's name and one line, on black, and a hair of a
 * loading mark if it takes a while. No PLAY: the scene starts under the card as it fades. Coming from the
 * scene before (handoff.ts) the page is already loaded: the name is all there is time to read. Browsers keep
 * sound and mouse capture for a gesture, so the first key or click after that unlocks both (sound.start already listens for it; the mouse is captured here).
 *
 * Markup (inside #title):
 *   <h1 class="tc-name">…</h1>
 *   <div class="tc-story"><p>…</p></div>
 *   <div class="tc-load"><i></i><span></span></div>
 */
// the look is titlecard.css, which each page links (styled from the first frame)

/** show the card until `ready` resolves (and at least long enough to read it), then fade and `start()` */
export function chapterCard(ready: Promise<unknown>, start: () => void, o: { canvas?: HTMLElement; readMs?: number; tap?: () => void } = {}) {
  const title = document.getElementById('title')!;
  const readMs = o.readMs ?? 2600;
  // (test mode says so: a silent run is never a mystery)
  if (FORCE_MUTE) title.querySelector('.tc-story')?.insertAdjacentHTML('beforeend', '<p>(sound off: ?mute)</p>');
  const load = title.querySelector<HTMLElement>('.tc-load');
  const label = load?.querySelector('span');
  let t0 = performance.now();
  // (behind a cutscene: the name waits to be seen)
  title.classList.toggle('tc-wait', HANDED);
  void cue.then(() => ((t0 = performance.now()), title.classList.remove('tc-wait')));
  /** a few frames drawn before anyone sees them: textures up, shaders built */
  const warm = async () => {
    for (let i = 0; HANDED && i < 5; i++) await new Promise((r) => requestAnimationFrame(r));
    park();
  };
  ready
    .then(warm)
    .then(() => cue)
    .then(() => {
      load?.classList.add('done');
      const go = () => {
        start();
        title.classList.add('tc-out');
        setTimeout(() => title.classList.remove('on', 'tc-out'), 1000);
      };
      setTimeout(() => {
        if (!o.tap) return go();
        // `tap`: the page needs one real tap first (an iPhone starts sound and unlocks videos only in a tap,
        // and a drag on the thumbstick is not one); `tap` runs inside it
        if (label) label.textContent = 'TAP TO BEGIN';
        load?.classList.add('tap');
        const onTap = (e: Event) => {
          if (!e.isTrusted) return;
          removeEventListener('touchend', onTap, true);
          removeEventListener('click', onTap, true);
          o.tap!();
          go();
        };
        addEventListener('touchend', onTap, true);
        addEventListener('click', onTap, true);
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
      if ((title.classList.contains('on') && !title.classList.contains('tc-out')) || (e instanceof KeyboardEvent && e.code === 'Escape')) return;
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
      removeEventListener('keydown', grab, true);
    };
    addEventListener('keydown', grab, true);
  }
}
