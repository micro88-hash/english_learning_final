/**
 * The first launch. Port of FirstLaunchInteractor without two of its pages: "How did you hear about us?" is not wanted
 * here, and a reminder time is not asked, because a page cannot remind anybody while it is closed.
 */
import type { UserPreferencesRow } from '@lola/data';
import { useEffect, useState } from 'react';
import { backend } from '../backend.ts';
import { language, LANGUAGES, setLanguage, t, type Language } from '../i18n.ts';
import { Bar, Icon, Loading, Lottie, Page, Pic, useLoad } from '../ui.tsx';
import { LanguageTest, LevelCheck } from './tests.tsx';

interface Item { id: number; title: string; icon?: string; image?: string; position?: number }
type Step = 'name' | 'age' | 'welcome' | 'level' | 'hows' | 'whys' | 'struggles' | 'test' | 'topics' | 'goal' | 'summary' | 'personal' | 'check' | 'results';
const LEVELS = [['ZERO', 'english.level.zero', 'english.level.zero.subtitle', 'zero'], ['BEGINNER', 'english.level.beginner', 'english.level.beginner.subtitle', 'beginner'], ['INTERMEDIATE', 'english.level.intermediate', 'english.level.intermediate.subtitle', 'intermediate'], ['ADVANCED', 'english.level.advanced', 'english.level.advanced.subtitle', 'advanced']] as const;
const GOALS = [[5, 'onboarding.goals.5minutes.description'], [15, 'onboarding.goals.15minutes.description'], [30, 'onboarding.goals.30minutes.description']] as const;

