/** Word and grammar exercises. Port of WordsPracticeInteractor and its adapters. */
import type { Exercise, ExerciseOption, GrammarExercise, GrammarNext, PracticeStats, WordsKind } from '@lola/data';
import { effect, heardWords, transcribe, warmUp } from '@lola/speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { END_OF_SPEECH_MS, phraseTimeout, settings, updateSettings } from '../settings.ts';
import { cheer, Mic, oops, useSpeaking } from '../speaking.tsx';
import { Bar, Confirm, Icon, Loading, Page, Ring, SayButton, sayText, scoreColor, Sheet, useLoad, usePracticeTime, useStopSound } from '../ui.tsx';
import { GrammarLink, grammarPath } from './grammar.tsx';
import { useJourneyItem } from './journey.tsx';

const NEXT_DELAY = 1200;
type Answer = (correct: boolean) => void;
const shuffle = <T,>(list: T[]): T[] => list.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

/** Runs through exercises; a right answer goes on by itself, after a wrong one the learner presses Continue. */
function Runner<T>({ items, repeatFrom, title, right, render, save, solution, onDone, onClose }: {
  items: T[]; repeatFrom?: number; title: string; right?: React.ReactNode; render: (item: T, answer: Answer, answered: boolean | null) => React.ReactNode;
  save: (item: T, correct: boolean) => Promise<void>; solution: (item: T) => React.ReactNode; onDone: (correct: number) => void; onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const correct = useRef(0), timer = useRef(0), locked = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { scrollTo(0, 0); }, [index]);
  const next = () => {
    clearTimeout(timer.current); locked.current = false;
    if (index + 1 >= items.length) { onDone(correct.current); return; }
    setAnswered(null); setIndex(index + 1);
    if (index + 1 === repeatFrom) setRepeat(true);
  };
  const answer: Answer = (ok) => {
    if (locked.current) return;
    locked.current = true;
    setAnswered(ok);
    save(items[index]!, ok).catch(console.error);
    if (ok) { correct.current++; cheer(); timer.current = window.setTimeout(next, NEXT_DELAY); } else oops();
  };
  return (
    <Page fill back={() => setLeaving(true)} title={title} right={<>{right}<span className="muted">{index + 1}/{items.length}</span></>}>
      <Bar value={(index + (answered === null ? 0 : 1)) / items.length} />
      <div className="col grow" style={{ padding: '24px 0', gap: 20 }} key={index}>{!repeat && render(items[index]!, answer, answered)}</div>
      <div className="bottom" style={{ minHeight: 84 }}>
        {answered === false && <><div className="verdict wrong" role="status"><b>{t('screen.unspeakable.modes.answer.incorrect')}</b><p className="small">{t('screen.unspeakable.modes.answer.correct.answer')}</p><p className="strong">{solution(items[index]!)}</p></div>
          <button className="btn block" autoFocus onClick={next}>{t('common.continue')}</button></>}
        {answered === true && <div className="verdict right strong" role="status">{t('screen.unspeakable.modes.answer.bravo')}</div>}
      </div>
      {leaving && <Confirm danger title={t('screen.practice.modal.exit.title')} yes={t('screen.practice.modal.exit.button.close')} onYes={onClose} onClose={() => setLeaving(false)} />}
      {repeat && <Sheet title={t('screen.unspeakable.spaced.repetition.title')} onClose={() => setRepeat(false)}><p className="muted">{t('screen.unspeakable.spaced.repetition.subtitle')}</p><button className="btn block" onClick={() => setRepeat(false)}>{t('screen.unspeakable.spaced.repetition.start')}</button></Sheet>}
    </Page>);
}

