/**
 * Cutscene 1 (the dream, waking, the doorbell), timed to the user's Gemini video (34.27 s at 30 fps).
 *
 * The picture: chase 0-9 s, her mother 9-10.1, the turn 10.1-12, the face 12.95, smash to the eyes
 * 14.47, sitting up 16.3, her hands 21.6, the close-up 23.8 to the end. The game's sound engine was
 * re-cued to the same times (audio/render-game-audio.js -> public/sfx.wav and public/voices.wav), so these
 * lines are where public/voices.wav already speaks them; the whispers are laid on here.
 */
export const FPS = 30;
export const DURATION = 1028; // 34.27 s
export const SMASH = 14.467;
export const END_FADE: [number, number] = [33.35, 34.27];

/** where the stems were cued (seconds): kept here so the subtitles and the sound agree */
export type Sub = { from: number; to: number; who: string; said?: string; en: string };
export const SUBS: Sub[] = [
  { from: 0.5, to: 3.2, who: "CHILD", said: "Maa... darao!", en: "Ma... wait!" },
  { from: 3.3, to: 4.3, who: "MA · A WHISPER", en: "Aditi..." },
  { from: 4.4, to: 6.85, who: "CHILD", said: "Maa! Maa!", en: "Ma! Ma!" },
  { from: 7.1, to: 8.15, who: "MA · A WHISPER", en: "Aditi..." },
  { from: 8.3, to: 11.95, who: "CHILD", said: "Maa... amake chhere jeyo na!", en: "Ma... don't leave me!" },
  { from: 12.05, to: 12.9, who: "MA · A WHISPER", en: "Aditi..." },
  { from: 20.2, to: 22.3, who: "ADITI · A WHISPER", said: "Abar shei shopno...", en: "That same dream again..." },
  { from: 24.4, to: 28.55, who: "ADITI · VOICE-OVER", en: "I'm Aditi. Twenty-seven years ago, my mother disappeared." },
  { from: 28.6, to: 30.9, who: "ADITI · VOICE-OVER", en: "And every night, she comes back." },
];

/** her mother's three calls: the file, when the word itself lands, and how far into the file it starts */
export const WHISPERS: { file: string; word: number; lead: number; volume: number }[] = [
  { file: "whisper1.wav", word: 3.3, lead: 0.9, volume: 0.42 },
  { file: "whisper2.wav", word: 7.1, lead: 0.7, volume: 0.5 },
  { file: "whisper3.wav", word: 12.05, lead: 0.5, volume: 0.58 },
];
