/** "Test your English" and the level check. Ports of LanguageTestInteractor and LevelCheckSession. */
import type { LanguageTestResultRow, LevelCheckResultRow } from '@lola/data';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { backend } from '../backend.ts';
import { language, t } from '../i18n.ts';
import { cheer } from '../speaking.tsx';
import { Bar, Icon, levelName, Loading, Page, Pic, Ring, toast, useLoad } from '../ui.tsx';

const shuffled = (n: number) => Array.from({ length: n }, (_, i) => [Math.random(), i] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const Middle = ({ children }: { children: ReactNode }) => <div className="center col" style={{ margin: 'auto', alignItems: 'center', gap: 18 }}>{children}</div>;

// ------------------------------------------------------------------ language test
interface VocabWord { id: number; title: string }
interface GrammarQuestion { id: number; question: string; options: { id: string; text: string; emoji: string | null }[]; correct_answer: string }
interface LexOption { id: number; word: string | null; image: string | null; is_correct: boolean | null; correct_position: number | null }
interface LexQuestion { id: number; type: string; title: string; localized_title?: Record<string, string>; image: string | null; images: string[] | null; word: string | null; options: LexOption[] | null; is_positive: boolean | null }

/** Vocabulary size and the next milestone, from the first six known words, the hard ones first. */
function vocabularySize(known: [advanced: number, intermediate: number, beginner: number]): [number, number] | null {
  if (known[0] + known[1] + known[2] < 2) return null;
  const a = Math.min(6, known[0]), i = Math.min(6 - a, known[1]), b = Math.min(6 - a - i, known[2]);
  if (a === 6) return [6000, 6250];
  if (a >= 4) return [5000, 5250];
  if (a >= 2) return [4000, 4250];
  if (a === 1 || i >= 4) return [3500, 3750];
  if (i >= 2) return [2500, 2750];
  if (i === 1 || b >= 4) return [1500, 1600];
  return b >= 2 ? [500, 600] : null;
}
const grammarLevel = (correct: number): [string, string] => (correct <= 4 ? ['A1', 'A2'] : correct <= 6 ? ['A2', 'B1'] : correct === 7 ? ['B1', 'B2'] : correct <= 10 ? ['B2', 'C1'] : ['C1', 'C1+']);
const betterThan = (score: number) => (score < 40 ? 97 : score < 60 ? 89 : score < 70 ? 79 : score <= 120 ? 69 : null);

type Step = 'words' | 'wordsResult' | 'grammarStart' | 'grammar' | 'grammarResult' | 'lexStart' | 'lex' | 'lexResult';
export function LanguageTest({ onDone }: { onDone: () => void }) {
  const { data, error } = useLoad(async () => {
    const [v, g, l] = await Promise.all(['vocab_test', 'grammar_test', 'lex_test'].map((n) => backend.misc.getAssetJson(`language_test/${n}.json`)));
    return { words: v as Record<'beginner' | 'intermediate' | 'advanced', VocabWord[]>, grammar: (g as { grammar_test: GrammarQuestion[] }).grammar_test, lex: (l as { data: LexQuestion[] }).data };
  }, []);
  const [step, setStep] = useState<Step>('words');
  const [index, setIndex] = useState(0);
  const [known, setKnown] = useState<Set<number>>(new Set());
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [row, setRow] = useState<LanguageTestResultRow | null>(null);
  useEffect(() => { scrollTo(0, 0); }, [step, index]);
  const started = useRef(Date.now()), partStarted = useRef(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { if (step !== 'lex') return undefined; const timer = setInterval(() => setSeconds(Math.floor((Date.now() - partStarted.current) / 1000)), 250); return () => clearInterval(timer); }, [step]);
  const save = async (change: Partial<LanguageTestResultRow>) => {
    const next: LanguageTestResultRow = { id: 0, startedAt: started.current, vocabKnownWords: 0, vocabTotalWords: 0, vocabEstimate: null, vocabNextMilestone: null, vocabAnswers: null, grammarStatus: 'not_taken', grammarCorrect: null, grammarTotal: null, grammarLevel: null, grammarNextLevel: null, grammarAnswers: null, lexStatus: 'not_taken', lexCorrect: null, lexTotal: null, lexQuality: null, lexSeconds: null, lexBetterThan: null, lexAnswers: null, ...row, ...change, updatedAt: Date.now() };
    const id = await backend.misc.saveLanguageTest(next);
    setRow({ ...next, id: next.id || id });
  };
  if (!data) return <Page back={onDone}><Loading error={error} /></Page>;
  const go = (s: Step) => { setStep(s); setIndex(0); setAnswers({}); setPicked(null); if (s === 'lex') { partStarted.current = Date.now(); setSeconds(0); } };
  const pages = [['beginner', 'words.test.select.screen.subtitle.beginner'], ['intermediate', 'words.test.select.screen.subtitle.intermediate'], ['advanced', 'words.test.select.screen.subtitle.advanced']] as const;
  const button = (text: string, next: () => void, skip?: () => void) => <div className="bottom"><button className="btn block" onClick={next}>{text}</button>{skip && <button className="btn text block" onClick={skip}>{t('common.skip')}</button>}</div>;

  if (step === 'words') {
    const [key, title] = pages[index]!;
    const next = async () => {
      if (index < 2) { setIndex(index + 1); return; }
      const count = (k: typeof pages[number][0]) => data.words[k].filter((w) => known.has(w.id)).length;
      const size = vocabularySize([count('advanced'), count('intermediate'), count('beginner')]), all = pages.flatMap(([k]) => data.words[k]);
      await save({ vocabKnownWords: known.size, vocabTotalWords: all.length, vocabEstimate: size?.[0] ?? null, vocabNextMilestone: size?.[1] ?? null, vocabAnswers: JSON.stringify(all.map((w) => ({ word: w.id, know: known.has(w.id) }))) });
      go(size ? 'wordsResult' : 'grammarStart');
    };
    return (
      <Page fill back={onDone} title={t('words.test.select.screen.title')}><Bar value={(index + 1) / 3} /><p className="muted" style={{ margin: '16px 0' }}>{t(title)}</p>
        <div className="tokens">{data.words[key].map((w) => <button key={w.id} className={`chip${known.has(w.id) ? ' on' : ''}`} aria-pressed={known.has(w.id)} style={{ fontSize: 17, padding: '12px 20px' }} onClick={() => setKnown((x) => { const n = new Set(x); if (!n.delete(w.id)) n.add(w.id); return n; })}>{w.title}</button>)}</div>
        {button(t('common.continue'), () => void next())}</Page>);
  }
  if (step === 'wordsResult') return <Page fill back={onDone} title={t('words.test.result.header')}><Middle><p className="muted">{t('words.test.result.estimated.count')}</p><h1 style={{ fontSize: 64, color: 'var(--brand)' }}>{row?.vocabEstimate}</h1><p className="muted">{t('words.test.result.future.count').replace('\n', ' ')}: {row?.vocabNextMilestone}</p></Middle>{button(t('common.continue'), () => go('grammarStart'))}</Page>;
  if (step === 'grammarStart') return <Page fill back={onDone}><Middle><Icon name="ic_journey_star" size={72} /><h1>{t('onboarding.grammar.test.entrance.title')}</h1><p className="muted">{t('onboarding.grammar.test.entrance.subtitle')}</p></Middle>{button(t('personalizing.button.start'), () => go('grammar'), async () => { await save({ grammarStatus: 'skipped' }); go('lexStart'); })}</Page>;
  if (step === 'lexStart') return <Page fill back={onDone}><Middle><Icon name="ic_stopwatch_32" size={72} /><h1>{t('onboarding.lexical.test.entrance.title')}</h1><p className="muted">{t('onboarding.lexical.test.entrance.subtitle')}</p></Middle>{button(t('personalizing.button.start'), () => go('lex'), async () => { await save({ lexStatus: 'skipped' }); onDone(); })}</Page>;
  if (step === 'grammarResult') return <Page fill back={onDone} title={t('onboarding.vocabulary.test.grammar.result.header.title')}><Middle><p className="muted">{t('onboarding.vocabulary.test.grammar.result.now.title')}</p><h1 style={{ fontSize: 72, color: 'var(--brand)' }}>{row?.grammarLevel}</h1><p className="muted">{row?.grammarCorrect}/{row?.grammarTotal} · {t('words.test.result.future.count').replace('\n', ' ')}: {row?.grammarNextLevel}</p></Middle>{button(t('common.continue'), () => go('lexStart'))}</Page>;
  if (step === 'lexResult') return <Page fill back={onDone} title={t('onboarding.lexical.test.result.title')}><Middle><Ring value={(row?.lexQuality ?? 0) / 100} size={150} /><p className="muted">{row?.lexSeconds} s</p>{row?.lexBetterThan && <h2>{t('onboarding.lexical.test.result.subtitle', `${row.lexBetterThan}%`)}</h2>}</Middle>{button(t('common.continue'), onDone)}</Page>;

  const answered = (id: number, ok: boolean, pick: string, count: number, end: (all: Record<number, boolean>) => Promise<void>) => {
    if (picked !== null) return;
    setPicked(pick);
    const all = { ...answers, [id]: ok };
    setAnswers(all);
    setTimeout(() => { setPicked(null); if (index + 1 < count) setIndex(index + 1); else void end(all); }, step === 'lex' ? 350 : 800);
  };
  if (step === 'grammar') {
    const q = data.grammar[index]!;
    const end = async (all: Record<number, boolean>) => { const n = Object.values(all).filter(Boolean).length, [a, b] = grammarLevel(n); await save({ grammarStatus: 'completed', grammarCorrect: n, grammarTotal: data.grammar.length, grammarLevel: a, grammarNextLevel: b, grammarAnswers: JSON.stringify(all) }); go('grammarResult'); };
    const pictures = q.options.some((o) => o.emoji);
    return (
      <Page fill back={async () => { await save({ grammarStatus: 'skipped' }); go('lexStart'); }} title={t('onboarding.grammar.test.entrance.title')} right={<span className="muted">{index + 1}/{data.grammar.length}</span>}><Bar value={index / data.grammar.length} />
        <Middle key={q.id}><p className="phrase">{q.question}</p><div className={pictures ? 'grid' : 'options'} style={{ width: '100%', gridTemplateColumns: pictures ? '1fr 1fr' : undefined }}>{q.options.map((o) => <button key={o.id} disabled={picked !== null} className={`option center${picked && o.id === q.correct_answer ? ' right' : picked === o.id ? ' wrong' : ''}`} onClick={() => answered(q.id, o.id === q.correct_answer, o.id, data.grammar.length, end)}>{o.emoji ? <Pic src={o.emoji} style={{ aspectRatio: '1.4', borderRadius: 12, background: 'none' }} icon="" /> : o.text}</button>)}</div></Middle></Page>);
  }
  const q = data.lex[index]!;
  const end = async (all: Record<number, boolean>) => {
    const time = Math.max(1, Math.round((Date.now() - partStarted.current) / 1000)), n = Object.values(all).filter(Boolean).length, accuracy = n / data.lex.length;
    await save({ lexStatus: 'completed', lexCorrect: n, lexTotal: data.lex.length, lexQuality: Math.trunc(accuracy * 100), lexSeconds: time, lexBetterThan: betterThan(time / (accuracy + 0.01)), lexAnswers: JSON.stringify(all) });
    go('lexResult');
  };
  return (
    <Page fill back={async () => { await save({ lexStatus: 'skipped' }); onDone(); }} title={t('onboarding.lexical.test.entrance.title')} right={<span className="muted">{seconds} s · {index + 1}/{data.lex.length}</span>}><Bar value={index / data.lex.length} />
      <Middle key={q.id}><h2>{q.localized_title?.[language()] || q.title}</h2><Lexical q={q} picked={picked} onAnswer={(ok, pick) => answered(q.id, ok, pick, data.lex.length, end)} /></Middle></Page>);
}
function Lexical({ q, picked, onAnswer }: { q: LexQuestion; picked: string | null; onAnswer: (ok: boolean, pick: string) => void }) {
  const [chosen, setChosen] = useState<number[]>([]);
  const image = (src: string, size = 150) => <Pic key={src} src={src} icon="" style={{ width: size, height: size, borderRadius: 20 }} />;
  const cls = (o: string, ok: boolean) => `option center${picked === o ? (ok ? ' right' : ' wrong') : ''}`;
  if (q.type === 'lex_pos_neg') {
    return <><p className="phrase" style={{ fontSize: 34 }}>{q.word}</p><div className="row" style={{ width: '100%' }}>{[true, false].map((positive) => <button key={String(positive)} disabled={picked !== null} className={cls(String(positive), positive === q.is_positive)} onClick={() => onAnswer(positive === q.is_positive, String(positive))}>{t(positive ? 'onboarding.lexical.test.meaning.positive' : 'onboarding.lexical.test.meaning.negative')}</button>)}</div></>;
  }
  if (q.type === 'lex_combine_images_by_word') { // the pictures of the parts of a word, in their order
    const wanted = q.options!.filter((o) => o.correct_position !== null).sort((a, b) => a.correct_position! - b.correct_position!).map((o) => o.id);
    const pick = (id: number) => { const list = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]; setChosen(list); if (list.length === wanted.length) onAnswer(list.every((x, i) => x === wanted[i]), 'done'); };
    return <><p className="phrase" style={{ fontSize: 34 }}>{q.word}</p><div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>{q.options!.map((o) => <button key={o.id} disabled={picked !== null} className={`option center${chosen.includes(o.id) ? (picked ? (chosen[wanted.indexOf(o.id)] === o.id ? ' right' : ' wrong') : ' picked') : ''}`} onClick={() => pick(o.id)}>{image(o.image!, 110)}</button>)}</div></>;
  }
  return <><div className="row">{(q.images ?? [q.image!]).map((x) => image(x))}</div>{q.word && <p className="phrase">{q.word}</p>}
    <div className="options" style={{ width: '100%' }}>{q.options!.map((o) => <button key={o.id} disabled={picked !== null} className={cls(String(o.id), o.is_correct === true)} onClick={() => onAnswer(o.is_correct === true, String(o.id))}>{o.word}</button>)}</div></>;
}
export function LanguageTestPage() {
  const navigate = useNavigate();
  return <LanguageTest onDone={() => navigate(-1)} />;
}

