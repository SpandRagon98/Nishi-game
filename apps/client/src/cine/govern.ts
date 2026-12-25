/**
 * For a machine that cannot keep up: it is given less to draw, one step at a time, what costs most and shows
 * least first. If two steps running change nothing (a screen held at 30, say) they are given back and it stops.
 * Call it once a frame while playing.
 */
export type Step = [what: string, less: () => void, back: () => void];
export function governor(name: string, on: boolean, steps: Step[]) {
  let t0 = 0;
  let first = 0;
  let n = 0;
  let at = 0;
  const was: number[] = [];
  return (t = performance.now()) => {
    if (!on || at >= steps.length) return;
    first ||= t;
    if (t - first < 9000) return; // (the first seconds are still settling: shaders, textures, people being fetched)
    n++;
    if (!t0 || t - t0 > 6000) return void ((t0 = t), (n = 0)); // (it was hidden, or has just begun)
    if (t - t0 < 2500) return;
    const fps = (n * 1000) / (t - t0);
    t0 = t;
    n = 0;
    if (fps > 50 || fps < 4) return;
    if (at >= 2 && fps < was[was.length - 2] * 1.03 && fps > 27) {
      steps[--at][2]();
      steps[--at][2]();
      at = steps.length;
      return;
    }
    was.push(fps);
    const [what, less] = steps[at++];
    less();
    console.info(`[${name}]`, Math.round(fps), 'fps:', what);
  };
}
