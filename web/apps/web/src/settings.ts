/** Small settings of this device, as SharedPreferences on Android. Progress is in the database, not here. */
import { useSyncExternalStore } from 'react';

export type PracticeMode = 'READ_SPEAK' | 'LISTEN_SPEAK' | 'HIDDEN_WORDS';
const defaults = {
  beginnerModel: true, practiceMode: 'READ_SPEAK' as PracticeMode, shuffleModes: false, subtitles: true, translations: true,
  chatAudioOnly: false, chatSlow: false, speakingOff: false, streakShown: '', grammarLevel: 0,
};
export type Settings = typeof defaults;
const KEY = 'lola.settings';

let value: Settings = (() => {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings> }; } catch { return defaults; }
})();
const listeners = new Set<() => void>();
export const settings = () => value;
export function updateSettings(change: Partial<Settings>): void {
  value = { ...value, ...change };
  localStorage.setItem(KEY, JSON.stringify(value));
  for (const l of listeners) l();
}
export const useSettings = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, settings);

/** PronunciationSettings.kt */
export const SENSITIVITY = 80, BEGINNER_SENSITIVITY = 50;
export const sensitivity = () => (value.beginnerModel ? BEGINNER_SENSITIVITY : SENSITIVITY);
const PHONEMES_PER_SECOND = 7;
export const END_OF_SPEECH_MS = 2000;
/** The time to say a text: seven letters a second and two seconds more. */
export const phraseTimeout = (text: string) => Math.ceil(text.length / PHONEMES_PER_SECOND) * 1000 + 2000;
