/**
 * Phones: "Full screen" draws under the notch and the rounded corners (viewport-fit=cover); "Fit to screen"
 * keeps clear of them. Chosen in Settings, kept on this device (not in the save), applied on every page.
 */
export type ScreenMode = 'fit' | 'full';
const KEY = 'nishi-screen';

export const screenMode = (): ScreenMode => (localStorage.getItem(KEY) === 'full' ? 'full' : 'fit');

export function applyScreen(mode: ScreenMode = screenMode()) {
  localStorage.setItem(KEY, mode);
  const vp = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!vp) return;
  const base = vp.content.replace(/,\s*viewport-fit=cover/, '');
  vp.content = mode === 'full' ? `${base}, viewport-fit=cover` : base;
}
