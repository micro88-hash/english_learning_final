/** The Speak tab: AI speaking topics, chats, courses and phrase packs. Port of SpeakInteractor and its lists. */
import { type ChatDifficulty, type ChatPreview, type CoursePreview, type PackPreview, type Topic } from '@lola/data';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { Bar, Icon, levelName, Loading, Page, Pic, Ring, scoreColor, Section, Sheet, useLoad } from '../ui.tsx';

const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
const more = (to: string) => <Link className="link" to={to} style={{ textDecoration: 'none' }}>{t('screen.watch.lists.see.more.button')}</Link>;

export function SpeakPage() {
  const { data, error } = useLoad(async () => {
    const [topics, chats, courses, packs, level] = await Promise.all([backend.speak.getFreeSpeakingByTopics(), backend.speak.getReadingChats(), backend.speak.getCourses(), backend.speak.getPhrasePacks(), backend.state.englishLevel()]);
    return { topics: topics.filter((c) => c.topics.length), chats, courses, packs: packs.packs, level };
  }, []);
  if (!data) return <Page wide title={t('screen.speak.header')}><Loading error={error} /></Page>;
  // what is open comes first, then the learner's level
  const rank = (l: string) => (l === data.level ? 0 : 1);
  const packs = [...data.packs].sort((a, b) => Number(a.passed === a.total) - Number(b.passed === b.total) || rank(a.level) - rank(b.level)).slice(0, 12);
  const topics = data.topics.flatMap((c) => c.topics).filter((x, i, all) => all.findIndex((y) => y.info.id === x.info.id) === i).sort((a, b) => Number(a.progress?.completed ?? false) - Number(b.progress?.completed ?? false)).slice(0, 12);
  return (
    <Page wide title={t('screen.speak.header')}>
      <Link to="/buddy" className="hero" style={{ textDecoration: 'none', '--c': 'var(--brand)' } as React.CSSProperties}><Icon name="ic_ai_stars_gradient_48" size={48} /><div className="grow"><h2>{t('screen.study.buddy.title')}</h2><p className="muted small">{t('onboarding.short.feedback.subtitle')}</p></div><Icon name="ic_chevron_right" /></Link>
      <Section title={t('screen.speak.practice.ai.speaking')} more={more('/topics')}><div className="scroll">{topics.map((x) => <TopicTile key={x.info.id} x={x} />)}</div></Section>
      <Section title={t('screen.speak.practice.reading.chats')} more={more('/chats')}><div className="scroll">{data.chats.map(({ partner, chats }) => (
        <Link key={partner.id} className="tile" to={`/chats?partner=${partner.id}`}><Pic src={partner.cover} icon="ic_journey_chats_32" /><div className="cap">{partner.name}<div className="muted small">{chats.filter((c) => c.progress.some((p) => p.completed)).length}/{chats.length}</div></div></Link>))}</div></Section>
      <Section title={t('content.kind.episode')} more={more('/courses')}><div className="scroll">{data.courses.map((c) => <CourseTile key={c.courseId} c={c} />)}</div></Section>
      <Section title={t('screen.speak.practice.pronunciation')} more={more('/packs')}><div className="scroll">{packs.map((p) => <PackTile key={p.id} p={p} />)}</div></Section>
    </Page>);
}
function TopicTile({ x }: { x: Topic }) {
  return (
    <Link className="tile" to={`/tutor/${x.info.id}`}><Pic src={x.info.smallImage ?? x.info.image} icon="ic_journey_free_speaking_32" />{x.progress?.completed && <span className="mark"><Icon name="ic_tick_in_green_circle_32" /></span>}
      <div className="cap">{x.info.description}{x.progress && !x.progress.completed && <div style={{ marginTop: 8 }}><Bar value={x.progress.goalsPassed / Math.max(1, x.info.goalsCount)} color="var(--chats)" /></div>}</div></Link>);
}
function CourseTile({ c }: { c: CoursePreview }) {
  return <Link className="tile" to={`/course/${c.courseId}`}><Pic src={c.courseCoverImage_136_192 || c.background} icon="ic_journey_episode_32" style={{ aspectRatio: '3/4' }} /><span className="level">{levelName(c.englishLevel)}</span><div className="cap">{c.title}<div className="muted small">{c.episodesFinished}/{c.episodes}</div></div></Link>;
}
function PackTile({ p }: { p: PackPreview }) {
  return (
    <Link className="tile" to={`/pronunciation/pack/${p.id}`}><Pic src={p.cover} icon="ic_journey_pronunciation_32" /><span className="level">{levelName(p.level)}</span>{p.total > 0 && p.passed === p.total && <span className="mark"><Ring value={(p.quality ?? 0) / 100} size={36} color={scoreColor(p.quality ?? 0)} /></span>}
      <div className="cap">{p.title}{p.passed > 0 && p.passed < p.total && <div style={{ marginTop: 8 }}><Bar value={p.passed / p.total} color="var(--pronunciation)" /></div>}</div></Link>);
}

