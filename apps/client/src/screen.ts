/**
 * Phones: "Full screen" draws under the notch and the rounded corners (viewport-fit=cover); "Fit to screen"
 * keeps clear of them. Chosen in Settings, kept on this device (not in the save), applied on every page.
 */
export type ScreenMode = 'fit' | 'full';
// (a new key: the first one was written on every load with the old default, Fit)
const KEY = 'nishi-screen-mode';

/** Full screen unless the player chose Fit */
export const screenMode = (): ScreenMode => (localStorage.getItem(KEY) === 'fit' ? 'fit' : 'full');

export function applyScreen(mode?: ScreenMode) {
  if (mode) localStorage.setItem(KEY, mode);
  else mode = screenMode();
  const vp = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!vp) return;
  const base = vp.content.replace(/,\s*viewport-fit=cover/, '');
  vp.content = mode === 'full' ? `${base}, viewport-fit=cover` : base;
}