// ------------------------------------------------------------------ level check
interface Question { id: number; type: string; cefr: string; prompt: string; options: string[]; answer: number }
const appLevel = (cefr: string) => (cefr === 'A1' || cefr === 'A2' ? 'BEGINNER' : cefr === 'B1' ? 'INTERMEDIATE' : 'ADVANCED');
function cefrOf(questions: Question[], right: Set<number>): string {
  if (questions.every((q) => right.has(q.id))) return 'C1';
  let level = 'A1';
  for (const tier of ['A1', 'A2', 'B1', 'B2']) {
    const all = questions.filter((q) => q.cefr === tier);
    if (all.filter((q) => right.has(q.id)).length * 2 < all.length) break;
    level = tier;
  }
  return level;
}
const RESULT = { A1: 'level.check.result.a1', A2: 'level.check.result.a2', B1: 'level.check.result.b1', B2: 'level.check.result.b2', C1: 'level.check.result.c1' } as const;

export function LevelCheck({ declared, onDone }: { declared: string | null; onDone: () => void }) {
  const { data, error } = useLoad(async () => backend.misc.getAssetJson('level_check/questions.json') as Promise<{ types: Record<string, string>; questions: Question[] }>, []);
  const [step, setStep] = useState<'start' | 'questions' | 'result'>('start');
  const [index, setIndex] = useState(0), [picked, setPicked] = useState<number | null>(null), [flagged, setFlagged] = useState(false);
  const answers = useRef<{ question: number; answer: number; correct: boolean; flagged: boolean }[]>([]);
  const id = useRef(0), startedAt = useRef(Date.now());
  const [cefr, setCefr] = useState('A1');
  useEffect(() => { scrollTo(0, 0); }, [step, index]);
  const order = useMemo(() => data?.questions.map((q) => shuffled(q.options.length)), [data]);
  const save = async (status: string, level: string | null) => {
    const row: LevelCheckResultRow = { id: id.current, startedAt: startedAt.current, finishedAt: status === 'started' ? null : Date.now(), status, declaredLevel: declared, correct: answers.current.filter((a) => a.correct).length, total: data!.questions.length, cefrLevel: level, appLevel: level && appLevel(level), answers: JSON.stringify(answers.current) };
    const saved = await backend.misc.saveLevelCheck(row);
    id.current ||= saved;
  };
  if (!data) return <Page><Loading error={error} /></Page>;
  if (step === 'start') return (
    <Page fill><Middle><Pic src={null} icon="ic_question_64" size={64} style={{ width: 130, height: 130, borderRadius: '50%' }} /><h1>{t('level.check.confirm')}</h1><p className="muted">{t('level.check.duration')}</p></Middle>
      <div className="bottom"><button className="btn block" onClick={async () => { startedAt.current = Date.now(); await save('started', null); setStep('questions'); }}>{t('personalizing.button.start')}</button><button className="btn text block" onClick={async () => { await save('skipped', null); onDone(); }}>{t('common.skip')}</button></div></Page>);
  if (step === 'result') return (
    <Page fill><Middle><p className="muted">{t('level.check.result.title')}</p><h1 style={{ fontSize: 80, color: 'var(--brand)' }}>{cefr}</h1><h2>{levelName(appLevel(cefr))}</h2><p className="muted">{t(RESULT[cefr as keyof typeof RESULT])}</p></Middle>
      <div className="bottom"><button className="btn block" onClick={onDone}>{t('level.check.start.path')}</button></div></Page>);
  const q = data.questions[index]!;
  const choose = (option: number) => { // -1 = "I don't know"
    if (picked !== null) return;
    setPicked(option);
    const correct = option === q.answer;
    if (correct) cheer();
    answers.current.push({ question: q.id, answer: option, correct, flagged });
    setTimeout(async () => {
      setPicked(null); setFlagged(false);
      if (index + 1 < data.questions.length) { setIndex(index + 1); await save('started', null); return; }
      const level = cefrOf(data.questions, new Set(answers.current.filter((a) => a.correct).map((a) => a.question)));
      await save('completed', level);
      await backend.state.saveUsersLevel(appLevel(level) as 'BEGINNER');
      setCefr(level); setStep('result');
    }, 1000);
  };
  return (
    <Page fill back={async () => { await save('skipped', null); onDone(); }} title={data.types[q.type]} right={<button className="icon-btn" aria-label={t('screen.settings.report.issue')} disabled={flagged} onClick={() => { setFlagged(true); toast(t('level.check.flagged')); }}><Icon name="ic_white_flag_24" color={flagged ? 'var(--brand)' : undefined} /></button>}>
      <Bar value={index / data.questions.length} />
      <Middle key={q.id}><p className="phrase">{q.prompt.replaceAll('___', '_____')}</p><div className="options" style={{ width: '100%' }}>{order![index]!.map((o) => <button key={o} disabled={picked !== null} className={`option${picked !== null && o === q.answer ? ' right' : picked === o ? ' wrong' : ''}`} onClick={() => choose(o)}>{q.options[o]}</button>)}</div></Middle>
      <div className="bottom"><button className="btn text block" disabled={picked !== null} onClick={() => choose(-1)}>{t('level.check.dont.know')}</button></div></Page>);
}
export function LevelCheckPage() {
  const navigate = useNavigate();
  const { data } = useLoad(() => backend.state.englishLevel(), []);
  return data ? <LevelCheck declared={data} onDone={() => navigate(-1)} /> : <Page back><Loading /></Page>;
}
