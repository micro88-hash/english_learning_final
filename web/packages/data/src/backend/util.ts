import type { Db } from '../room.ts';
import * as daos from '../generated/daos.ts';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** yyyy-MM-dd in local time (streak days, activity days). */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The text DateConverter stores: local time with a literal 'Z'. Kept as it is, so Android reads the same moment. */
export function roomDate(d: Date = new Date()): string {
  return `${localDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}Z`;
}

/** "a, b,," -> ["a","b"], like SegmentDataInfoInfo.hiddenWordsList. */
export const commaList = (s: string | null): string[] => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

export class Daos {
  readonly speak: daos.SpeakDataDao;
  readonly words: daos.WordsDataDao;
  readonly grammar: daos.GrammarDataDao;
  readonly appState: daos.AppStateDao;
  readonly activity: daos.ActivityTimeDao;
  readonly achievements: daos.AchievementDataDao;
  readonly tutor: daos.TutorContentDao;
  readonly watch: daos.WatchDataDao;
  readonly assets: daos.AssetJsonDao;
  readonly languageTest: daos.LanguageTestResultDao;
  readonly levelCheck: daos.LevelCheckResultDao;
  readonly preferences: daos.UserPreferencesDao;
  readonly db: Db;
  constructor(db: Db) {
    this.db = db;
    this.speak = new daos.SpeakDataDao(db);
    this.words = new daos.WordsDataDao(db);
    this.grammar = new daos.GrammarDataDao(db);
    this.appState = new daos.AppStateDao(db);
    this.activity = new daos.ActivityTimeDao(db);
    this.achievements = new daos.AchievementDataDao(db);
    this.tutor = new daos.TutorContentDao(db);
    this.watch = new daos.WatchDataDao(db);
    this.assets = new daos.AssetJsonDao(db);
    this.languageTest = new daos.LanguageTestResultDao(db);
    this.levelCheck = new daos.LevelCheckResultDao(db);
    this.preferences = new daos.UserPreferencesDao(db);
  }
}