function Choice({ options, label, isRight, onAnswer }: { options: ExerciseOption[]; label: (o: ExerciseOption) => string; isRight: (o: ExerciseOption) => boolean; onAnswer: Answer }) {
  const [picked, setPicked] = useState<ExerciseOption | null>(null);
  return <div className="options">{options.map((o) => (
    <button key={o.id} disabled={!!picked} className={`option${picked && isRight(o) ? ' right' : picked === o ? ' wrong' : ''}`} onClick={() => { setPicked(o); onAnswer(isRight(o)); }}>{label(o)}</button>))}</div>;
}
/** Builds a sentence from its words. */
function Puzzle({ e, onAnswer, answered }: { e: Exercise; onAnswer: Answer; answered: boolean | null }) {
  const [line, setLine] = useState<ExerciseOption[]>([]);
  const target = e.sentence!.replace(/[!-&(-/:-@[-`{-~]/g, '').toLowerCase();
  return (
    <>
      <div className="tokens answer-line">{line.map((o) => <button key={o.id} className="token" disabled={answered !== null} onClick={() => setLine(line.filter((x) => x !== o))}>{o.word}</button>)}</div>
      <div className="tokens">{e.options.map((o) => <button key={o.id} className={`token${line.includes(o) ? ' used' : ''}`} disabled={answered !== null} onClick={() => setLine([...line, o])}>{o.word}</button>)}</div>
      {answered === null && <button className="btn block" style={{ marginTop: 'auto' }} disabled={line.length !== e.options.length} onClick={() => onAnswer(line.map((o) => o.word).join(' ').toLowerCase() === target)}>{t('common.check')}</button>}
    </>);
}
function Pairs({ e, onAnswer }: { e: Exercise; onAnswer: Answer }) {
  const meanings = useMemo(() => shuffle(e.options), [e]);
  const [left, setLeft] = useState<number | null>(null), [right, setRight] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]), [wrong, setWrong] = useState(false);
  const mistakes = useRef(0);
  const pick = (l: number | null, r: number | null) => {
    setLeft(l); setRight(r);
    if (l === null || r === null) return;
    if (l === r) {
      const all = [...done, l]; setDone(all); setLeft(null); setRight(null); 
      if (all.length === e.options.length) onAnswer(mistakes.current === 0);
    } else { mistakes.current++; setWrong(true); setTimeout(() => { setWrong(false); setLeft(null); setRight(null); }, 600); }
  };
  const cls = (id: number, on: boolean) => `option small${done.includes(id) ? ' right' : on ? (wrong ? ' wrong' : ' picked') : ''}`;
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div className="options grow">{e.options.map((o) => <button key={o.id} className={cls(o.id, left === o.id)} disabled={done.includes(o.id) || wrong} onClick={() => { void sayText(o.word); pick(o.id, right); }}>{o.word}</button>)}</div>
      <div className="options grow">{meanings.map((o) => <button key={o.id} className={cls(o.id, right === o.id)} disabled={done.includes(o.id) || wrong} onClick={() => pick(left, o.id)}>{o.meaning}</button>)}</div>
    </div>);
}
/** Reading a sentence aloud. All words must be heard; the learner can try again or go on. */
function ReadSpeak({ e, onAnswer, answered }: { e: Exercise; onAnswer: Answer; answered: boolean | null }) {
  const words = e.sentence!.split(/\s+/).filter(Boolean);
  const [heard, setHeard] = useState<boolean[] | null>(null);
  const tries = useRef(0);
  const speaking = useSpeaking(async (pcm) => {
    const found = heardWords(await transcribe(pcm), e.sentence!);
    setHeard(found); tries.current++;
    if (found.every(Boolean)) onAnswer(true);
  });
  return (
    <>
      <p className="phrase center">{words.map((w, i) => <span key={i} className={heard ? (heard[i] ? 'good' : 'bad') : ''}>{w} </span>)}</p>
      {e.meaning && <p className="muted center">{e.meaning}</p>}
      <div className="center"><SayButton text={e.sentence!} size={32} /></div>
      <div style={{ marginTop: 'auto' }}><Mic speaking={speaking} disabled={answered !== null} options={{ maxMs: phraseTimeout(e.sentence!), endOfSpeechMs: END_OF_SPEECH_MS }} />
        {answered === null && heard && !heard.every(Boolean) && speaking.state === 'idle' && <button className="btn text block" onClick={() => onAnswer(false)}>{t('common.skip')}</button>}</div>
    </>);
}

const TITLES: Record<Exercise['type'], () => string> = {
  TRANSLATE_SINGLE_CHOICE: () => t('screen.unspeakable.modes.answer.meaning'), LISTEN_SINGLE_CHOICE: () => t('screen.unspeakable.modes.listen.single.choice.title'), FILL_IN_BLANKS: () => t('screen.unspeakable.modes.fill.in.blanks.title'),
  TRANSLATE_PAIRS: () => t('screen.unspeakable.modes.translate.pairs.title'), TRANSLATE_PUZZLE: () => t('screen.unspeakable.modes.translate.puzzle.title'), LISTEN_PUZZLE: () => t('screen.unspeakable.modes.listen.puzzle.title'), READ_SPEAK: () => t('words.practice.header.read.and.speak'),
};
function WordExercise({ e, onAnswer, answered }: { e: Exercise; onAnswer: Answer; answered: boolean | null }) {
  const listen = e.type.startsWith('LISTEN') ? (e.sentence ?? e.word!) : null;
  useEffect(() => { if (listen) void sayText(listen); }, [listen]);
  return (
    <>
      <p className="muted strong">{TITLES[e.type]()}</p>
      {listen && <div className="center"><SayButton text={listen} size={56} /><SayButton text={listen} slow size={36} label={t('video.hint.slow.down')} /></div>}
      {e.type === 'TRANSLATE_SINGLE_CHOICE' && <><div className="row"><h1>{e.word}</h1><SayButton text={e.word!} audio={e.audio} /></div><Choice options={e.options} label={(o) => o.meaning ?? ''} isRight={(o) => o.id === e.wordId} onAnswer={onAnswer} /></>}
      {e.type === 'LISTEN_SINGLE_CHOICE' && <Choice options={e.options} label={(o) => o.word} isRight={(o) => o.id === e.wordId} onAnswer={onAnswer} />}
      {e.type === 'FILL_IN_BLANKS' && <><p className="phrase">{e.sentence!.replaceAll('***', '_____')}</p>{e.meaning && <p className="muted">{e.meaning}</p>}<Choice options={e.options} label={(o) => o.word} isRight={(o) => o.id === e.wordId} onAnswer={onAnswer} /></>}
      {e.type === 'TRANSLATE_PAIRS' && <Pairs e={e} onAnswer={onAnswer} />}
      {e.type.endsWith('PUZZLE') && <>{e.type === 'TRANSLATE_PUZZLE' && <p className="phrase">{e.meaning}</p>}<Puzzle e={e} onAnswer={onAnswer} answered={answered} /></>}
      {e.type === 'READ_SPEAK' && <ReadSpeak e={e} onAnswer={onAnswer} answered={answered} />}
    </>);
}

export function WordsPracticePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const journey = useJourneyItem();
  usePracticeTime(); useStopSound();
  const { data, error } = useLoad(async () => {
    const ids = params.get('words')?.split(',').map(Number);
    const p = journey.id ? await backend.words.getJourneyWordsPracticeData(journey.id, params.get('type') ?? 'WORDS')
      : await backend.words.startWordsPractice(ids ? { words: ids } : { kind: params.get('kind') as WordsKind, packId: Number(params.get('pack')) || null });
    const usable = (list: Exercise[]) => list.filter((e) => !(settings().speakingOff && e.type === 'READ_SPEAK'));
    const items = usable(p.items), repeat = usable(p.repeat);
    if ([...items, ...repeat].some((e) => e.type === 'READ_SPEAK')) void warmUp.speech().catch(console.error);
    return { all: [...items, ...repeat], repeatFrom: repeat.length && items.length ? items.length : undefined };
  }, []);
  const [result, setResult] = useState<{ correct: number; stats: PracticeStats } | null>(null);
  const leave = () => (journey.id ? navigate('/journey', { replace: true }) : navigate(-1));
  // nothing to review yet: the Journey must not stop here
  useEffect(() => { if (data?.all.length === 0 && journey.id) void journey.complete(); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Page back title={t('content.kind.review.words')}><Loading error={error} /></Page>;
  if (!data.all.length) return <Page fill back={leave} title={t('content.kind.review.words')}><p className="muted center" style={{ margin: 'auto' }}>{t('screen.unspeakable.list.inProgress.empty.title')}</p><div className="bottom"><button className="btn block" onClick={leave}>{t('common.continue')}</button></div></Page>;
  if (result) return <WordsReward correct={result.correct} total={data.all.length} stats={result.stats} onClose={leave} />;
  return (
    <Runner items={data.all} repeatFrom={data.repeatFrom} title={t('screen.words.header')} onClose={leave}
      right={data.all.some((e) => e.type === 'READ_SPEAK') && <button className="link small" onClick={() => { updateSettings({ speakingOff: true }); location.reload(); }}>{t('words.practice.speak.mode.skip.button')}</button>}
      render={(e, answer, answered) => <WordExercise e={e} onAnswer={answer} answered={answered} />}
      solution={(e) => (e.type === 'TRANSLATE_SINGLE_CHOICE' ? e.meaning : e.type === 'TRANSLATE_PAIRS' ? '' : e.sentence2 ?? e.word)}
      save={(e, ok) => backend.words.saveWordsPracticeResult({ wordId: e.wordId, trainTotal: 1, mistakeTotal: ok ? 0 : 1 })}
      onDone={(correct) => void (async () => {
        await journey.complete();
        setResult({ correct, stats: await backend.words.getPracticeStatistics([...new Set(data.all.map((e) => e.wordId))]) });
      })()} />);
}
function WordsReward({ correct, total, stats, onClose }: { correct: number; total: number; stats: PracticeStats; onClose: () => void }) {
  useEffect(() => { effect('success.mp3'); }, []);
  return (
    <Page fill title={t('screen.congratulations.header.label')}>
      <div className="col center" style={{ alignItems: 'center', padding: '24px 0' }}><Ring value={correct / total} size={140} color={scoreColor(correct / total * 100)} /><p className="muted">{correct}/{total} {t('screen.reward.practice.correct')}</p>
        <div className="row" style={{ width: '100%' }}><div className="card grow"><h1>{stats.inProgressTotal}</h1><p className="muted">{t('screen.words.progress.amount.inProgress')}</p></div><div className="card grow"><h1>{stats.learnedTotal}</h1><p className="muted">{t('screen.words.progress.amount.learned')}</p></div></div></div>
      <div className="list">{[...stats.completed, ...stats.inProgress].map((w) => <div className="item" key={w.id}><span className="grow"><b>{w.word}</b><br /><span className="muted small">{w.meaning}</span></span>{w.completed ? <Icon name="ic_green_tick_in_circle_24" /> : <span style={{ width: 70 }}><Bar value={Math.max(0, w.trainTotal - w.mistakeTotal) / 8} color="var(--words)" /></span>}</div>)}</div>
      <div className="bottom"><button className="btn block" onClick={onClose}>{t('common.continue')}</button></div>
    </Page>);
}

export function GrammarPracticePage() {
  const { programId, id } = useParams();
  const navigate = useNavigate();
  usePracticeTime(); useStopSound();
  const { data, error } = useLoad(async () => {
    await backend.grammar.postGrammarHistory(Number(programId), Number(id), 'TOPIC');
    return backend.grammar.getGrammarTopic(Number(id), Number(programId));
  }, [programId, id]);
  const [correct, setCorrect] = useState<number | null>(null);
  if (!data) return <Page back title={t('grammar.kind.exercises')}><Loading error={error} /></Page>;
  if (correct !== null) return <GrammarReward quality={Math.round(correct / data.items.length * 100)} next={data.next} programId={Number(programId)} />;
  if (!data.items.length) return <Page back title={data.name}><p className="muted">{t('web.empty')}</p></Page>;
  return (
    <Runner<GrammarExercise> items={data.items} title={data.name} right={data.theoryId && <GrammarLink to={`/grammar/theory/${programId}/${data.theoryId}?look=1`} />} onClose={() => navigate('/grammar')}
      render={(e, answer) => <><p className="muted strong">{t('screen.unspeakable.modes.fill.in.blanks.title')}</p><p className="phrase">{e.sentence.replaceAll('***', '_____')}</p><Blank e={e} onAnswer={answer} /></>}
      solution={(e) => e.sentence.replaceAll('***', e.correct)} save={(e, ok) => backend.grammar.postGrammarTopicProgress(e.id, 1, ok ? 0 : 1)} onDone={setCorrect} />);
}
function Blank({ e, onAnswer }: { e: GrammarExercise; onAnswer: Answer }) {
  const options = useMemo(() => e.options.map((word, id) => ({ id, word, meaning: null })), [e]);
  return <Choice options={options} label={(o) => o.word} isRight={(o) => o.word === e.correct} onAnswer={onAnswer} />;
}
export function GrammarReward({ quality, next, programId }: { quality: number; next: GrammarNext | null; programId: number }) {
  const navigate = useNavigate();
  useEffect(() => { effect('success.mp3'); }, []);
  return (
    <Page fill title={t('screen.congratulations.header.label')}><div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Ring value={quality / 100} size={160} color={scoreColor(quality)} />{quality >= 50 && <h2>{t('screen.unspeakable.modes.answer.bravo')}</h2>}</div>
      <div className="bottom">{next && <button className="btn block" onClick={() => navigate(grammarPath(next.programId ?? programId, next), { replace: true })}>{t('common.continue')}</button>}
        <button className="btn second block" onClick={() => navigate('/grammar', { replace: true })}>{t('screen.grammar.header')}</button></div></Page>);
}
