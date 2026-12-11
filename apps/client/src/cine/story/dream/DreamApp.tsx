import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useReducer, useState } from 'react';
import * as THREE from 'three';
import { Director } from '../engine';
import { preloadPeople } from '../person';
import { DREAM } from '../scenes/dream50';
import { sound } from '../sound';
import { StoryStage, type Ui } from '../Stage';
import { Layers, Objective } from '../StoryApp';
import { loadDreamAssets } from './assets';
import { sfx } from './sfx';

/**
 * NISHI — THE RECURRING DREAM (preview/opening-dream/, dev server only). The opening cinematic and
 * nothing else: no menu of scenes, no Chapter 1 after it, no game. Reads no save and writes none.
 * The Road's preview (road/RoadApp.tsx) with this scene's titles, cast and end card.
 */
export function DreamApp() {
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const lite = params.has('lite') || matchMedia('(pointer: coarse)').matches;
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [run, setRun] = useState(0);
  const [subs, setSubs] = useState(true);
  const [idle, setIdle] = useState(false);
  // (starts where a laptop GPU holds the post chain; the monitor steps it down if it can't)
  const [dpr, setDpr] = useState(0.8);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => void Promise.all([loadDreamAssets(), preloadPeople()]).then(() => (performance.mark('dream-loaded'), setLoaded(true))), []);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const ui = useMemo<Ui>(() => ({ prompt: null, target: null, locked: false }), []);

  const d = useMemo(
    () =>
      loaded
        ? new Director(DREAM, (id) => sound.voice(id), (id) => sound.dur(id), {
            onPause: () => sound.pause(),
            onResume: () => sound.resume(),
            onSeek: () => (sound.hush(), sfx.hush()),
            onEnd: () => setEnded(true),
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, run],
  );

  useEffect(() => {
    sound.clear();
    sfx.clear();
    if (!d || !started) return;
    setEnded(false);
    d.tl.seek(0); // (from the top, wherever the warm-up left it)
    d.tl.play();
    const off = d.tl.subscribe(rerender);
    // (a gate's objective, and its steps as they are done)
    const off2 = d.subscribe(rerender);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__storyDirector = d;
    return () => {
      off();
      off2();
      d.tl.pause();
    };
  }, [d, started]);

  const play = () => {
    sound.start(); // inside the click: browsers start sound only from a gesture
    setStarted(true);
    setRun((r) => r + 1);
  };
  const restart = () => setRun((r) => r + 1);
  const exit = () => {
    sound.clear();
    sfx.clear();
    setStarted(false);
    setEnded(false);
    setRun((r) => r + 1);
    if (document.fullscreenElement) void document.exitFullscreen();
  };
  const pause = () => d && !d.tl.ended && d.tl.toggle();
  const fullscreen = () => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.().catch(() => {}));

  useEffect(() => {
    if (params.has('play')) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2600);
    };
    const key = (e: KeyboardEvent) => {
      wake();
      if (!d || !started) return;
      if (e.code === 'Space' || e.code === 'KeyP') (e.preventDefault(), pause());
      else if (e.code === 'KeyR') restart();
      else if (e.code === 'KeyC') setSubs((v) => !v);
      else if (e.code === 'KeyF') fullscreen();
      else if (e.code === 'Escape') exit();
    };
    addEventListener('pointermove', wake);
    addEventListener('keydown', key);
    wake();
    return () => {
      clearTimeout(timer);
      removeEventListener('pointermove', wake);
      removeEventListener('keydown', key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, started]);

  return (
    <div className={`cine${idle && d?.tl.playing ? ' cine-idle' : ''}`}>
      <div className="cine-frame story-frame">
        {d && (
          <Canvas
            className="cine-canvas"
            frameloop={started ? 'always' : 'demand'}
            dpr={dpr}
            shadows={lite ? false : 'percentage'}
            gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, stencil: false }}
            camera={{ fov: 50, near: 0.02, far: 260, position: [0, 1.5, 0] }}
          >
            {/* (down only, in steps of 0.2: each change resizes every post buffer, a hitch) */}
            <PerformanceMonitor factor={1} onChange={({ factor }) => setDpr((v) => Math.min(v, Math.round((0.6 + 0.4 * factor) * 5) / 5))} />
            <Suspense fallback={null}>
              <StoryStage key={run} d={d} ui={ui} lite={lite} />
              <Warm d={d} />
            </Suspense>
          </Canvas>
        )}
        {d && started && <Layers d={d} ui={ui} subs={subs} />}
        {d && started && <Objective d={d} />}
        {d && started && !d.tl.playing && !d.tl.ended && <div className="story-paused">PAUSED</div>}
        {!started && (
          <div className="story-menu">
            <div className="kicker">Local development preview · not linked to the game</div>
            <h1>NISHI — THE RECURRING DREAM</h1>
            <p className="muted">OPENING CINEMATIC PREVIEW · about a minute · headphones recommended</p>
            <button className="cine-play" onClick={play}>▶ Play cinematic</button>
            <p className="muted small">Space pause · R restart · C subtitles · F fullscreen · Esc exit</p>
          </div>
        )}
        {started && !loaded && <div className="cine-loading kicker">Preparing the dream…</div>}
        {ended && (
          <div className="cine-card">
            <h1>NISHI: THE THIRD CALL</h1>
            <div className="kicker">Chapter 1 — Escape from the Station</div>
            <p className="muted">OPENING CINEMATIC PREVIEW COMPLETE</p>
            <div className="story-row">
              <button className="cine-play" onClick={restart}>↺ Replay</button>
              <button className="cine-play" onClick={exit}>Exit preview</button>
            </div>
          </div>
        )}
      </div>
      {d && started && !ended && (
        <div className="cine-controls">
          <button onClick={pause}>{d.tl.playing ? '❚❚ Pause' : '▶ Resume'}</button>
          <button onClick={restart}>↺ Restart</button>
          <button onClick={() => setSubs((v) => !v)} aria-pressed={subs}>CC Subtitles</button>
          <button onClick={fullscreen}>⛶ Fullscreen</button>
          <button onClick={exit}>Exit preview</button>
        </div>
      )}
    </div>
  );
}

/** every material in the scene compiled up front, then each warm-up shot drawn once (as the Road's preview does) */
function Warm({ d }: { d: Director }) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    let live = true;
    performance.mark('dream-mounted');
    // (for an off-screen half-float target, as the post chain draws the scene)
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const was = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const compiled = gl.compileAsync(scene, camera);
    gl.setRenderTarget(was);
    void compiled.then(async () => {
      target.dispose();
      if (!live) return;
      performance.mark('dream-compiled');
      const frame = () => new Promise((r) => requestAnimationFrame(() => (invalidate(), r(0))));
      for (const t of [...(d.scene.warm ?? []), 0]) {
        if (!live || d.tl.playing) return;
        d.tl.seek(t);
        invalidate();
        await frame();
        await frame();
      }
      performance.mark('dream-warm');
    });
    return () => void (live = false);
  }, [gl, scene, camera, invalidate, d]);
  return null;
}