export function TopicsPage() {
  const [program, setProgram] = useState(false);
  const { data, error } = useLoad(() => Promise.all([backend.speak.getFreeSpeakingByTopics(), backend.speak.getFreeSpeakingProgram()]), []);
  const groups = data && (program ? data[1] : data[0]).filter((g) => g.topics.length);
  return (
    <Page wide back title={t('content.kind.free.speaking')}>
      <div className="chips"><button className={`chip${program ? '' : ' on'}`} onClick={() => setProgram(false)}>{t('ai.speaking.by.topic')}</button><button className={`chip${program ? ' on' : ''}`} onClick={() => setProgram(true)}>{t('ai.speaking.program')}</button></div>
      {!groups ? <Loading error={error} /> : groups.map((g) => <Section key={g.info.id} title={g.info.name}><div className="grid">{g.topics.map((x) => <TopicTile key={x.info.id} x={x} />)}</div></Section>)}
    </Page>);
}

export function PacksPage() {
  const { data, error } = useLoad(() => backend.speak.getPhrasePacks(), []);
  const [category, setCategory] = useState(0), [level, setLevel] = useState('');
  const packs = data?.packs.filter((p) => (!category || p.categories.includes(category)) && (!level || p.level === level));
  return (
    <Page wide back title={t('content.kind.pronunciation')}>
      {!data ? <Loading error={error} /> : <>
        <div className="chips"><button className={`chip${level ? '' : ' on'}`} onClick={() => setLevel('')}>{t('screen.speak.filter.all.levels')}</button>{LEVELS.map((l) => <button key={l} className={`chip${level === l ? ' on' : ''}`} onClick={() => setLevel(l)}>{levelName(l)}</button>)}</div>
        <div className="chips" style={{ marginBottom: 12 }}><button className={`chip${category ? '' : ' on'}`} onClick={() => setCategory(0)}>{t('screen.speak.filter.all.categories')}</button>{data.categories.map((c) => <button key={c.id} className={`chip${category === c.id ? ' on' : ''}`} onClick={() => setCategory(c.id)}>{c.title}</button>)}</div>
        <div className="grid">{packs!.map((p) => <PackTile key={p.id} p={p} />)}</div>{!packs!.length && <p className="muted center">{t('web.empty')}</p>}</>}
    </Page>);
}
export function CoursesPage() {
  const { data, error } = useLoad(() => backend.speak.getCourses(), []);
  return <Page wide back title={t('content.kind.episode')}>{!data ? <Loading error={error} /> : LEVELS.map((l) => { const list = data.filter((c) => c.englishLevel === l); return list.length > 0 && <Section key={l} title={levelName(l)}><div className="grid">{list.map((c) => <CourseTile key={c.courseId} c={c} />)}</div></Section>; })}</Page>;
}
export function CoursePage() {
  const id = Number(useParams().id);
  const { data, error } = useLoad(() => backend.speak.getCourse(id), [id]);
  if (!data) return <Page back><Loading error={error} /></Page>;
  const { info } = data, stat = (n: number, label: string) => n > 0 && <span className="chip"><b>{n}</b> {label}</span>;
  return (
    <Page back title={info.title}>
      <Pic src={info.overviewCoverImage_375_280 || info.background} icon="ic_journey_episode_32" size={56} style={{ aspectRatio: '16/9', borderRadius: 24 }} />
      <div className="row wrap" style={{ margin: '16px 0' }}><span className="chip on">{levelName(info.englishLevel)}</span>{stat(info.courseStatsTotalWords, t('screen.words.header'))}{stat(info.courseStatsPhrasalVerbs, t('screen.course.about.phrasal.verbs'))}{stat(info.courseStatsIdioms, t('screen.course.about.idioms'))}{stat(info.courseStatsSlang, t('screen.course.about.slang'))}</div>
      {info.description && <p className="muted pre">{info.description}</p>}
      <div className="list">{data.episodes.map(({ info: e, progress: p }, i) => (
        <Link key={e.id} className="item" to={`/episode/${e.id}`}><Pic src={e.cover} icon="ic_journey_episode_32" style={{ width: 96, height: 64 }} /><span className="grow"><span className="muted small">{i + 1}</span><br /><b>{e.name}</b></span>
          {(p?.oscarQuality ?? 0) >= 80 ? <img src="/img/loscar_gold.webp" alt="" height={44} /> : p?.trainingQuality != null ? <Ring value={p.trainingQuality / 100} size={44} color={scoreColor(p.trainingQuality)} /> : <Icon name="ic_chevron_right" />}</Link>))}</div>
      {data.benefits.length > 0 && <Section title={t('screen.course.about.you.will.learn')}><div className="list">{data.benefits.map((b) => <div className="item" key={b.id}><Pic src={b.image} icon="ic_star_24_label02" /><span className="grow">{b.description}</span></div>)}</div></Section>}
    </Page>);
}

