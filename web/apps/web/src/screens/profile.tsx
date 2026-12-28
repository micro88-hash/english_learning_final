/** Profile, awards and the Hall of Fame. The weekly league needs other people's results and is not in the offline app. */
import { ACHIEVEMENT_TYPES, type AchievementItem } from '@lola/data';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { Bar, Icon, levelName, Loading, Page, Pic, Section, Sheet, useLoad } from '../ui.tsx';
import { achievementResult, achievementTitle, Week } from './journey.tsx';

export function ProfilePage() {
  const { data, error, reload } = useLoad(() => backend.progress.getProfile(), []);
  const [name, setName] = useState<string | null>(null);
  if (!data) return <Page title={t('screen.profile.header')}><Loading error={error} /></Page>;
  const number = (n: number, label: string) => <div className="card"><h1>{n}</h1><p className="muted small">{label}</p></div>;
  const last = data.challenge.days.at(-1)!;
  return (
    <Page title={t('screen.profile.header')} right={<Link to="/settings" className="icon-btn" aria-label={t('common.settings')}><Icon name="ic_setting" /></Link>}>
      <div className="row"><Pic src={null} icon="ic_profile" size={40} style={{ width: 76, height: 76, borderRadius: '50%', flex: 'none' }} /><button className="grow" onClick={() => setName(data.username ?? '')}><h2>{data.username || t('onboarding.fill.name.placeholder')} <Icon name="ic_edit_white_24" size={16} /></h2><p className="muted">{levelName(data.englishLevel)}</p></button></div>
      <Section title={t('achievements.streak.power.title')}><div className="card col"><div className="row"><Icon name="ic_flame_40" size={44} style={{ filter: data.todayActive ? undefined : 'grayscale(1)' }} /><div className="grow"><h1>{data.currentStreak}</h1><p className="muted small">{t('screen.my.progress.streak.days.label')} · max {data.maxStreak}</p></div>{data.freezes > 0 && <span className="muted small">{t('web.freeze', data.freezes)}</span>}</div><Week days={data.week} /></div></Section>
      <Section title={t('screen.my.progress.streak.days.challenge')}><div className="card col"><Bar value={data.challenge.progress / last} /><div className="row between small">{data.challenge.days.map((d) => <span key={d} className={data.challenge.progress >= d ? 'strong' : 'muted'}>{d}</span>)}</div></div></Section>
      <Section title={t('common.total')}><div className="grid">{number(data.minutes, t('screen.profile.progress.minutes.in.app'))}{number(data.wordsLearned, `${t('screen.words.header')} · ${t('screen.words.progress.amount.learned')}`)}{number(data.phrases, t('content.kind.pronunciation'))}{number(data.speakings, t('content.kind.free.speaking'))}</div></Section>
      <Section title={t('screen.profile.progress.hall.of.fame.title')} more={<Link className="link" style={{ textDecoration: 'none' }} to="/hall-of-fame">{t('screen.watch.lists.see.more.button')}</Link>}>
        <div className="list">{ACHIEVEMENT_TYPES.map((type) => { const levels = data.achievements.filter((a) => a.type === type), now = levels.find((a) => a.state === 'STARTED') ?? levels.at(-1); return now && <Award key={type} a={now} />; })}</div></Section>
      {name !== null && <Sheet title={t('onboarding.fill.name.header')} onClose={() => setName(null)}><input className="input" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn block" disabled={!name.trim()} onClick={async () => { await backend.misc.updatePreferences({ username: name.trim() }); setName(null); reload(); }}>{t('common.save')}</button></Sheet>}
    </Page>);
}
function Award({ a }: { a: AchievementItem }) {
  return <div className="item"><Pic src={a.image} icon="ic_crown" style={{ background: 'none', filter: a.state === 'COMPLETED' ? undefined : 'grayscale(.8)' }} /><span className="grow col" style={{ gap: 4 }}><b>{achievementTitle(a)}</b><span className="muted small">{t('achievements.level', a.level)} · {achievementResult(a)}</span><Bar value={a.progress / a.amount} /></span><span className="muted small">{Math.min(a.progress, a.amount)}/{a.amount}</span></div>;
}
export function HallOfFamePage() {
  const { data, error } = useLoad(() => Promise.all([backend.progress.getProfile(), backend.speak.getCourses()]), []);
  if (!data) return <Page back title={t('screen.profile.progress.hall.of.fame.title')}><Loading error={error} /></Page>;
  const [profile, courses] = data;
  return (
    <Page wide back title={t('screen.profile.progress.hall.of.fame.title')}>
      <Section title={t('screen.profile.progress.hall.of.fame.loscar.awards')}><div className="grid">{courses.map((c) => { const won = c.episodes > 0 && c.episodesFinished >= c.episodes; return (
        <Link key={c.courseId} to={`/course/${c.courseId}`} className="card center col" style={{ alignItems: 'center' }}><img src={won ? '/img/loscar_gold.webp' : '/img/loscar_black.webp'} alt="" height={96} style={{ opacity: won || c.episodesFinished ? 1 : .5 }} /><b className="small">{c.title}</b><span className="muted small">{c.episodesFinished}/{c.episodes}</span></Link>); })}</div></Section>
      {ACHIEVEMENT_TYPES.map((type) => { const list = profile.achievements.filter((a) => a.type === type); return list.length > 0 && <Section key={type} title={achievementTitle(list[0]!)}><div className="scroll">{list.map((a) => (
        <div key={a.level} className="card center col" style={{ alignItems: 'center', gap: 6 }}><Pic src={a.image} icon="ic_crown" size={40} style={{ width: 110, height: 110, background: 'none', filter: a.state === 'COMPLETED' ? undefined : 'grayscale(1) opacity(.5)' }} /><b className="small">{t('achievements.level', a.level)}</b><span className="muted small">{achievementResult(a)}</span></div>))}</div></Section>; })}
    </Page>);
}
