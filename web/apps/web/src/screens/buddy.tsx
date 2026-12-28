/**
 * Study Buddy: a hands-free practice by ear. On Android a server makes the tasks and it is not available offline;
 * here they come from the learner's words and the phrase packs of their level.
 */
import type { Word } from '@lola/data';
import { heardWords, speechText, stopPlaying, transcribe, warmUp } from '@lola/speech';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { cheer, Mic, oops, useSpeaking } from '../speaking.tsx';
import { Bar, Icon, Loading, Page, Ring, SayButton, sayText, scoreColor, useLoad, usePracticeTime, useStopSound } from '../ui.tsx';

type Task = { kind: 'word'; word: Word } | { kind: 'phrase'; text: string; translation: string };
const some = <T,>(list: T[], n: number): T[] => list.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
const SIMILAR = 0.7; // StudyBuddyConfig.similaritySensitivity

async function makeTasks(): Promise<Task[]> {
  const [mine, level, { packs }] = await Promise.all([backend.words.getWords('IN_PROGRESS', null), backend.state.englishLevel(), backend.speak.getPhrasePacks()]);
  const known = mine.words.length >= 4 ? mine.words : [...mine.words, ...(await backend.words.getWordsToLearn())];
  const pack = some(packs.filter((p) => p.level === level && p.total >= 3), 1)[0] ?? packs[0];
  const phrases = pack ? (await backend.speak.getPhrasesByPack(pack.id)).phrases : [];
  const words = some(known.filter((w) => w.meaning || w.description), 4).map((word): Task => ({ kind: 'word', word }));
  const lines = some(phrases, 4).map((p): Task => ({ kind: 'phrase', text: p.info.text, translation: p.info.translation }));
  return Array.from({ length: 4 }, (_, i) => [words[i], lines[i]]).flat().filter((x) => x !== undefined);
}

export function BuddyPage() {
  const navigate = useNavigate();
  const [round, setRound] = useState(0);
  const { data, error } = useLoad(makeTasks, [round]);
  const [index, setIndex] = useState(-1);
  const [result, setResult] = useState<{ right: boolean; said: string } | null>(null);
  const [hint, setHint] = useState(false);
  const correct = useRef(0), tries = useRef(0), timer = useRef(0);
  usePracticeTime(); useStopSound();
  useEffect(() => { void warmUp.speech().catch(console.error); return () => clearTimeout(timer.current); }, []);
  const task = data?.[index], answer = task?.kind === 'word' ? task.word.word : task?.text ?? '';
  const question = task?.kind === 'word' ? task.word.description || task.word.meaning || '' : answer;
  const speaking = useSpeaking(async (pcm) => {
    const said = await transcribe(pcm);
    let right: boolean;
    if (task!.kind === 'word') right = heardWords(said, answer).every(Boolean) || said.toLowerCase().includes(answer.toLowerCase());
    else right = (JSON.parse((await speechText()).compare(said, answer, false, null)) as { similarity: number }).similarity >= SIMILAR;
    tries.current++;
    setResult({ right, said });
    if (right) { cheer(); if (tries.current === 1) correct.current++; timer.current = window.setTimeout(next, 1400); } else oops();
    if (task!.kind === 'word' && tries.current === 1) await backend.words.saveWordsPracticeResult({ wordId: task!.word.id, trainTotal: 1, mistakeTotal: right ? 0 : 1 });
  });
  const listen = { maxMs: 10_000, endOfSpeechMs: task?.kind === 'word' ? 1800 : 2500 };
  const next = () => { clearTimeout(timer.current); stopPlaying(); tries.current = 0; setResult(null); setHint(false); setIndex((i) => i + 1); };
  // the question is asked, then the microphone opens by itself
  useEffect(() => {
    if (!task) return undefined;
    let alive = true;
    void sayText(question, { voice: 'FEMALE' }).then((ok) => { if (ok && alive) void speaking.start(listen); });
    return () => { alive = false; speaking.cancel(); };
  }, [index, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Page back title={t('screen.study.buddy.title')}><Loading error={error} /></Page>;
  if (index < 0) return (
    <Page fill back title={t('screen.study.buddy.title')}><div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Icon name="ic_ai_stars_gradient_48" size={96} /><h1>{t('onboarding.short.feedback.title')}</h1><p className="muted">{t('onboarding.short.feedback.subtitle')}</p></div>
      <div className="bottom"><button className="btn block" disabled={!data.length} onClick={() => setIndex(0)}>{t('personalizing.button.start')}</button></div></Page>);
  if (!task) return (
    <Page fill back title={t('screen.study.buddy.reward.title')}><div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Ring value={correct.current / data.length} size={150} color={scoreColor(correct.current / data.length * 100)} /><p className="muted">{correct.current}/{data.length} {t('screen.reward.practice.correct')}</p></div>
      <div className="bottom"><button className="btn block" onClick={() => { correct.current = 0; setIndex(-1); setRound(round + 1); }}>{t('screen.study.buddy.next.practice')}</button><button className="btn second block" onClick={() => navigate(-1)}>{t('web.finish')}</button></div></Page>);
  return (
    <Page fill back title={t('screen.study.buddy.title')} right={<span className="muted">{index + 1}/{data.length}</span>}><Bar value={index / data.length} />
      <div className="center col" style={{ margin: 'auto', alignItems: 'center', gap: 18 }} key={index}><p className="muted">{t(task.kind === 'word' ? 'web.buddy.listen' : 'web.buddy.repeat')}</p><p className="phrase">{question}</p><SayButton text={question} voice="FEMALE" size={32} />
        {task.kind === 'word' && (hint || result) && <h1 className={result ? (result.right ? 'good' : 'bad') : ''}>{answer}</h1>}{task.kind === 'phrase' && task.translation && <p className="muted">{task.translation}</p>}
        {result && <div className={`verdict ${result.right ? 'right' : 'wrong'}`}><b>{t(result.right ? 'screen.study.buddy.result.correct' : 'screen.study.buddy.result.incorrect')}</b>{result.said && <p className="small">{t('screen.study.buddy.your.phrase')}: “{result.said}”</p>}</div>}</div>
      <div className="bottom"><Mic speaking={speaking} options={() => { setResult(null); return listen; }} />
        <div className="row">{task.kind === 'word' && !hint && !result && <button className="btn text grow" onClick={() => setHint(true)}>{t('chats.conversation.guided.speaking.meaning.hint')}</button>}<button className={`btn grow${result ? '' : ' text'}`} onClick={next}>{t(result ? 'screen.practice.guide.control.next' : 'common.skip')}</button></div></div>
    </Page>);
}
