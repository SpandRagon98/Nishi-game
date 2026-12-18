/**
 * Cutscene videos on phones. A phone (an iPhone above all) refuses to start a video with sound unless a
 * tap starts it, and a refused video never ends, so the story would sit on its last frame forever. So:
 * the videos are started once, silently, inside the player's first tap (which unlocks them for later),
 * and a video that is still refused waits for a "tap to continue" that plays it with its sound.
 */
const CSS = `.tap-play { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 30; padding: 16px 26px;
  border: 1px solid rgba(207,227,228,0.55); background: rgba(0,0,0,0.6); color: #eef1ee; font: 500 13px 'IBM Plex Mono', monospace;
  letter-spacing: 0.22em; animation: tpPulse 1.6s ease-in-out infinite; }
@keyframes tpPulse { 50% { opacity: 0.6; } }`;

/** start these videos (muted, then stopped) inside the first real tap or key, so later plays are allowed */
export function primeVideos(...vs: HTMLVideoElement[]) {
  const go = (e: Event) => {
    if (!e.isTrusted) return;
    for (const t of ['touchend', 'click', 'keydown']) removeEventListener(t, go, true);
    for (const v of vs) {
      if (!v.paused) continue;
      const { muted, currentTime } = v;
      v.muted = true;
      v.play()
        .then(() => {
          // (unless the story itself started it meanwhile)
          if (v.dataset.playing) return;
          v.pause();
          v.currentTime = currentTime;
        })
        .catch(() => {})
        .finally(() => (v.muted = muted));
    }
  };
  for (const t of ['touchend', 'click', 'keydown']) addEventListener(t, go, true);
}

/** play a cutscene video; if the browser refuses, a tap plays it (with sound) */
export function playVideo(v: HTMLVideoElement) {
  v.dataset.playing = '1';
  v.play().catch(() => {
    if (!document.querySelector('style[data-tap-play]')) {
      const s = document.createElement('style');
      s.dataset.tapPlay = '';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    const b = document.createElement('button');
    b.className = 'tap-play';
    b.type = 'button';
    b.textContent = '▶  TAP TO CONTINUE';
    b.onclick = () => {
      b.remove();
      // still refused (it should not be, inside a tap): silent rather than stuck
      v.play().catch(() => ((v.muted = true), void v.play().catch(() => v.dispatchEvent(new Event('error')))));
    };
    document.body.appendChild(b);
  });
}
