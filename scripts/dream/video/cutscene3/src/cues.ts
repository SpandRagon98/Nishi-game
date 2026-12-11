/**
 * Cutscene 3 "He's Here", timed to the user's video `Downloads/Create_horror_video_game_cutscene_5f153a78.mp4`
 * (12.03 s; the last frame held 3 s more in public/styled.mp4). Kabir's car comes out of the mist and stops
 * under her flat, the engine running. Her phone; he's here; Hogg Market; okay.
 */
export const FPS = 30;
export const DURATION = 451; // 15.03 s
export const RING = 1.0;
export const PICKUP = 2.6;
export const HANGUP = 12.2;
export const END_FADE: [number, number] = [13.4, 15.0];

export type Line = { file: string; at: number; to: number; volume: number; who: string; said?: string; en: string };

export const LINES: Line[] = [
  { file: "c3_k_here.mp3", at: 3.1, to: 6.0, volume: 1.0, who: "KABIR · ON THE PHONE", said: "Aditi, ami eshe gechhi. Niche aay.", en: "Aditi, I'm here. Come down." },
  { file: "c3_a_hogg.mp3", at: 6.6, to: 9.6, volume: 0.9, who: "ADITI", said: "Kabir, amader Hogg Market-e jete hobe.", en: "Kabir, we need to go to Hogg Market." },
  { file: "c3_k_ok.mp3", at: 10.2, to: 11.9, volume: 1.0, who: "KABIR · ON THE PHONE", said: "Thik achhe. Chol.", en: "Okay. Let's go." },
];
