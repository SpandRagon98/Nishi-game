import { PerformanceMonitor } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import * as THREE from 'three';
import { Daw } from './daw';
import { Director, type SceneDef } from './engine';
import { preloadPeople } from './person';
import { SCENES } from './scenes';
import { sound } from './sound';
import { StoryStage, type Ui } from './Stage';

/**
 * NISHI — STORY PREVIEW (story.html, dev server only). The six scenes after Chapter 1, each a real
 * scene: a set, the cast, the voices, cinematics with objectives between them. Nothing here is
 * linked from the game; it reads no save and writes none.
 */
void preloadPeople();

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** the subtitles, the black, the cards, the prompt: written straight to the DOM each frame */
export function Layers({ d, ui, subs }: { d: Director; ui: Ui; subs: boolean }) {
  const r = {
    black: useRef<HTMLDivElement>(null),
    card: useRef<HTMLDivElement>(null),
    cardText: useRef<HTMLDivElement>(null),
    cardSub: useRef<HTMLDivElement>(null),
    sub: useRef<HTMLDivElement>(null),
    who: useRef<HTMLDivElement>(null),
    said: useRef<HTMLDivElement>(null),
    en: useRef<HTMLDivElement>(null),
    prompt: useRef<HTMLDivElement>(null),
    toast: useRef<HTMLDivElement>(null),
    bar: useRef<HTMLDivElement>(null),
    clock: useRef<HTMLSpanElement>(null),
  };
  useEffect(() => {
    let raf = 0;
    // (a sentinel, so the first frame always writes: a hot reload can leave old text on screen)
    let last = '\u0000';
    let lastCard = '\u0000';
    let lastPrompt = '\u0000';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const w = d.world;
      if (r.black.current) r.black.current.style.opacity = String(Math.min(1, Math.max(0, w.black)));
      const c = w.card;
      if (r.card.current) {
        r.card.current.style.opacity = String(c.alpha);
        const key = `${c.style}|${c.text}|${c.sub ?? ''}`;
        if (key !== lastCard && c.alpha > 0) {
          lastCard = key;
          r.card.current.className = `sp-card sp-card-${c.style ?? 'place'}`;
          r.cardText.current!.textContent = c.text;
          r.cardSub.current!.textContent = c.sub ?? '';
        }
      }
      const s = d.subAt(w.t);
      const key = s ? `${s.who}|${s.en}` : '';
      if (key !== last) {
        last = key;
        if (r.sub.current) r.sub.current.style.opacity = s ? '1' : '0';
        if (s) {
          r.who.current!.textContent = s.via === 'tape' ? `${s.who} · ON THE TAPE` : s.via === 'phone' ? `${s.who} · ON THE PHONE` : s.via === 'whisper' ? `${s.who} · A WHISPER` : s.via === 'vo' ? `${s.who} · VOICE-OVER` : s.who;
          r.said.current!.textContent = s.said ?? '';
          r.en.current!.textContent = s.en;
        }
      }
      const p = ui.prompt ?? '';
      if (p !== lastPrompt && r.prompt.current) {
        lastPrompt = p;
        r.prompt.current.textContent = p ? `E  ·  ${p}` : '';
        r.prompt.current.style.opacity = p ? '1' : '0';
      }
      const ts = w.toast;
      if (r.toast.current) {
        const age = ts ? d.clock - ts.at : 99;
        r.toast.current.style.opacity = String(age < 0 ? 0 : Math.min(1, age * 4, (4.2 - age) * 2));
        if (ts && r.toast.current.textContent !== ts.text) r.toast.current.textContent = ts.text;
      }
      if (r.bar.current) r.bar.current.style.transform = `scaleX(${d.tl.time / d.tl.duration})`;
      if (r.clock.current) r.clock.current.textContent = `${fmt(d.tl.time)} / ${fmt(d.tl.duration)}`;
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [d, ui]);
  return (
    <>
      <div ref={r.black} className="cine-fade" />
      <div ref={r.card} className="sp-card">
        <div ref={r.cardText} className="sp-card-text" />
        <div ref={r.cardSub} className="sp-card-sub" />
      </div>
      <div ref={r.sub} className="cine-sub" style={{ display: subs ? undefined : 'none' }}>
        <div ref={r.who} className="cine-sub-who" />
        <div ref={r.said} className="cine-sub-said" />
        <div ref={r.en} className="cine-sub-en" />
      </div>
      <div ref={r.prompt} className="story-prompt" />
      <div ref={r.toast} className="story-toast" />
      <div className="cine-progress"><div ref={r.bar} /></div>
      <span ref={r.clock} className="cine-clock" />
    </>
  );
}

/** her phone's recent calls: Ma's call from the station is not there */
function PhoneView() {
  const calls = [
    { who: 'Kabir', when: '3:02 AM', kind: 'Incoming · 1 min' },
    { who: 'Kabir', when: '2:58 AM', kind: 'Outgoing · 0 min' },
    { who: 'Meera (Archive)', when: 'Yesterday', kind: 'Missed' },
    { who: 'Rina Di', when: 'Yesterday', kind: 'Outgoing · 4 min' },
    { who: 'Kabir', when: 'Sun', kind: 'Incoming · 12 min' },
  ];
  return (
    <div className="story-phone">
      <div className="story-phone-bar">
        <span>4:39</span>
        <span>▮▮▯ 23%</span>
      </div>
      <div className="story-phone-title">Recents</div>
      {calls.map((c, i) => (
        <div key={i} className="story-phone-row">
          <div>
            <div className={c.kind === 'Missed' ? 'story-missed' : ''}>{c.who}</div>
            <div className="story-phone-kind">{c.kind}</div>
          </div>
          <div className="story-phone-when">{c.when}</div>
        </div>
      ))}
      <div className="story-phone-note">No call from “Ma” at 3:11 AM. It was there in the station.</div>
    </div>
  );
}

/** the notes on the studio desk (her own, from before) */
function NotesView() {
  return (
    <div className="story-notes">
      <div className="story-notes-head">REEL TRANSFER — LOG</div>
      <p>12 Nov · Bhowanipore estate collection, 14 reels, 2 unplayable (binder).</p>
      <p>Bake at 54°C for 8 hrs before any playback. Do <u>not</u> rewind fast.</p>
      <p>Heads cleaned · azimuth checked · 7½ ips</p>
      <p className="story-notes-hand">Ask Meera: who catalogued the Shunya boxes? Archive says “no such project”.</p>
      <p className="story-notes-hand">Ma's old number still in the station phone?? — check</p>
    </div>
  );
}

function CallView({ call }: { call: NonNullable<Director['world']['call']> }) {
  return (
    <div className={`story-call story-call-${call.state}`}>
      <div className="story-call-avatar">M</div>
      <div className="story-call-who">{call.who}</div>
      <div className="story-call-state">{call.state === 'ringing' ? 'Incoming call…' : call.state === 'ended' ? 'Call ended' : fmt(call.secs)}</div>
      {call.state === 'ringing' && <div className="story-call-hint">E · Answer</div>}
    </div>
  );
}

export function Objective({ d }: { d: Director }) {
  if (!d.gate) return null;
  const steps = d.steps();
  return (
    <div className="story-objective">
      <div className="story-objective-head">{d.gate.objective}</div>
      {steps.map(({ step, done }) => (
        <div key={step.id} className={`story-step${done ? ' done' : ''}`}>
          <span>{done ? '■' : '□'}</span> {step.label}
        </div>
      ))}
    </div>
  );
}

function Menu({ onAll, onScene }: { onAll: () => void; onScene: (i: number) => void }) {
  return (
    <div className="story-menu">
      <div className="kicker">Development preview · not linked to the game · Chapter 1 and saves untouched</div>
      <h1>NISHI — STORY PREVIEW</h1>
      <p className="muted">After Chapter 1 · The Recording &amp; The House of Seven Locks</p>
      <button className="cine-play" onClick={onAll}>▶ Play all six</button>
      <div className="story-list">
        {SCENES.map((s, i) => (
          <button key={s.n} className="story-pick" onClick={() => onScene(i)}>
            <span className="story-pick-n">{String(s.n).padStart(2, '0')}</span>
            <span className="story-pick-title">{s.title}</span>
            <span className="story-pick-where">{s.where}</span>
          </button>
        ))}
      </div>
      <p className="muted small">Headphones recommended · WASD + mouse to walk · E act · F torch · Space pause · R restart · K skip a cinematic · C subtitles · M menu</p>
    </div>
  );
}

export function StoryApp({ textures }: { textures: Promise<unknown> }) {
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const lite = params.has('lite') || matchMedia('(pointer: coarse)').matches;
  const [menu, setMenu] = useState(true);
  const [idx, setIdx] = useState(0);
  const [all, setAll] = useState(false);
  const [run, setRun] = useState(0);
  const [ended, setEnded] = useState(false);
  const [subs, setSubs] = useState(true);
  const [idle, setIdle] = useState(false);
  // full resolution while the frame rate holds; a little less (never under 60%) when it does not
  const [dpr, setDpr] = useState(1);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => void textures.then(() => setLoaded(true)), [textures]);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const ui = useMemo<Ui>(() => ({ prompt: null, target: null, locked: false }), []);
  const allRef = useRef(all);
  allRef.current = all;

  const d = useMemo(() => {
    if (menu || !loaded) return null;
    const scene: SceneDef = SCENES[idx];
    const dir: Director = new Director(
      scene,
      (id) => sound.voice(id),
      (id) => sound.dur(id),
      {
        onPause: () => sound.pause(),
        onResume: () => sound.resume(),
        onSeek: () => sound.hush(),
        onEnd: () => {
          if (allRef.current && idx < SCENES.length - 1) {
            setIdx(idx + 1);
            setRun((r) => r + 1);
          } else setEnded(true);
        },
      },
    );
    return dir;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, idx, run, loaded]);

  // a new scene: nothing of the last one still sounding; its clock starts
  useEffect(() => {
    sound.clear();
    if (!d) return;
    setEnded(false);
    d.tl.play();
    const off = d.subscribe(rerender);
    const off2 = d.tl.subscribe(rerender);
    // the DOM overlays that React draws follow the world's state
    let raf = 0;
    let key = '';
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const w = d.world;
      const k = `${w.inspect?.kind}|${w.call?.state}|${Math.floor(w.call?.secs ?? 0)}|${w.daw}|${d.gate?.objective}|${w.done.size}|${w.mode}`;
      if (k !== key) {
        key = k;
        rerender();
      }
    };
    poll();
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__storyDirector = d;
    return () => {
      off();
      off2();
      cancelAnimationFrame(raf);
      d.tl.pause();
    };
  }, [d]);

  const begin = (i: number, playAll: boolean) => {
    sound.start(); // inside the click: browsers only let sound start from a gesture
    setAll(playAll);
    setIdx(i);
    setRun((r) => r + 1);
    setMenu(false);
  };
  const restart = () => setRun((r) => r + 1);
  const toMenu = () => {
    sound.clear();
    setMenu(true);
    setEnded(false);
  };
  const pause = () => {
    if (!d || d.tl.ended) return;
    d.tl.toggle();
  };
  const skip = () => {
    if (!d || d.gate || d.tl.ended) return;
    const g = d.nextGate();
    d.tl.seek(g ? g.at - 0.02 : d.tl.duration - 0.03);
    if (!d.tl.playing) d.tl.play();
  };

  useEffect(() => {
    if (params.has('scene')) begin(Math.max(0, Math.min(SCENES.length - 1, Number(params.get('scene')) - 1)), params.has('all'));
    else if (params.has('all')) begin(0, true);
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
      if (menu || !d) return;
      if (e.code === 'Space' || e.code === 'KeyP') (e.preventDefault(), pause());
      else if (e.code === 'KeyR') restart();
      else if (e.code === 'KeyK') skip();
      else if (e.code === 'KeyC') setSubs((v) => !v);
      else if (e.code === 'KeyM') toMenu();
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
  }, [menu, d]);

  const w = d?.world;
  const cine = !!d && !d.gate && w?.mode === 'cine';
  return (
    <div className={`cine${idle && d?.tl.playing && cine ? ' cine-idle' : ''}`}>
      <div className="cine-frame story-frame">
        {d && (
          <Canvas
            className="cine-canvas"
            dpr={dpr}
            shadows={lite ? false : 'percentage'}
            gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, stencil: false }}
            camera={{ fov: 50, near: 0.02, far: 260, position: [0, 1.5, 0] }}
          >
            <PerformanceMonitor factor={1} onChange={({ factor }) => setDpr(Math.round((0.6 + 0.4 * factor) * 20) / 20)} />
            <Suspense fallback={null}>
              {/* one canvas (one GL context) for every scene; only the stage remounts */}
              <StoryStage key={`${idx}-${run}`} d={d} ui={ui} lite={lite} />
            </Suspense>
          </Canvas>
        )}
        {d && <Layers d={d} ui={ui} subs={subs} />}
        {d && w?.mode === 'play' && !w.inspect && !w.daw && <div className="story-cross" />}
        {d && <Objective d={d} />}
        {w?.inspect?.kind === 'phone' && <div className="story-inspect"><PhoneView /></div>}
        {w?.inspect?.kind === 'notes' && <div className="story-inspect"><NotesView /></div>}
        {w?.inspect && <div className="story-inspect-hint">{w.inspect.note}<br /><span>{w.inspect.kind === "photo" || w.inspect.kind === "reel" ? "drag to turn · " : ""}E to put down</span></div>}
        {w?.call && w.call.alpha > 0 && <CallView call={w.call} />}
        {d && w?.daw && <Daw d={d} />}
        {d && !d.tl.playing && !d.tl.ended && <div className="story-paused">PAUSED</div>}
        {menu && <Menu onAll={() => begin(0, true)} onScene={(i) => begin(i, false)} />}
        {!menu && !loaded && <div className="cine-loading kicker">Preparing the set…</div>}
        {ended && d && (
          <div className="cine-card">
            <div className="kicker">Scene {String(d.scene.n).padStart(2, '0')} · {d.scene.title}</div>
            <h1>{d.scene.n === SCENES.length ? 'End of the preview' : 'Scene complete'}</h1>
            <div className="story-row">
              <button className="cine-play" onClick={restart}>↺ Replay</button>
              {idx < SCENES.length - 1 && <button className="cine-play" onClick={() => begin(idx + 1, all)}>Next scene ▶</button>}
              <button className="cine-play" onClick={toMenu}>☰ Menu</button>
            </div>
          </div>
        )}
      </div>
      {d && !menu && (
        <div className="cine-controls">
          <button onClick={pause}>{d.tl.playing ? '❚❚ Pause' : '▶ Resume'}</button>
          <button onClick={restart}>↺ Restart</button>
          <button onClick={skip} disabled={!!d.gate}>⏭ Skip cinematic</button>
          <button onClick={() => setSubs((v) => !v)} aria-pressed={subs}>CC Subtitles</button>
          <button onClick={toMenu}>☰ Menu</button>
        </div>
      )}
      {d && !menu && <div className="cine-badge">{String(d.scene.n).padStart(2, '0')} · {d.scene.title.toUpperCase()}</div>}
    </div>
  );
}
