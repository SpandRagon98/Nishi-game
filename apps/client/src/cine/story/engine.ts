import * as THREE from 'three';
import { Timeline, type Cue } from '../timeline';
import { makeWorld, type World } from './world';

/**
 * The story preview's scene controller. A scene is data: its spoken lines (voice + subtitle),
 * timed cues (sounds, one-off events), objective gates, and a `direct(t, w)` that poses the world
 * as a function of script time. The clock is the reusable cinematic `Timeline`; a gate holds it
 * (the story waits, sound and the world keep running) until every step of its objective is done.
 */

export type Who = 'ADITI' | 'KABIR' | 'MA' | 'RESEARCHER' | 'CHILD' | 'MEERA';

export interface Line {
  at: number;
  /** voice file id (story/voice/<id>.mp3) */
  id: string;
  who: Who;
  /** as spoken, romanised (Bengali lines) */
  said?: string;
  en: string;
  /** recorded on the tape / on the phone: the subtitle says so */
  via?: 'tape' | 'phone' | 'whisper' | 'vo';
  /** how long the subtitle stays (default: the take's length, or an estimate) */
  dur?: number;
}

export interface Step {
  id: string;
  label: string;
  /** shown only once the steps before it are done */
  ordered?: boolean;
}

export interface Gate {
  at: number;
  objective: string;
  steps: Step[];
}

export interface Interactable {
  id: string;
  /** world position the prompt is anchored to */
  at: THREE.Vector3;
  /** how close she must be (m) */
  reach?: number;
  /** offered wherever she is and whatever she looks at (answering a ringing phone) */
  anywhere?: boolean;
  label: string;
  /** offered at all right now */
  when: (w: World) => boolean;
  act: (w: World, x: Act) => void;
}

/** what a scene's code may do besides posing the world */
export interface Act {
  /** mark an objective step (or a story flag) done */
  complete: (id: string) => void;
  /** say one of the scene's `extra` lines now (an optional interaction's remark) */
  say: (id: string) => void;
}

export interface SceneDef {
  n: number;
  title: string;
  /** e.g. "3:20 AM · Kabir's car, near Platform Zero" */
  where: string;
  set: 'car' | 'flat' | 'raibari' | 'lindsay' | 'dream';
  duration: number;
  lines: Line[];
  cues: Cue[];
  gates: Gate[];
  /** the state an individual start needs (props mounted, doors as they were) */
  start: (w: World) => void;
  /** poses the world at script time t (every frame; `dt` for the player's own smoothing) */
  direct: (t: number, w: World, dt: number, x: Act) => void;
  interact?: Interactable[];
  /** lines said off the timeline, by an interaction (`x.say(id)`) */
  extra?: Line[];
  /** play-mode bounds and walls for the player (xz rectangles to keep out of) */
  walk?: { area: [number, number, number, number]; walls: [number, number, number, number][] };
  /** shot like old film: motion blur from the lens's own movement, grain, faded blacks, flicker, dust */
  film?: boolean;
  /** script times whose shots are drawn once while it loads (what they show gets compiled and uploaded then, not on the cut) */
  warm?: number[];
}

export interface Sub {
  who: Who;
  said?: string;
  en: string;
  via?: Line['via'];
}

/** one scene being played */
export class Director {
  readonly world: World;
  readonly tl: Timeline;
  /** a gate is holding the story */
  gate: Gate | null = null;
  private passed = new Set<Gate>();
  private listeners = new Set<() => void>();
  /** real seconds this scene has been running (not paused); the clock for off-timeline lines */
  clock = 0;
  private live: { line: Line; at: number } | null = null;
  readonly act: Act = { complete: (id) => this.complete(id), say: (id) => this.say(id) };

  constructor(
    readonly scene: SceneDef,
    private voice: (id: string) => void,
    private voiceDur: (id: string) => number | null,
    hooks: { onPause: () => void; onResume: () => void; onSeek: (t: number) => void; onEnd: () => void },
  ) {
    this.world = makeWorld();
    scene.start(this.world);
    const cues: Cue[] = [
      ...scene.lines.map((l) => ({ at: l.at, run: () => this.voice(l.id) })),
      ...scene.cues,
      ...scene.gates.map((g) => ({ at: g.at, run: () => this.hold(g) })),
    ];
    this.tl = new Timeline(scene.duration, cues, hooks);
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  emit() {
    for (const f of this.listeners) f();
  }

  private hold(g: Gate) {
    if (this.passed.has(g) || g.steps.every((s) => this.world.done.has(s.id))) return;
    this.gate = g;
    this.world.mode = 'play';
    this.emit();
  }

  /** mark an objective step (or a story flag) done; a gate whose steps are all done lets the story go on */
  complete(id: string) {
    if (this.world.done.has(id)) return;
    this.world.done.add(id);
    const g = this.gate;
    if (g && g.steps.every((s) => this.world.done.has(s.id))) {
      this.passed.add(g);
      this.gate = null;
      this.world.mode = 'cine';
    }
    this.emit();
  }

  /** the next step the player should do (ordered steps one at a time) */
  steps() {
    const g = this.gate;
    if (!g) return [];
    const out: { step: Step; done: boolean }[] = [];
    for (const s of g.steps) {
      const done = this.world.done.has(s.id);
      if (s.ordered && out.length && !out[out.length - 1].done) break;
      out.push({ step: s, done });
    }
    return out;
  }

  update(dt: number) {
    this.clock += dt;
    if (!this.gate) this.tl.update(dt);
    this.world.t = this.tl.time;
  }

  say(id: string) {
    const line = this.scene.extra?.find((l) => l.id === id);
    if (!line) return;
    this.voice(id);
    this.live = { line, at: this.clock };
  }

  /** the next gate still to come (skip goes to it) */
  nextGate() {
    return this.scene.gates.filter((g) => !this.passed.has(g) && g.at > this.tl.time - 1e-6).sort((a, b) => a.at - b.at)[0] ?? null;
  }

  private lineDur(l: Line) {
    return l.dur ?? Math.max(1.4, (this.voiceDur(l.id) ?? l.en.length * 0.06) + 0.35);
  }

  /** the subtitle at script time t */
  subAt(t: number): Sub | null {
    const lv = this.live;
    if (lv && this.clock - lv.at < this.lineDur(lv.line)) return { who: lv.line.who, said: lv.line.said, en: lv.line.en, via: lv.line.via };
    for (let i = this.scene.lines.length - 1; i >= 0; i--) {
      const l = this.scene.lines[i];
      if (t < l.at) continue;
      if (t < l.at + this.lineDur(l)) return { who: l.who, said: l.said, en: l.en, via: l.via };
      return null;
    }
    return null;
  }

  /** the line someone is saying right now (lip movement) */
  speaking(who: Who, t: number) {
    const lv = this.live;
    if (lv && lv.line.who === who && !lv.line.via && this.clock - lv.at < (this.voiceDur(lv.line.id) ?? lv.line.en.length * 0.06)) return true;
    for (const l of this.scene.lines) {
      if (l.who !== who || l.via) continue;
      const dur = this.voiceDur(l.id) ?? l.en.length * 0.06;
      if (t >= l.at && t < l.at + dur) return true;
    }
    return false;
  }
}
