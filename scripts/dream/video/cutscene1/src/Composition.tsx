import { loadFont as loadMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as loadSans } from "@remotion/google-fonts/IBMPlexSans";
import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { END_FADE, FPS, SMASH, SUBS, WHISPERS, type Sub } from "./cues";
import { film, filmAt } from "./film";

const { fontFamily: mono } = loadMono("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: sans } = loadSans("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: sansItalic } = loadSans("italic", { weights: ["400"], subsets: ["latin"] });

// the game's cutscene frame is 2.39:1: bars top and bottom of a 1920x1080 picture
const BAR = Math.round((1080 - 1920 / 2.39) / 2);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** a subtitle as the game draws it: who, then what was said in her language, then the English */
const Subtitle: React.FC<{ s: Sub }> = ({ s }) => {
  const t = useCurrentFrame() / FPS + s.from;
  return (
    <div
      style={{
        position: "absolute",
        left: "8%",
        right: "8%",
        bottom: BAR + 0.07 * (1080 - 2 * BAR),
        textAlign: "center",
        textShadow: "0 2px 5px #000, 0 0 18px #000",
        opacity: interpolate(t, [s.from, s.from + 0.25, s.to - 0.25, s.to], [0, 1, 1, 0], clamp),
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 18, letterSpacing: "0.2em", color: "#9fb0b5", marginBottom: 8 }}>{s.who}</div>
      {s.said ? <div style={{ fontFamily: sansItalic, fontStyle: "italic", fontSize: 27, color: "#c9d2d4" }}>{s.said}</div> : null}
      <div style={{ fontFamily: sans, fontSize: 35, color: "#f2f0e8", marginTop: 4, lineHeight: 1.3 }}>{s.en}</div>
    </div>
  );
};

export const Cutscene1: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const f = filmAt(frame);
  const smash = Math.round(SMASH * FPS);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* the picture: restyled toward a game render, logo gone (see README), then the game's film pass */}
      <Video
        src={staticFile("styled.mp4")}
        muted
        effects={[film({ ...f, cool: 1, grain: 1.0, sat: t < SMASH ? 0.95 : 1.05, vignette: 0.35 })]}
      />

      {/* the letterbox */}
      <AbsoluteFill>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: BAR, backgroundColor: "#000" }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR, backgroundColor: "#000" }} />
      </AbsoluteFill>

      {SUBS.map((s) => (
        <Sequence key={`${s.from}`} from={Math.round(s.from * FPS)} durationInFrames={Math.round((s.to - s.from) * FPS)} layout="none">
          <Subtitle s={s} />
        </Sequence>
      ))}

      {/* up out of black, and down into it after the doorbell */}
      <AbsoluteFill
        style={{
          backgroundColor: "#000",
          opacity: interpolate(t, [0, 0.6, END_FADE[0], END_FADE[1]], [1, 0, 0, 1], clamp),
        }}
      />

      {/* the sound: the game's beds and one-shots, its voices (the hall's tail cut on the smash), her mother's whispers */}
      <Audio src={staticFile("sfx.wav")} volume={0.9} />
      <Audio
        src={staticFile("voices.wav")}
        volume={(v) => interpolate(v, [smash, smash + 3, 19.9 * FPS, 20 * FPS], [1, 0, 0, 1], clamp)}
      />
      {WHISPERS.map((w) => (
        <Sequence key={w.file} from={Math.round((w.word - w.lead) * FPS)} layout="none">
          <Audio src={staticFile(w.file)} volume={w.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