const DIFFICULTIES: ChatDifficulty[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'GUIDED_SPEAKING'];
export function ReadingChatsPage() {
  const navigate = useNavigate();
  const wanted = Number(new URLSearchParams(location.hash.split('?')[1]).get('partner'));
  const { data, error } = useLoad(() => backend.speak.getReadingChats(), []);
  const [partner, setPartner] = useState(wanted);
  const [open, setOpen] = useState<ChatPreview | null>(null);
  return (
    <Page wide back title={t('content.kind.chat')}>
      {!data ? <Loading error={error} /> : <>
        <div className="chips"><button className={`chip${partner ? '' : ' on'}`} onClick={() => setPartner(0)}>{t('common.all')}</button>{data.map(({ partner: p }) => <button key={p.id} className={`chip${partner === p.id ? ' on' : ''}`} onClick={() => setPartner(p.id)}>{p.name}</button>)}</div>
        {data.filter((x) => !partner || x.partner.id === partner).map(({ partner: p, chats }) => <Section key={p.id} title={<span className="row"><Pic src={p.cover} className="avatar" icon="ic_journey_chats_32" />{p.name}</span>}>{p.description && <p className="muted" style={{ marginBottom: 12 }}>{p.description}</p>}
          <div className="grid">{chats.map((c) => <button key={c.chat.id} className="tile" onClick={() => setOpen(c)}><Pic src={c.chat.cover ?? c.chat.previewFirstFrame} icon="ic_journey_chats_32" />{c.progress.some((x) => x.completed) && <span className="mark"><Icon name="ic_tick_in_green_circle_32" /></span>}<div className="cap">{c.chat.title}</div></button>)}</div></Section>)}</>}
      {open && <Sheet title={open.chat.title} onClose={() => setOpen(null)}><p className="muted">{t('screen.settings.change.difficulty')}</p><div className="list">{DIFFICULTIES.map((d) => { const p = open.progress.find((x) => x.level === d); return (
        <button key={d} className="item" onClick={() => navigate(`/chat/${open.chat.id}/${d}`)}><Icon name={d === 'GUIDED_SPEAKING' ? 'ic_journey_guided_speaking_32' : 'ic_journey_chats_32'} /><span className="grow strong">{levelName(d)}</span>{p && <span style={{ color: scoreColor(p.quality) }}>{Math.round(p.quality)}%{p.completed ? ' ✓' : ''}</span>}</button>); })}</div></Sheet>}
    </Page>);
}
