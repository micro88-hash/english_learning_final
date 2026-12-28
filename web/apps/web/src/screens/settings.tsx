/** Settings, "Download for offline use", backup and the English level. */
import { type EnglishLevel } from '@lola/data';
import { contentVersion, downloadContent, offlineStatus, platform, type DownloadProgress } from '@lola/platform';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backend } from '../backend.ts';
import { language, LANGUAGES, setLanguage, t, type Language, type TextKey } from '../i18n.ts';
import { updateSettings, useSettings } from '../settings.ts';
import { Bar, Confirm, Icon, levelName, Page, Section, toast, useLoad } from '../ui.tsx';

export const megabytes = (n: number) => `${Math.round(n / 1e6)} MB`;
const today = () => new Date().toLocaleDateString('sv');

export function SettingsPage() {
  const s = useSettings();
  const { data, reload } = useLoad(() => Promise.all([backend.state.englishLevel(), backend.words.getDailyWordsCount()]), []);
  const [restore, setRestore] = useState<Uint8Array | null>(null), [busy, setBusy] = useState(false);
  const link = (to: string, icon: string, title: string, value?: string) => <Link className="item" to={to}><Icon name={icon} /><span className="grow">{title}</span>{value && <span className="muted">{value}</span>}<Icon name="ic_chevron_right" /></Link>;
  const toggle = (title: string, on: boolean, change: (on: boolean) => void) => <label className="item"><span className="grow">{title}</span><input type="checkbox" className="switch" checked={on} onChange={(e) => change(e.target.checked)} /></label>;
  const run = async (job: () => Promise<void>) => { setBusy(true); try { await job(); } catch (e) { console.error(e); toast(e instanceof Error ? e.message : t('web.speech.failed')); } finally { setBusy(false); } };
  return (
    <Page title={t('common.settings')} back>
      <Section title={t('screen.journey.header')}><div className="list">
        {link('/english-level', 'ic_star_24_label02', t('english.level.title'), data && levelName(data[0]))}{link('/journey/settings', 'ic_nav_journey', t('screen.settings.journey.settings'))}{link('/language-test', 'ic_question_64', t('onboarding.vocabulary.test.entrance.title'))}{link('/level-check', 'ic_book_with_tick', t('level.check.confirm'))}
        <label className="item"><span className="grow">{t('web.word_goal')}</span><select className="chip" value={data?.[1] ?? 5} onChange={async (e) => { await backend.words.saveDailyWordsCount(Number(e.target.value)); reload(); }}>{[...new Set([3, 5, 7, 10, 15, 20, data?.[1] ?? 5])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="item"><Icon name="ic_translate_white" /><span className="grow">{t('screen.settings.change.language.title')}</span><select className="chip" value={language()} onChange={(e) => setLanguage(e.target.value as Language)}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div></Section>
      <Section title={t('screen.speak.header')}><div className="list">
        {toggle(`${t('screen.pronunciation.score.title')}: ${t('screen.pronunciation.score.header')}`, !s.beginnerModel, (on) => updateSettings({ beginnerModel: !on }))}
        {toggle(t('screen.practice.modal.settings.show.virtual.companion.phrases'), s.subtitles, (subtitles) => updateSettings({ subtitles }))}{toggle(t('screen.practice.modal.settings.show.virtual.companion.translations'), s.translations, (translations) => updateSettings({ translations }))}
        {toggle(t('words.practice.speak.mode.skip.modal'), s.speakingOff, (speakingOff) => updateSettings({ speakingOff }))}</div></Section>
      <Section title={t('web.backup.title')}><p className="muted small" style={{ marginBottom: 12 }}>{t('web.backup.text')}</p><div className="row wrap">
        <button className="btn second grow" disabled={busy} onClick={() => void run(async () => { await platform.saveFile(`lola-speak-${today()}.db`, await backend.exportDb()); })}>{t('web.backup.save')}</button>
        <button className="btn second grow" disabled={busy} onClick={() => void run(async () => { const f = await platform.openFile(['db']); if (f) setRestore(f.bytes); })}>{t('web.backup.restore')}</button></div></Section>
      {platform.kind === 'web' && <Section title={t('web.offline.title')}><div className="list">{link('/offline', 'ic_update_24', t('web.offline.title'))}</div><p className="muted small" style={{ marginTop: 8 }}>{t('web.storage.browser')}</p></Section>}
      <p className="muted small center" style={{ marginTop: 32 }}>{t('web.version', window.lolaDesktop?.version ?? __APP_VERSION__, contentVersion().version)}</p>
      {restore && <Confirm danger title={t('web.backup.restore')} text={t('web.backup.confirm')} yes={t('web.backup.restore')} onClose={() => setRestore(null)} onYes={() => void run(async () => { await backend.importDb(restore); toast(t('web.backup.restored')); setTimeout(() => { location.replace('#/journey'); location.reload(); }, 800); })} />}
    </Page>);
}

export function OfflinePage() {
  const [p, setP] = useState<DownloadProgress | null>(null), [on, setOn] = useState(false), [error, setError] = useState<string | null>(null);
  const [space, setSpace] = useState<number | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    offlineStatus().then(setP, (e: unknown) => setError(String(e)));
    void navigator.storage.estimate().then((x) => setSpace((x.quota ?? 0) - (x.usage ?? 0)));
    return () => stop.current?.abort();
  }, []);
  const start = async () => {
    setOn(true); setError(null); stop.current = new AbortController();
    try { await downloadContent(setP, stop.current.signal); } catch (e) { console.error(e); setError(t('web.offline.failed')); } finally { setOn(false); }
  };
  const done = p !== null && p.files === p.totalFiles, left = p ? p.totalBytes - p.bytes : 0;
  return (
    <Page fill back title={t('web.offline.title')}><div className="col center" style={{ margin: 'auto 0', gap: 18 }}><Icon name={done ? 'ic_green_tick_in_circle_56' : 'ic_update_24'} size={72} style={{ margin: '0 auto' }} />
      <p className="muted">{done ? t('web.offline.done') : t('web.offline.text', p ? megabytes(p.totalBytes) : '…')}</p>
      {p && !done && <><Bar value={p.bytes / p.totalBytes} /><p className="small muted">{megabytes(p.bytes)} / {megabytes(p.totalBytes)} · {p.files}/{p.totalFiles}</p></>}
      {space !== null && !done && left > space && <p className="weak">{t('web.offline.space', megabytes(left), megabytes(space))}</p>}{error && <p className="bad" role="alert">{error}</p>}</div>
      <div className="bottom">{p && !done && <button className={`btn block${on ? ' second' : ''}`} onClick={() => (on ? stop.current?.abort() : void start())}>{t(on ? 'web.offline.stop' : 'web.offline.start')}</button>}</div></Page>);
}

