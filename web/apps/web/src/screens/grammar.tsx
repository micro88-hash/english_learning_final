/** The Grammar tab: programs by level, theory and speaking tasks. */
import type { GrammarKind, GrammarNext, GrammarProgramItem } from '@lola/data';
import { heardWords, transcribe, warmUp } from '@lola/speech';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { phraseTimeout, settings, updateSettings } from '../settings.ts';
import { cheer, Mic, useSpeaking } from '../speaking.tsx';
import { Bar, Icon, Loading, Page, SayButton, useLoad, usePracticeTime, useStopSound } from '../ui.tsx';
import { GrammarReward } from './words-practice.tsx';

export const grammarPath = (programId: number, x: { type: GrammarKind; exerciseId: number }) => `/grammar/${x.type.toLowerCase()}/${programId}/${x.exerciseId}`;
export const GrammarLink = ({ to }: { to: string }) => <Link className="icon-btn" to={to} aria-label={t('grammar.kind.theory')}><Icon name="ic_tips_icon" /></Link>;
const KIND: Record<GrammarKind, { icon: string; label: () => string }> = {
  THEORY: { icon: 'ic_tips_icon', label: () => t('grammar.kind.theory') }, TOPIC: { icon: 'ic_training_icon', label: () => t('grammar.kind.exercises') }, SPEAKING: { icon: 'ic_nav_speak', label: () => t('grammar.kind.speaking') },
};

export function GrammarPage() {
  const { data, error } = useLoad(() => backend.grammar.getGrammarProgramAll(), []);
  const [level, setLevel] = useState<number | null>(settings().grammarLevel || null);
  const [open, setOpen] = useState<number | null>(null);
  const shown = data && (data.levels.find((l) => l.id === (level ?? data.lastLevel)) ?? data.levels[0]);
  useEffect(() => { if (data) setOpen(data.lastProgram ?? data.levels.flatMap((l) => l.programs).find((p) => p.completed < p.steps.length)?.id ?? null); }, [data]);
  if (!shown) return <Page title={t('screen.grammar.header')}><Loading error={error} /></Page>;
  return (
    <Page title={t('screen.grammar.header')}>
      <div className="chips">{data!.levels.map((l) => <button key={l.id} className={`chip${l === shown ? ' on' : ''}`} onClick={() => { setLevel(l.id); updateSettings({ grammarLevel: l.id }); }}>{l.name}</button>)}</div>
      <div style={{ margin: '12px 0 16px' }}><Bar value={shown.total ? shown.completed / shown.total : 0} /></div>
      <div className="list">{shown.programs.map((p) => <Program key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} />)}</div>
    </Page>);
}
function Program({ p, open, onToggle }: { p: GrammarProgramItem; open: boolean; onToggle: () => void }) {
  const done = p.completed === p.steps.length && p.steps.length > 0;
  return (
    <div className="card" style={{ padding: 0 }}>
      <button className="row" style={{ width: '100%', padding: 16 }} aria-expanded={open} onClick={onToggle}><span className="grow strong">{p.name}</span>{done ? <Icon name="ic_green_tick_in_circle_24" /> : <span className="muted small">{p.completed}/{p.steps.length}</span>}
        <Icon name="ic_chevron_collapse" size={20} style={{ transform: open ? undefined : 'rotate(-90deg)' }} /></button>
      {open && <div className="list" style={{ padding: '0 10px 10px' }}>{p.steps.map((s) => (
        <Link key={`${s.type}${s.exerciseId}`} className="item" style={{ background: 'var(--card2)' }} to={grammarPath(p.id, s)}><Icon name={KIND[s.type].icon} /><span className="grow">{KIND[s.type].label()}</span>{s.completed ? <Icon name="ic_green_tick_in_circle_24" /> : s.started ? <Icon name="ic_grey_dot_8" size={10} /> : null}</Link>))}</div>}
    </div>);
}

