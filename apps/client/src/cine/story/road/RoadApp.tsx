import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useReducer, useState } from 'react';
import * as THREE from 'three';
import { Director } from '../engine';
import { preloadPeople } from '../person';
import { loadRoadAssets } from './assets';
import { ROAD } from '../scenes/road36';
import { sound } from '../sound';
import { StoryStage, type Ui } from '../Stage';
import { Layers } from '../StoryApp';

/**
 * NISHI — THE ROAD (preview/the-road/, dev server only). One cinematic, nothing else: no menu of
 * scenes, no next scene, no game. Reads no save and writes none.
 */
export function RoadApp({ textures }: { textures: Promise<unknown> }) {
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
  useEffect(() => void Promise.all([textures, loadRoadAssets(), preloadPeople()]).then(() => (performance.mark('road-loaded'), setLoaded(true))), [textures]);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const ui = useMemo<Ui>(() => ({ prompt: null, target: null, locked: false }), []);

  const d = useMemo(
    () =>
      loaded
        ? new Director(ROAD, (id) => sound.voice(id), (id) => sound.dur(id), {
            onPause: () => sound.pause(),
            onResume: () => sound.resume(),
            onSeek: () => sound.hush(),
            onEnd: () => setEnded(true),
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, run],
  );

  // (the scene is built and its shaders compiled behind the title card as soon as the files are in:
  // Play only starts the clock)
  useEffect(() => {
    sound.clear();
    if (!d || !started) return;
    setEnded(false);
    d.tl.seek(0); // (from the top, wherever the warm-up left it)
    d.tl.play();
    const off = d.tl.subscribe(rerender);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__storyDirector = d;
    return () => {
      off();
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
    setStarted(false);
    setEnded(false);
    setRun((r) => r + 1);
  };
  const pause = () => d && !d.tl.ended && d.tl.toggle();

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
            {/* (down only, in steps of 0.2: each change resizes every post buffer, a hitch; fine steps up and
                down meant one every few seconds) */}
            <PerformanceMonitor factor={1} onChange={({ factor }) => setDpr((v) => Math.min(v, Math.round((0.6 + 0.4 * factor) * 5) / 5))} />
            <Suspense fallback={null}>
              <StoryStage key={run} d={d} ui={ui} lite={lite} />
              <Warm d={d} />
            </Suspense>
          </Canvas>
        )}
        {d && started && <Layers d={d} ui={ui} subs={subs} />}
        {d && started && !d.tl.playing && !d.tl.ended && <div className="story-paused">PAUSED</div>}
        {!started && (
          <div className="story-menu">
            <div className="kicker">Local development preview · not linked to the game</div>
            <h1>NISHI — THE ROAD</h1>
            <p className="muted">SCENE 1 PREVIEW · 3:20 AM · 36 seconds · headphones recommended</p>
            <button className="cine-play" onClick={play}>▶ Play cinematic</button>
            <p className="muted small">Space pause · R restart · C subtitles · Esc exit</p>
          </div>
        )}
        {started && !loaded && <div className="cine-loading kicker">Preparing Lindsay Street…</div>}
        {ended && (
          <div className="cine-card">
            <div className="kicker">NISHI — The Road</div>
            <h1>SCENE 1 PREVIEW COMPLETE</h1>
            <div className="story-row">
              <button className="cine-play" onClick={restart}>↺ Replay scene</button>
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
          <button onClick={exit}>Exit preview</button>
        </div>
      )}
    </div>
  );
}

/** every material in the scene compiled up front (in parallel where the driver can), then one frame drawn for the post passes */
function Warm({ d }: { d: Director }) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    let live = true;
    performance.mark('road-mounted');
    // (for an off-screen half-float target, as the post chain draws the scene: the canvas would get
    // tone-mapped sRGB variants of every shader that the scene never uses)
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const was = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const compiled = gl.compileAsync(scene, camera);
    gl.setRenderTarget(was);
    void compiled.then(async () => {
      target.dispose();
      if (!live) return;
      performance.mark('road-compiled');
      // then each of the scene's warm-up shots drawn (two frames: posed, then seen), and back to the top
      const frame = () => new Promise((r) => requestAnimationFrame(() => (invalidate(), r(0))));
      for (const t of [...(d.scene.warm ?? []), 0]) {
        if (!live || d.tl.playing) return;
        d.tl.seek(t);
        invalidate();
        await frame();
        await frame();
      }
      performance.mark('road-warm');
    });
    return () => void (live = false);
  }, [gl, scene, camera, invalidate, d]);
  return null;
}