export function OnboardingPage() {
  const { data, error } = useLoad(async () => {
    const get = (n: string) => backend.misc.getAssetJson(`first_launch/${n}.json`) as Promise<{ data: Item[] }>;
    const [ages, hows, whys, struggles, first, saved] = await Promise.all([backend.misc.getAssetJson('first_launch/how_you_find_us.json') as Promise<{ data: { age: Item[] } }>, get('hows'), get('whys'), get('struggles'), backend.misc.getAssetJson('first_launch/first_launch.json') as Promise<{ topics: Item[] }>, backend.misc.getPreferences()]);
    return { ages: ages.data.age, hows: hows.data, whys: whys.data, struggles: struggles.data, topics: first.topics, saved };
  }, []);
  const [index, setIndex] = useState(0);
  const [p, setP] = useState<Partial<UserPreferencesRow>>({});
  useEffect(() => { if (data) setP(data.saved); }, [data]);
  useEffect(() => { scrollTo(0, 0); }, [index]);
  if (!data) return <Page><Loading error={error} /></Page>;
  const all: Step[] = ['name', 'age', 'welcome', 'level', 'hows', 'whys', 'struggles', 'test', 'topics', 'goal', 'summary', 'personal', 'check', 'results'];
  const steps = all.filter((s) => (s !== 'whys' || data.whys.length) && (s !== 'hows' || data.hows.length) && (s !== 'struggles' || data.struggles.length));
  const step = steps[index]!;
  const next = async (change?: Partial<UserPreferencesRow>) => {
    if (change) { setP((x) => ({ ...x, ...change })); await backend.misc.updatePreferences(change); }
    setIndex((i) => Math.min(steps.length - 1, i + 1));
  };
  const back = index > 0 ? () => setIndex(index - 1) : false;
  const finish = async () => { await backend.misc.updatePreferences({ onboardingFinishedAt: Date.now() }); location.replace('#/journey'); location.reload(); };
  const frame = (title: string | null, body: React.ReactNode, bottom: React.ReactNode) => (
    <Page fill back={back} right={index === 0 ? <select className="chip" aria-label={t('screen.settings.change.language.title')} style={{ border: 0 }} value={language()} onChange={(e) => setLanguage(e.target.value as Language)}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : undefined}>
      <Bar value={(index + 1) / steps.length} /><div className="col grow" style={{ padding: '24px 0', gap: 18 }}>{title && <h1>{title}</h1>}{body}</div><div className="bottom">{bottom}</div></Page>);
  const go = (enabled = true, change?: () => Partial<UserPreferencesRow>, text = t('common.continue')) => <button className="btn block" disabled={!enabled} onClick={() => void next(change?.())}>{text}</button>;
  const ids = (key: 'hows' | 'whys' | 'struggles' | 'topics') => { try { return JSON.parse(p[key] ?? '[]') as number[]; } catch { return []; } };
  const one = (list: Item[], value: number | null | undefined, set: (id: number) => void) => <div className="options">{[...list].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((x) => <button key={x.id} className={`option${value === x.id ? ' picked' : ''}`} onClick={() => set(x.id)}>{x.title}</button>)}</div>;
  const many = (key: 'hows' | 'whys' | 'struggles' | 'topics', list: Item[]) => {
    const on = ids(key), toggle = (id: number) => setP({ ...p, [key]: JSON.stringify(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]) });
    return <div className={key === 'topics' ? 'grid' : 'options'}>{list.map((x) => <button key={x.id} aria-pressed={on.includes(x.id)} className={`option row${on.includes(x.id) ? ' picked' : ''}`} onClick={() => toggle(x.id)}><Pic src={x.icon ?? x.image} icon="" style={{ width: 44, height: 44, borderRadius: 12, background: 'none', flex: 'none' }} /><span className="grow">{x.title}</span></button>)}</div>;
  };
  switch (step) {
    case 'name': return frame(t('onboarding.fill.name.header'), <form onSubmit={(e) => { e.preventDefault(); if (p.username?.trim()) void next({ username: p.username.trim() }); }}><input className="input" autoFocus maxLength={40} autoComplete="given-name" placeholder={t('onboarding.fill.name.placeholder')} value={p.username ?? ''} onChange={(e) => setP({ ...p, username: e.target.value })} /></form>, go(Boolean(p.username?.trim()), () => ({ username: p.username!.trim() })));
    case 'age': return frame(t('onboarding.age.header'), one(data.ages, p.ageId, (ageId) => void next({ ageId })), <button className="btn text block" onClick={() => void next()}>{t('common.skip')}</button>);
    case 'welcome': return frame(null, <div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Lottie name="FirstLaunchWave.json" style={{ width: 240, height: 240 }} /><h1>{p.username ? t('onboarding.welcome.screen.greetings.with.name', p.username) : t('onboarding.welcome.screen.greetings')}</h1><p className="muted">{t('onboarding.welcome.screen.create.plan', t('onboarding.welcome.screen.personal.plan'))}</p></div>, go());
    case 'level': return frame(t('english.level.title'), <div className="options">{LEVELS.map(([level, title, text, image]) => <button key={level} className={`option row${p.englishLevel === level ? ' picked' : ''}`} onClick={async () => { await backend.state.saveUsersLevel(level === 'ZERO' ? 'BEGINNER' : level); await next({ englishLevel: level }); }}><img src={`/img/${image}.webp`} alt="" width={48} /><span className="grow">{t(title)}<br /><span className="muted small">{t(text)}</span></span></button>)}</div>, null);
    case 'hows': return frame(t('onboarding.source.list.header'), many('hows', data.hows), go(ids('hows').length > 0, () => ({ hows: p.hows })));
    case 'whys': return frame(t('onboarding.reason.list.header'), many('whys', data.whys), go(ids('whys').length > 0, () => ({ whys: p.whys })));
    case 'struggles': return frame(t('struggle.options.title'), many('struggles', data.struggles), go(ids('struggles').length > 0, () => ({ struggles: p.struggles })));
    case 'test': return <TestInvitation onDone={() => void next()} />;
    case 'topics': return frame(t('onboarding.topic.list.header'), many('topics', data.topics), go(ids('topics').length > 0, () => ({ topics: p.topics })));
    case 'goal': return frame(t('practice.goal.title'), <div className="options">{GOALS.map(([n, text]) => <button key={n} className={`option row${p.practiceGoal === `MINUTES_${n}` ? ' picked' : ''}`} onClick={() => setP({ ...p, practiceGoal: `MINUTES_${n}` })}><img src={`/img/minutes_${n}_per_day.webp`} alt="" width={48} /><span className="grow">{n} {t('common.minutes.short')}<br /><span className="muted small">{t(text)}</span></span></button>)}</div>, go(Boolean(p.practiceGoal), () => ({ practiceGoal: p.practiceGoal })));
    case 'summary': {
      const names = (key: 'hows' | 'whys' | 'struggles' | 'topics', list: Item[], title: string) => { const on = list.filter((x) => ids(key).includes(x.id)); return on.length > 0 && <div className="card"><p className="muted small">{title}</p><p className="strong">{on.map((x) => x.title).join(', ')}</p></div>; };
      return frame(p.username ? t('onboarding.summary.header.with.name', p.username) : t('onboarding.summary.header'), <>{names('whys', data.whys, t('onboarding.summary.reasons.header'))}{names('hows', data.hows, t('onboarding.summary.sources.header'))}{names('struggles', data.struggles, t('onboarding.summary.struggles.header'))}{names('topics', data.topics, t('onboarding.summary.topics.header'))}</>, go());
    }
    case 'personal': return <Personalizing onDone={() => void next()} />;
    case 'check': return <LevelCheck declared={p.englishLevel ?? null} onDone={() => void next()} />;
    case 'results': {
      const rows = [[t('onboarding.estimated.results.header.week', 1), 'onboarding.estimated.results.learn.to.meet', 'estimated_results_week_1'], [t('onboarding.estimated.results.header.week', 4), 'onboarding.estimated.results.learn.to.order', 'estimated_results_week_4'], [t('onboarding.estimated.results.header.week', 12), 'onboarding.estimated.results.learn.to.talk', 'estimated_results_week_12'], [t('onboarding.estimated.results.header.month', 12), 'onboarding.estimated.results.learn.to.speak', 'estimated_results_month_12']] as const;
      return frame(t('onboarding.estimated.results.what.expect'), <div className="list">{rows.map(([when, what, icon], i) => <div key={when} className="card col" style={{ gap: 6 }}><p className="muted small">{when}</p><div className="row"><p className="strong grow">{t(what)}</p><Icon name={icon} size={36} /></div><Bar value={(i + 1) / 4} /></div>)}</div>, <button className="btn block" onClick={() => void finish()}>{t('onboarding.get.started')}</button>);
    }
  }
}
function TestInvitation({ onDone }: { onDone: () => void }) {
  const [started, setStarted] = useState(false);
  if (started) return <LanguageTest onDone={onDone} />;
  return (
    <Page fill><div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Icon name="ic_journey_new_words_32" size={72} color="var(--words)" /><h1>{t('words.test.entrance.header')}</h1><p className="muted">{t('words.test.entrance.subtitle')}</p></div>
      <div className="bottom"><button className="btn block" onClick={() => setStarted(true)}>{t('personalizing.button.start')}</button><button className="btn text block" onClick={onDone}>{t('common.skip')}</button></div></Page>);
}
function Personalizing({ onDone }: { onDone: () => void }) {
  const lines = ['personalizing.choosing.episodes', 'personalizing.adding.chats', 'personalizing.adding.interests'] as const;
  const [n, setN] = useState(0);
  useEffect(() => { if (n >= lines.length) return undefined; const timer = setTimeout(() => setN(n + 1), 900); return () => clearTimeout(timer); }, [n, lines.length]);
  const ready = n >= lines.length;
  return (
    <Page fill><div className="col" style={{ margin: 'auto 0', gap: 20 }}><h1 className="center">{t(ready ? 'personalizing.program.created' : 'personalizing.creating.your.programm')}</h1><Bar value={n / lines.length} />
      <div className="list">{lines.map((x, i) => <div className="item" key={x} style={{ opacity: n > i ? 1 : .5 }}><span className="grow">{t(x)}</span>{n > i ? <Icon name="ic_green_tick_in_circle_24" /> : <span className="spinner" style={{ width: 20, height: 20, margin: 0 }} />}</div>)}</div></div>
      <div className="bottom"><button className="btn block" disabled={!ready} onClick={onDone}>{t('common.continue')}</button></div></Page>);
}
