/**
 * Cutscene 2 "The Tape", timed to the user's video `Downloads/Nishi 2.mp4` (49.83 s at 30 fps; the last
 * frame is held 3 s more in public/styled.mp4 for her last thought).
 *
 * The picture: the cassette in 0-2.5, PLAY at 2.55, the reels 2.7-8, over her shoulder 8-14, her face
 * 14-18, the shoulder again 18-23, her face 23-26.7, the phone buzzing "Kabir" 26.75-30.75, the call
 * 30.75-41.9, her eyes to the end.
 */
export const FPS = 30;
export const DURATION = 1585; // 52.83 s
export const PLAY = 2.55;
export const RING: [number, number] = [26.75, 30.75];
export const PICKUP = 31.0;
export const END_FADE: [number, number] = [51.9, 52.83];

/** where a line is heard: on the tape (through the deck), on the phone, in the room, in her head */
export type Line = { file: string; at: number; to: number; volume: number; who: string; said?: string; en: string };

export const LINES: Line[] = [
  // the tape: her mother, twenty-seven years ago
  { file: "ma_d_m_aditi.wav", at: 3.6, to: 4.5, volume: 0.9, who: "MA · ON THE TAPE", said: "Aditi...", en: "Aditi..." },
  { file: "ma_d_m_shunte.wav", at: 4.8, to: 7.0, volume: 0.9, who: "MA · ON THE TAPE", said: "Amar kotha shunte pachchhish?", en: "Can you hear me?" },
  { file: "ma_d_m_station.wav", at: 7.7, to: 10.6, volume: 1.0, who: "MA · ON THE TAPE", said: "Jodi tui eta shunish... ami ekhono station-e achhi.", en: "If you're hearing this... I'm still at the station." },
  { file: "ma_n2_m_nishipur.wav", at: 11.1, to: 14.7, volume: 0.95, who: "MA · ON THE TAPE", said: "Nishipur Junction... ora amake ekhane atke rekhechhe.", en: "Nishipur Junction... they're keeping me here." },
  { file: "ma_d_m_map.wav", at: 15.3, to: 19.0, volume: 0.9, who: "MA · ON THE TAPE", said: "Ota kono map-e nei. Ora ota recording-er jonno baniyechhilo.", en: "It isn't on any map. They built it for the recording." },
  // (the announcement runs on under her next line; its subtitle gives way to hers)
  { file: "n2_pa.mp3", at: 19.1, to: 21.0, volume: 0.55, who: "A STATION ANNOUNCEMENT · ON THE TAPE", en: "Nishipur Junction. The three fourteen is now arriving on platform zero." },
  { file: "ma_d_m_copies.wav", at: 21.2, to: 23.6, volume: 0.95, who: "MA · ON THE TAPE", said: "O gola nokol kore. Amar-tao korechhe.", en: "It copies voices. It copied mine." },
  { file: "ma_d_m_third.wav", at: 23.9, to: 26.6, volume: 0.8, who: "MA · ON THE TAPE", said: "Tinbarer bar dakle... sara dish na.", en: "When it calls the third time... don't answer." },
  // the phone
  { file: "n2_a_ebar.mp3", at: 27.7, to: 29.6, volume: 0.9, who: "ADITI · THINKING", said: "Kabir? Eto raate?", en: "Kabir? At this hour?" },
  { file: "n2_k_heard.mp3", at: 31.4, to: 35.0, volume: 1.0, who: "KABIR · ON THE PHONE", said: "Aditi, tui thik achhish? Eimatro keu amar naam dhore dakhlo.", en: "Aditi, are you okay? Someone just called my name." },
  { file: "n2_k_voice.mp3", at: 35.4, to: 37.6, volume: 1.0, who: "KABIR · ON THE PHONE", said: "Tor golay, Aditi. Tinbar.", en: "In your voice, Aditi. Three times." },
  { file: "n2_a_tape.mp3", at: 38.0, to: 41.6, volume: 0.85, who: "ADITI", said: "Ma ekta tape rekhe gechhe, Kabir. Shatash bochhor por.", en: "Ma left a tape, Kabir. After twenty-seven years." },
  { file: "n2_a_go.mp3", at: 41.9, to: 44.1, volume: 0.85, who: "ADITI", said: "Ami Nishipur Junction-e jabo.", en: "I'm going to Nishipur Junction." },
  { file: "n2_k_coming.mp3", at: 44.5, to: 46.5, volume: 1.0, who: "KABIR · ON THE PHONE", said: "Eka jabi na. Ami ashchhi toke nite.", en: "You're not going alone. I'm coming to get you." },
  // the line dead: her thought
  { file: "n2_a_nomap.mp3", at: 47.0, to: 49.3, volume: 1.0, who: "ADITI · THINKING", said: "Nishipur Junction... kono map-e nei.", en: "Nishipur Junction... isn't on any map." },
  { file: "n2_a_mamap.mp3", at: 49.5, to: 52.0, volume: 0.9, who: "ADITI · THINKING", said: "Mayer kachhe nishchoi ekta map chhilo.", en: "Ma must have had a map." },
];
