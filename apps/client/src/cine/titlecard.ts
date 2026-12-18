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
// the look is titlecard.css, which each page links (styled from the first frame)

/** show the card until `ready` resolves (and at least long enough to read it), then fade and `start()` */
export function chapterCard(ready: Promise<unknown>, start: () => void, o: { canvas?: HTMLElement; readMs?: number; tap?: () => void } = {}) {
  const title = document.getElementById('title')!;
  const lines = [...title.querySelectorAll<HTMLElement>('.tc-story p')];
  // the story appears a line at a time (titlecard.css); the card stays until it has all been read
  const readMs = o.readMs ?? 2800 + lines.length * 1200;
  const load = title.querySelector<HTMLElement>('.tc-load');
  const label = load?.querySelector('span');
  const t0 = performance.now();
  ready
    .then(() => {
      load?.classList.add('done');
      if (label) label.textContent = 'READY';
      const go = () => {
        title.classList.add('tc-out');
        setTimeout(() => {
          start();
          title.classList.remove('on', 'tc-out');
        }, 1100);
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
      if (title.classList.contains('on') || (e instanceof KeyboardEvent && e.code === 'Escape')) return;
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
      removeEventListener('keydown', grab, true);
    };
    addEventListener('keydown', grab, true);
  }
}