/** Port of EnglishLevelActivity: what changes in the Journey with another level. */
const CHANGES: Record<EnglishLevel, (from: EnglishLevel) => TextKey[]> = {
  BEGINNER: () => ['english.level.description.to.beginner.words', 'english.level.description.to.beginner.pronunciation', 'english.level.description.to.beginner.episodes', 'english.level.description.to.beginner.ai.chats'],
  INTERMEDIATE: (from) => (from === 'BEGINNER'
    ? ['english.level.description.beginner.to.intermediate.words', 'english.level.description.beginner.to.intermediate.pronunciation', 'english.level.description.beginner.to.intermediate.episodes', 'english.level.description.beginner.to.intermediate.ai.chats']
    : ['english.level.description.advanced.to.intermediate.words', 'english.level.description.advanced.to.intermediate.pronunciation', 'english.level.description.advanced.to.intermediate.guided.speaking', 'english.level.description.advanced.to.intermediate.ai.chats']),
  ADVANCED: () => ['english.level.description.to.advanced.words', 'english.level.description.to.advanced.pronunciation', 'english.level.description.to.advanced.guided.speaking', 'english.level.description.to.advanced.ai.chats'],
};
export function EnglishLevelPage() {
  const navigate = useNavigate();
  const { data: now } = useLoad(() => backend.state.englishLevel(), []);
  const [picked, setPicked] = useState<EnglishLevel | null>(null);
  const level = picked ?? now;
  return (
    <Page fill back title={t('english.level.settings.header')}>
      <div className="options">{(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const).map((l) => <button key={l} className={`option row${level === l ? ' picked' : ''}`} onClick={() => setPicked(l)}><img src={`/img/${l.toLowerCase()}.webp`} alt="" width={48} /><span className="grow">{levelName(l)}</span></button>)}</div>
      {now && picked && picked !== now && <div className="col" style={{ marginTop: 24 }}><h3>{t('english.level.description.header')}</h3><div className="list">{CHANGES[picked](now).map((k) => <div className="item" key={k}>{t(k)}</div>)}</div></div>}
      <div className="bottom"><button className="btn block" disabled={!picked || picked === now} onClick={async () => { await backend.state.saveUsersLevel(picked!); toast(t('screen.journey.settings.changes.saved')); navigate(-1); }}>{t('common.save')}</button></div>
    </Page>);
}
