import { loadFont as loadMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as loadSans } from "@remotion/google-fonts/IBMPlexSans";
import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { END_FADE, FPS, LINES, PICKUP, PLAY, RING, type Line } from "./cues";
import { film, filmAt } from "./film";

const { fontFamily: mono } = loadMono("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: sans } = loadSans("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: sansItalic } = loadSans("italic", { weights: ["400"], subsets: ["latin"] });

// the game's cutscene frame is 2.39:1, as in cutscene 1
const BAR = Math.round((1080 - 1920 / 2.39) / 2);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const f = (s: number) => Math.round(s * FPS);

/** a subtitle as the game draws it: who, then what was said in her language, then the English */
const Subtitle: React.FC<{ s: Line }> = ({ s }) => {
  const t = useCurrentFrame() / FPS + s.at;
  return (
    <div
      style={{
        position: "absolute",
        left: "8%",
        right: "8%",
        bottom: BAR + 0.07 * (1080 - 2 * BAR),
        textAlign: "center",
        textShadow: "0 2px 5px #000, 0 0 18px #000",
        opacity: interpolate(t, [s.at, s.at + 0.2, s.to - 0.2, s.to], [0, 1, 1, 0], clamp),
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 18, letterSpacing: "0.2em", color: "#9fb0b5", marginBottom: 8 }}>{s.who}</div>
      {s.said ? <div style={{ fontFamily: sansItalic, fontStyle: "italic", fontSize: 27, color: "#c9d2d4" }}>{s.said}</div> : null}
      <div style={{ fontFamily: sans, fontSize: 35, color: "#f2f0e8", marginTop: 4, lineHeight: 1.3 }}>{s.en}</div>
    </div>
  );
};

/** the beds' levels (seconds -> volume) */
const at = (pts: [number, number][]) => (frame: number) =>
  interpolate(frame / FPS, pts.map((p) => p[0]), pts.map((p) => p[1]), clamp);

export const Cutscene2: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* the picture (logo removed, the last frame held: see README), through the game's film pass */}
      <Video src={staticFile("styled.mp4")} muted effects={[film({ ...filmAt(frame), cool: 1, grain: 1.35, sat: 0.95, vignette: 0.35 })]} />

      <AbsoluteFill>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: BAR, backgroundColor: "#000" }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR, backgroundColor: "#000" }} />
      </AbsoluteFill>

      {LINES.map((s) => (
        <Sequence key={s.file} from={f(s.at)} durationInFrames={f(s.to - s.at)} layout="none">
          <Subtitle s={s} />
        </Sequence>
      ))}

      {/* in from the game's fade, out to black on her last thought */}
      <AbsoluteFill style={{ backgroundColor: "#000", opacity: interpolate(t, [0, 0.6, END_FADE[0], END_FADE[1]], [1, 0, 0, 1], clamp) }} />

      {/* the sound (none of the video's own): an eerie bed throughout, the deck, the tape and what is on it
          and behind it, the drone, the phone */}
      <Audio src={staticFile("eerie.wav")} volume={at([[0, 0], [1.5, 0.32], [26.5, 0.32], [28, 0.4], [END_FADE[0], 0.45], [END_FADE[1], 0]])} />
      <Sequence from={f(PLAY)} layout="none">
        <Audio src={staticFile("play.wav")} volume={0.7} />
        <Audio src={staticFile("tapefx.wav")} volume={at([[0, 0], [1, 0.42], [RING[0] - PLAY, 0.42], [RING[0] - PLAY + 0.4, 0]])} />
        <Audio src={staticFile("hiss.wav")} volume={at([[0, 0], [0.4, 0.32], [24, 0.36], [RING[0] - PLAY, 0.4], [RING[0] - PLAY + 0.5, 0.12], [50 - PLAY, 0.1], [51 - PLAY, 0]])} />
      </Sequence>
      <Audio src={staticFile("drone.wav")} volume={at([[2.5, 0], [8, 0.22], [22, 0.3], [26.5, 0.5], [27.5, 0.18], [46, 0.18], [50, 0.42], [END_FADE[1], 0]])} />
      <Sequence from={f(RING[0])} layout="none">
        <Audio src={staticFile("buzz.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={f(PICKUP)} layout="none">
        <Audio src={staticFile("pickup.wav")} volume={0.6} />
      </Sequence>
      {LINES.map((s) => (
        <Sequence key={s.file} from={f(s.at)} layout="none">
          <Audio src={staticFile(s.file)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