export function TheoryPage() {
  const { programId, id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const look = params.has('look'); // opened from an exercise, to look something up
  const { data, error } = useLoad(async () => {
    if (!look) await backend.grammar.postGrammarHistory(Number(programId), Number(id), 'THEORY');
    return backend.grammar.getGrammarTheory(Number(id), Number(programId));
  }, [programId, id]);
  const [height, setHeight] = useState(600);
  const frame = useRef<HTMLIFrameElement>(null);
  const done = async () => { if (!look) await backend.grammar.postGrammarTheoryProgress(Number(id)); if (look) navigate(-1); else if (data?.next) navigate(grammarPath(data.next.programId, data.next), { replace: true }); else navigate('/grammar'); };
  return (
    <Page fill back title={data?.name ?? t('grammar.kind.theory')}>
      {!data ? <Loading error={error} /> : <>
        {/* the page is a document of its own; without scripts it cannot do anything but be read */}
        <iframe ref={frame} className="theory" sandbox="allow-same-origin" title={data.name} style={{ height }} srcDoc={data.html}
          onLoad={() => { const d = frame.current?.contentDocument; if (!d) return; const fit = () => setHeight(Math.max(200, d.documentElement.scrollHeight)); setHeight(200); requestAnimationFrame(fit); new ResizeObserver(fit).observe(d.body); }} />
        <div className="bottom"><button className="btn block" onClick={() => void done()}>{look ? t('common.back') : t('common.continue')}</button></div></>}
    </Page>);
}

/** Port of GrammarSpeakingInteractor: say the finished sentence. */
export function GrammarSpeakingPage() {
  const { programId, id } = useParams();
  const navigate = useNavigate();
  usePracticeTime(); useStopSound();
  const { data, error } = useLoad(async () => {
    await backend.grammar.postGrammarHistory(Number(programId), Number(id), 'SPEAKING');
    return backend.grammar.getGrammarSpeaking(Number(id), Number(programId));
  }, [programId, id]);
  const [index, setIndex] = useState(0);
  const [said, setSaid] = useState<{ text: string; heard: boolean[]; right: boolean } | null>(null);
  const [show, setShow] = useState(false);
  const [finished, setFinished] = useState<GrammarNext | null | undefined>();
  const scores = useRef<number[]>([]);
  useEffect(() => { void warmUp.speech().catch(console.error); }, []);
  const task = data?.tasks[index];
  const speaking = useSpeaking(async (pcm) => {
    const text = await transcribe(pcm), heard = heardWords(text, task!.answer), right = heard.every(Boolean);
    const quality = Math.round(heard.filter(Boolean).length / heard.length * 100);
    setSaid({ text, heard, right }); scores.current[index] = quality;
    await backend.grammar.postGrammarSpeakingProgress(task!.id, text, quality);
    if (right) cheer();
  });
  if (!data) return <Page back title={t('grammar.kind.speaking')}><Loading error={error} /></Page>;
  if (finished !== undefined) return <GrammarReward programId={Number(programId)} next={finished} quality={Math.round(scores.current.reduce((a, b) => a + b, 0) / Math.max(1, data.tasks.length))} />;
  if (!task) return <Page back title={data.name}><p className="muted">{t('web.empty')}</p></Page>;
  const next = () => { setSaid(null); setShow(false); if (index + 1 < data.tasks.length) setIndex(index + 1); else setFinished(data.next); };
  return (
    <Page fill back={() => navigate('/grammar')} title={data.name} right={<>{data.theoryId && <GrammarLink to={`/grammar/theory/${programId}/${data.theoryId}?look=1`} />}<span className="muted">{index + 1}/{data.tasks.length}</span></>}>
      <Bar value={index / data.tasks.length} />
      <div className="col center" style={{ margin: 'auto', gap: 20, alignItems: 'center' }} key={task.id}>
        <p className="muted">{task.instruction}</p><p className="phrase">{task.show}</p>
        {(said || show) && <div className="card col" style={{ alignItems: 'center' }}><p className="phrase" style={{ fontSize: 20 }}>{task.answer.split(/\s+/).map((w, i) => <span key={i} className={said ? (said.heard[i] ? 'good' : 'bad') : ''}>{w} </span>)}</p><SayButton text={task.answer} />{said && !said.right && <p className="small muted">“{said.text}”</p>}</div>}
      </div>
      <div className="bottom"><Mic speaking={speaking} options={{ maxMs: phraseTimeout(task.answer) + 3000, endOfSpeechMs: 2000 }} />
        <div className="row">{!said && !show && <button className="btn second grow" onClick={() => setShow(true)}>{t('chats.conversation.free.speaking.hint.answer')}</button>}
          {(said || show) && <button className={`btn grow${said?.right ? '' : ' second'}`} onClick={next}>{t('screen.practice.guide.control.next')}</button>}</div></div>
    </Page>);
}
