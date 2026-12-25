import * as THREE from 'three';
import { IOS } from './touchpad';

/**
 * From one scene to the next with no page change on screen: while a scene's cutscene video plays, the next
 * scene's page loads in a hidden frame behind it, warms up (its first frames drawn, its shaders built) and
 * waits; when the video ends it fades in over the last frame. The page first opened hosts them all.
 *
 *   load(next, free)  the video has started: give the old scene's graphics back, load the next one
 *   go(next)          the video has ended: show it
 *
 * An iPhone keeps to plain page changes (it ends a page that holds two scenes at once): it fetches the next
 * page's code early, and titlecard.css cross-fades the two.
 */
type Host = { cued: boolean; load: (url: string) => void; show: (url: string) => void };
type W = Window & { __host?: Host; __cue?: () => void };

const FRAME = 'nishi-next';
/** this page is the next scene, waiting behind a cutscene */
export const HANDED = window.parent !== window && window.name === FRAME;

/** resolves when this scene is shown (at once, for a page opened by itself) */
export const cue = new Promise<void>((shown) => {
  if (!HANDED) return shown();
  const start = () => {
    window.name = ''; // (reloaded, it is a page like any other)
    unpark();
    shown();
  };
  (window as W).__cue = start;
  if ((window.parent as W).__host?.cued) start();
});

// a scene that is loaded and not yet shown draws nothing: the video has the graphics card to itself
let parked: FrameRequestCallback[] | null = null;
if (HANDED) {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => (parked ? (parked.push(f), 0) : raf(f));
}
export function park() {
  if (HANDED && window.name === FRAME) parked ??= [];
}
function unpark() {
  const q = parked;
  parked = null;
  q?.forEach((f) => requestAnimationFrame(f));
}

let now: HTMLIFrameElement | null = null;
let next: HTMLIFrameElement | null = null;
const own: Host = {
  cued: false,
  load(url) {
    next?.remove();
    own.cued = false;
    next = document.createElement('iframe');
    next.name = FRAME;
    next.allow = 'autoplay; fullscreen; gamepad';
    next.src = url;
    next.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;background:#000;opacity:0;pointer-events:none;z-index:1000;transition:opacity .7s ease';
    document.body.appendChild(next);
  },
  show(url) {
    const f = next;
    if (!f) return void (location.href = url);
    try {
      void f.contentWindow!.document.body; // (throws if the page never came: go there the plain way)
      own.cued = true;
      f.style.opacity = '1';
      f.style.pointerEvents = 'auto';
      f.contentWindow!.focus();
      (f.contentWindow as W).__cue?.();
    } catch {
      return void (location.href = url);
    }
    next = null;
    setTimeout(() => {
      // the scene before is gone for good: its frame, or this page's own things
      if (now) now.remove();
      else for (const el of [...document.body.children]) if (el !== f && el.tagName !== 'SCRIPT') el.remove();
      now = f;
      f.contentWindow?.focus();
      history.replaceState(null, '', url); // (a reload opens the scene she is in)
      if (f.contentDocument?.title) document.title = f.contentDocument.title;
    }, 900);
  },
};
if (!HANDED) (window as W).__host = own;
const host = () => (window.parent !== window ? (window.parent as W).__host : undefined) ?? own;

const abs = (page: string) => new URL(`../${page}/${location.search}`, location.href).href;
export function load(page: string, free: () => void) {
  free();
  const url = abs(page);
  if (!IOS) return host().load(url);
  // its code and styles into the cache
  void fetch(url)
    .then((r) => r.text())
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      for (const el of doc.querySelectorAll('script[src], link[rel="modulepreload"], link[rel="stylesheet"]')) {
        const u = new URL(el.getAttribute('src') ?? el.getAttribute('href')!, url);
        if (u.origin === location.origin) void fetch(u).catch(() => {});
      }
    })
    .catch(() => {});
}
export const go = (page: string) => (IOS ? void (location.href = abs(page)) : host().show(abs(page)));
/** leave the story (the menu): the whole window, not the frame the scene is in */
export const leave = (path: string) => void (window.parent.location.href = new URL(path, location.href).href);

/**
 * everything the scene will draw, made ready without stopping the picture: the shaders built side by side by
 * the driver, then the textures sent up one at a time (all of it at once, at the first frame, held up the
 * cutscene playing in front)
 */
export async function warmUp(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, scene: THREE.Scene, camera: THREE.Camera) {
  // (a scene is drawn into the composer's target, and a shader is made for where it draws)
  renderer.setRenderTarget(target);
  const built = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await Promise.race([built, new Promise((r) => setTimeout(r, 15000))]);
  const maps = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const x of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(x)) if (v instanceof THREE.Texture && v.image && !v.isRenderTargetTexture) maps.add(v);
  });
  for (const t of maps) {
    renderer.initTexture(t);
    await new Promise((r) => setTimeout(r, HANDED ? 12 : 0));
  }
}
