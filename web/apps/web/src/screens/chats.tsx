/** Reading chats, translation chats and AI Speaking. Ports of ChatPracticeInteractor and FreeSpeakingInteractor. */
import type { ChatDifficulty, ChatPhrase, GrammarResult, ReadingChatDetails, TutorChat, TutorTurnRequest } from '@lola/data';
import { saveRecording } from '@lola/platform';
import { cefr, checkSentence, effect, heardWords, partnerVoice, speechText, toWav, transcribe, tutorTurn, warmUp } from '@lola/speech';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { END_OF_SPEECH_MS, phraseTimeout, updateSettings, useSettings } from '../settings.ts';
import { cheer, Mic, useSpeaking } from '../speaking.tsx';
import { Bar, Confirm, Icon, levelName, Loading, Page, Pic, Ring, SayButton, sayText, scoreColor, Sheet, toast, useLoad, usePracticeTime, useStopSound } from '../ui.tsx';
import { useJourneyItem } from './journey.tsx';
import { Replay } from './pronunciation.tsx';

// ------------------------------------------------------------------ parts of both
interface Range { start: number; end: number }
const right = (g: GrammarResult) => !g.inserts?.length && !g.deletions?.length && !g.replaces?.length;
/** The words of a sentence with its changed ones colored. */
function Diff({ text, ranges, className }: { text: string; ranges: Range[]; className: string }) {
  return <>{text.trim().split(/\s+/).map((w, i) => <span key={i} className={ranges.some((r) => i >= r.start && i < r.end) ? className : ''}>{w} </span>)}</>;
}
const wrongWords = (g: GrammarResult): Range[] => [...(g.deletions as { recognized: Range }[] ?? []), ...(g.replaces as { recognized: Range }[] ?? [])].map((x) => x.recognized);
const betterWords = (g: GrammarResult): Range[] => [...(g.inserts as { improved: Range }[] ?? []), ...(g.replaces as { improved: Range }[] ?? [])].map((x) => x.improved);

function GrammarSheet({ said, grammar: g, target, voice, onClose }: { said: string; grammar: GrammarResult; target?: string | null; voice: string; onClose: () => void }) {
  return (
    <Sheet title={t('chats.conversation.free.speaking.grammar.details.header')} onClose={onClose}>
      <div className="card"><p className="muted small">{t('screen.study.buddy.your.phrase')}</p><p className="strong"><Diff text={said} ranges={wrongWords(g)} className="bad" /></p></div>
      {!right(g) && <div className="card"><p className="muted small">{t('chats.conversation.free.speaking.grammar.details.subtitle')}</p><div className="row"><p className="strong grow"><Diff text={g.corrected_sentence ?? ''} ranges={betterWords(g)} className="good" /></p><SayButton text={g.corrected_sentence ?? ''} voice={voice} /></div></div>}
      {target && <div className="card"><div className="row"><div className="grow"><p className="muted small">{t('chats.conversation.guided.speaking.meaning')} · {Math.round((g.similarity ?? 0) * 100)}%</p><p className="strong">{target}</p></div><SayButton text={target} voice={voice} /></div></div>}
      {g.nativeness?.native_phrase && g.nativeness.native_phrase !== g.corrected_sentence && <div className="card"><p className="muted small">{t('chats.conversation.free.speaking.nativeness')}</p><p className="strong">{g.nativeness.native_phrase}</p></div>}
      <button className="btn block" onClick={onClose}>{t('common.continue')}</button>
    </Sheet>);
}
function Partner({ text, voice, cover, name }: { text: string; voice: string; cover?: string | null; name?: string }) {
  const { chatAudioOnly } = useSettings();
  const [open, setOpen] = useState(false);
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}><Pic src={cover} icon="ic_journey_chats_32" className="avatar" />
      <div className="bubble">{name && <p className="small muted">{name}</p>}{chatAudioOnly && !open ? <button className="muted" onClick={() => setOpen(true)}>••• {t('screen.practice.modal.settings.show.virtual.companion.phrases')}</button> : text}
        <div className="tools"><SayButton text={text} voice={voice} /><SayButton text={text} voice={voice} slow label={t('video.hint.slow.down')} /></div></div></div>);
}
function Me({ children, quality, audio, onDetails }: { children: ReactNode; quality: number | null; audio: string | null; onDetails?: () => void }) {
  return (
    <div className="bubble me">{children}<div className="tools">{audio && <Replay path={audio} />}{quality !== null && <span className="small strong" style={{ color: scoreColor(quality) }}>{Math.round(quality)}%</span>}
      {onDetails && <button className="link" style={{ marginLeft: 'auto', padding: 8 }} onClick={onDetails}>{t('chats.conversation.free.speaking.details')}</button>}</div></div>);
}
const Typing = ({ cover, text }: { cover?: string | null; text?: string }) => <div className="row"><Pic src={cover} icon="ic_journey_chats_32" className="avatar" /><div className="bubble"><span className="typing"><i /><i /><i /></span>{text && <p className="small muted">{text}</p>}</div></div>;
/** The toggles of the header: only the voice, and slowly. */
function ChatOptions({ onRestart }: { onRestart?: () => void }) {
  const s = useSettings();
  return <>
    <button className="icon-btn" aria-pressed={s.chatAudioOnly} aria-label={t('screen.practice.header.mode.listen.and.speak').replace('\n', ' ')} onClick={() => updateSettings({ chatAudioOnly: !s.chatAudioOnly })}><Icon name="ic_listen_speak" color={s.chatAudioOnly ? 'var(--brand)' : undefined} style={{ opacity: s.chatAudioOnly ? 1 : .6 }} /></button>
    <button className="icon-btn" aria-pressed={s.chatSlow} aria-label={t('video.hint.slow.down')} onClick={() => updateSettings({ chatSlow: !s.chatSlow })}><Icon name="ic_snail" color={s.chatSlow ? 'var(--brand)' : undefined} style={{ opacity: s.chatSlow ? 1 : .6 }} /></button>
    {onRestart && <button className="icon-btn" aria-label={t('common.start.over')} onClick={onRestart}><Icon name="ic_try_again" /></button>}
  </>;
}
/** Keeps the newest message in view. */
function useBottom(...deps: unknown[]) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const f = requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })); return () => cancelAnimationFrame(f); }, deps);
}

// ------------------------------------------------------------------ reading and translation chats
interface Preview { pcm: Float32Array; text: string; heard: boolean[] | null; quality: number; grammar: GrammarResult | null }

export function ReadingChatPage() {
  const { id, difficulty } = useParams() as { id: string; difficulty: ChatDifficulty };
  const navigate = useNavigate();
  const journey = useJourneyItem();
  usePracticeTime(); useStopSound();
  const guided = difficulty === 'GUIDED_SPEAKING';
  const { data, error, reload, set } = useLoad<ReadingChatDetails>(() => backend.speak.getChatDetails(Number(id), difficulty), [id, difficulty]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [details, setDetails] = useState<{ said: string; grammar: GrammarResult; target: string } | null>(null);
  const [remembering, setRemembering] = useState(true);
  const [restart, setRestart] = useState(false), [finished, setFinished] = useState(false);
  const misses = useRef(0), spoken = useRef(new Set<number>()), sending = useRef(false);
  const { chatSlow } = useSettings();
  const voice = partnerVoice(data?.partner?.name);
  const at = data ? data.phrases.findIndex((p) => p.info.isUserPhrase && !p.progress) : -1;
  const next = data?.phrases[at] ?? null, shown = data ? (at < 0 ? data.phrases : data.phrases.slice(0, at)) : [];
  const target = next?.content.textSource ?? '';
  useEffect(() => { void warmUp.speech().catch(console.error); if (guided) void warmUp.tutor().catch(console.error); }, [guided]);
  const last = shown.at(-1);
  useEffect(() => { // a new line of the partner is spoken
    if (!last || last.info.isUserPhrase || spoken.current.has(last.info.id)) return;
    spoken.current.add(last.info.id);
    void sayText(last.content.textSource ?? '', { voice, slow: chatSlow, key: `say|${voice}|${last.content.textSource}` });
  }, [last, voice, chatSlow]);
  useBottom(shown.length, preview, finished);
  useEffect(() => { setPreview(null); setRemembering(true); misses.current = 0; }, [next?.info.id]);

  const send = useCallback(async (p: Preview, phrase: ChatPhrase) => {
    if (sending.current) return;
    sending.current = true;
    try {
      const audio = await saveRecording(`audio-files/local/chat/${difficulty}_${phrase.info.id}.wav`, await toWav(p.pcm));
      const fresh = await backend.speak.saveChatPhraseProgress({ phraseId: phrase.info.id, difficulty, text: p.text, quality: p.quality, audio, pronunciation: null, grammar: p.grammar });
      setPreview(null); set(fresh);
      if (fresh.phrases.every((x) => !x.info.isUserPhrase || x.progress)) { await journey.finish(); effect('success.mp3'); setTimeout(() => setFinished(true), 1200); }
    } catch (e) { console.error(e); toast(t('web.speech.failed')); } finally { sending.current = false; }
  }, [difficulty, journey, set]);
  const speaking = useSpeaking(async (pcm) => {
    const text = await transcribe(pcm);
    if (!text.trim()) { toast(t('web.nothing_heard')); return; }
    if (guided) {
      const grammar = await checkSentence(text, target, false, null, cefr(await backend.state.englishLevel())) as GrammarResult;
      const quality = ((grammar.similarity ?? 0) >= 0.5 ? 50 : 0) + (right(grammar) ? 50 : 0), p = { pcm, text, heard: null, quality, grammar };
      setPreview(p);
      if (quality === 100) { cheer(); await new Promise((r) => setTimeout(r, 750)); await send(p, next!); }
      return;
    }
    const heard = heardWords(text, target), quality = heard.filter(Boolean).length / Math.max(1, heard.length) * 100, p = { pcm, text, heard, quality, grammar: null };
    if (quality < 50 && misses.current < 2) { misses.current++; setPreview({ ...p, pcm: new Float32Array() }); toast(t('common.try.again')); return; }
    setPreview(p);
    if (quality === 100) { cheer(); await new Promise((r) => setTimeout(r, 750)); await send(p, next!); }
  });
  const leave = () => (journey.id ? navigate('/journey', { replace: true }) : navigate(-1));
  if (!data) return <Page back><Loading error={error} /></Page>;
  if (finished || (!next && spoken.current.size === 0 && data.phrases.length > 0)) {
    const mine = data.phrases.filter((p) => p.progress), quality = mine.reduce((n, p) => n + p.progress!.quality, 0) / Math.max(1, mine.length);
    return (
      <Page fill back={leave} title={data.chat.title}><div className="col center" style={{ margin: 'auto', alignItems: 'center' }}><Pic src={data.partner?.cover} style={{ width: 120, height: 120, borderRadius: '50%' }} icon="ic_journey_chats_32" /><h1>{t('screen.congratulations.header.label')}</h1><Ring value={quality / 100} size={140} color={scoreColor(quality)} /><p className="muted">{levelName(difficulty)}</p></div>
        <div className="bottom">{!guided && <button className="btn second block" onClick={() => navigate(`/chat/${id}/GUIDED_SPEAKING`, { replace: true })}>{t('chats.conversation.guided.speaking.reward.hint')} {t('chats.conversation.guided.speaking.reward.button')}</button>}
          <div className="row"><button className="btn second grow" onClick={() => setRestart(true)}>{t('common.start.over')}</button><button className="btn grow" onClick={leave}>{t('common.continue')}</button></div></div>
        {restart && <Restart onClose={() => setRestart(false)} onYes={startOver} />}</Page>);
  }
  async function startOver() { await backend.speak.deleteChat(Number(id), difficulty); spoken.current.clear(); setFinished(false); setPreview(null); reload(); }
  const ready = preview !== null && preview.pcm.length > 0, hidden = guided && !remembering && !preview;
  return (
    <Page fill back={leave} title={data.partner?.name ?? data.chat.title} right={<ChatOptions onRestart={shown.some((p) => p.progress) ? () => setRestart(true) : undefined} />}>
      <p className="muted small center">{data.chat.title} · {levelName(difficulty)}</p>
      <div className="chat">{shown.map((p) => (p.info.isUserPhrase
        ? <Me key={p.info.id} quality={p.progress?.quality ?? null} audio={p.progress?.audioSource ?? null} onDetails={guided && p.progress ? () => setDetails({ said: p.progress!.recognizedText ?? '', grammar: saved(p), target: p.content.textSource ?? '' }) : undefined}>
          {guided ? p.progress?.recognizedText : <Words text={p.content.textSource ?? ''} heard={p.progress ? heardWords(p.progress.recognizedText ?? '', p.content.textSource ?? '') : null} />}</Me>
        : <Partner key={p.info.id} text={p.content.textSource ?? ''} voice={voice} cover={p.content.coverSource ?? data.partner?.cover} />))}</div>
      {next && <div className="bottom">
        <div className="card col center" style={{ alignItems: 'center' }}><p className="muted small">{guided ? t(next.content.textLocalized ? 'chats.conversation.guided.speaking.hint' : hidden ? 'chats.conversation.hint.guided.speaking.say' : 'chats.conversation.hint.guided.speaking.remember') : t('chats.conversation.hint.read.and.speak')}</p>
          <p className="phrase" style={{ fontSize: 20 }}>{preview?.grammar ? <Diff text={preview.text} ranges={wrongWords(preview.grammar)} className="bad" /> : guided && next.content.textLocalized ? next.content.textLocalized : hidden ? '• • •' : <Words text={target} heard={preview?.heard ?? null} />}</p>
          <div className="row">{!hidden && <SayButton text={target} />}{hidden && <button className="link" onClick={() => setRemembering(true)}>{t('chats.conversation.guided.speaking.meaning.hint')}</button>}
            {preview?.grammar && <button className="link" onClick={() => setDetails({ said: preview.text, grammar: preview.grammar!, target })}>{t('chats.conversation.free.speaking.details')}</button>}</div></div>
        {ready && speaking.state === 'idle' ? <div className="row"><button className="btn second grow" onClick={() => setPreview(null)}>{t('common.try.again')}</button><button className="btn grow" onClick={() => void send(preview, next)}>{t('common.send')}</button></div>
          : <Mic speaking={speaking} options={() => { setPreview(null); setRemembering(false); return guided ? { maxMs: phraseTimeout(target) + 4000 } : { maxMs: phraseTimeout(target), endOfSpeechMs: END_OF_SPEECH_MS }; }} />}
      </div>}
      {details && <GrammarSheet {...details} voice={voice} onClose={() => setDetails(null)} />}
      {restart && <Restart onClose={() => setRestart(false)} onYes={startOver} />}
    </Page>);
}
const Restart = ({ onYes, onClose }: { onYes: () => void; onClose: () => void }) => <Confirm danger title={t('common.start.over')} yes={t('common.start.over')} onYes={onYes} onClose={onClose} />;
const Words = ({ text, heard }: { text: string; heard: boolean[] | null }) => <>{text.split(/\s+/).filter(Boolean).map((w, i) => <span key={i} className={heard ? (heard[i] ? 'good' : 'bad') : ''}>{w} </span>)}</>;
const saved = (p: ChatPhrase): GrammarResult => ({
  corrected_sentence: p.progress!.guidedSpeakingCorrectedText, similarity: p.progress!.guidedSpeakingSimilarity, inserts: p.progress!.guidedSpeakingInserts, deletions: p.progress!.guidedSpeakingDeletions,
  replaces: p.progress!.guidedSpeakingReplaces, equals: p.progress!.guidedSpeakingEquals, recognized_sentence_list: null, improved_sentence_list: null,
});

// ------------------------------------------------------------------ AI Speaking
export function TutorPage() {
  const topic = Number(useParams().id);
  const navigate = useNavigate();
  const journey = useJourneyItem();
  usePracticeTime(); useStopSound();
  const [chat, setChat] = useState<TutorChat | null>(null);
  const [failed, setFailed] = useState<Error>();
  const [thinking, setThinking] = useState(false), [first, setFirst] = useState(true);
  const [preview, setPreview] = useState<{ pcm: Float32Array; text: string; grammar: GrammarResult } | null>(null);
  const [details, setDetails] = useState<{ said: string; grammar: GrammarResult } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [tooLong, setTooLong] = useState(false), [restart, setRestart] = useState(false), [reward, setReward] = useState(false);
  const alive = useRef(true), pending = useRef<TutorTurnRequest | null>(null);
  const { chatSlow } = useSettings();
  const slow = useRef(chatSlow); slow.current = chatSlow;
  const voice = chat?.topic.voiceType ?? 'MALE';

  const partnerTurn = async (r: TutorTurnRequest) => {
    pending.current = r;
    setThinking(true);
    try {
      const turn = await tutorTurn(r.itemId, r.state, r.text, r.level);
      const fresh = await backend.speak.commitTutorTurn(r.chatId, { text: turn.text, state: turn.state });
      pending.current = null;
      if (!alive.current) return;
      setChat(fresh); setFirst(false);
      void sayText(turn.text, { voice: fresh.topic.voiceType ?? 'MALE', slow: slow.current });
    } catch (e) { console.error(e); if (alive.current) toast(t('web.speech.failed')); } finally { if (alive.current) setThinking(false); }
  };
  const open = async () => {
    const x = await backend.speak.openTutorChat(topic);
    if (!alive.current) return;
    setChat(x.chat); setReward(x.chat.completed);
    if (x.next && !x.chat.completed) await partnerTurn(x.next);
  };
  useEffect(() => {
    alive.current = true;
    void warmUp.speech().catch(console.error); void warmUp.tutor().then(() => alive.current && setFirst(false)).catch(console.error);
    open().catch((e: Error) => setFailed(e));
    return () => { alive.current = false; };
  }, [topic]); // eslint-disable-line react-hooks/exhaustive-deps
  useBottom(chat?.messages.length, thinking, preview);

  const send = async (p: { pcm: Float32Array; text: string; grammar: GrammarResult }) => {
    const audio = await saveRecording(`audio-files/local/tutor/${chat!.chatId}_${chat!.messages.length}.wav`, await toWav(p.pcm));
    const x = await backend.speak.saveFreeSpeakingProgress(chat!.chatId, { text: p.text, quality: right(p.grammar) ? 100 : 0, audio, grammar: p.grammar });
    setPreview(null); setChat(x.chat);
    if (p.grammar.goal_completed) { effect('success.mp3'); toast(t('chats.conversation.free.speaking.goals.popup.header')); }
    if (x.chat.completed) {
      await journey.finish();
      const bye = x.chat.messages.at(-1);
      if (bye && !bye.isUserPhrase) void sayText(bye.message, { voice, slow: slow.current }).then(() => alive.current && setReward(true)); else setReward(true);
    } else if (x.next) void partnerTurn(x.next);
  };
  const speaking = useSpeaking(async (pcm) => {
    const text = await transcribe(pcm);
    if (!text.trim()) { toast(t('web.nothing_heard')); return; }
    if (text.length > 500) { setTooLong(true); return; }
    const p = { pcm, text, grammar: await checkSentence(text, null, true, chat!.task, cefr(await backend.state.englishLevel())) as GrammarResult };
    setPreview(p);
    if (right(p.grammar)) { cheer(); await new Promise((r) => setTimeout(r, 600)); await send(p); }
  });
  const leave = () => (journey.id ? navigate('/journey', { replace: true }) : navigate(-1));
  const startOver = async () => { await backend.speak.deleteFreeSpeakingChat(topic); setReward(false); setPreview(null); setHint(null); setFirst(false); await open(); };
  if (!chat) return <Page back title={t('content.kind.free.speaking')}><Loading error={failed} /></Page>;
  const g = chat.progress, partner = chat.messages.findLast((m) => !m.isUserPhrase);
  if (reward && chat.completed) {
    const line = (label: string, value: ReactNode) => <div className="item"><span className="grow">{label}</span><b>{value}</b></div>;
    return (
      <Page fill back={leave} title={t('screen.chats.free.speaking.your.scorecard')}>
        <div className="col center" style={{ margin: 'auto 0', alignItems: 'center' }}><Pic src={chat.topic.image} style={{ width: 160, height: 160, borderRadius: 32 }} /><h2>{chat.topic.description}</h2><Ring value={(g?.quality ?? 0) / 100} size={120} color={scoreColor(g?.quality ?? 0)} /><p className="muted small">{t('chats.conversation.free.speaking.reward.grammar.correct')}</p>
          <div className="list" style={{ width: '100%', textAlign: 'start' }}>{line(t('screen.chats.free.speaking.goals.achieved'), `${chat.tasksCompleted}/${chat.totalTasks}`)}{line(t('chats.conversation.free.speaking.nativeness'), `${g?.nativeness ?? 0}%`)}{line(t('chats.conversation.free.speaking.reward.average.level'), g?.averageLevel ?? '–')}</div></div>
        <div className="bottom"><div className="row"><button className="btn second grow" onClick={() => setRestart(true)}>{t('common.start.over')}</button><button className="btn grow" onClick={leave}>{t('common.continue')}</button></div></div>
        {restart && <Restart onClose={() => setRestart(false)} onYes={() => void startOver()} />}</Page>);
  }
  const cover = chat.topic.smallestImage ?? chat.topic.smallImage;
  return (
    <Page fill back={leave} title={chat.topic.description} right={<ChatOptions onRestart={chat.messages.some((m) => m.isUserPhrase) ? () => setRestart(true) : undefined} />}>
      <div className="col" style={{ gap: 6 }}><Bar value={chat.tasksCompleted / Math.max(1, chat.totalTasks)} color="var(--chats)" /><p className="muted small center">{t('screen.chats.free.speaking.goals.completed', chat.tasksCompleted, chat.totalTasks)}</p></div>
      <div className="chat">{chat.messages.map((m) => (m.isUserPhrase
        ? <Me key={m.id} quality={null} audio={m.audio} onDetails={m.correctedText && m.correctedText !== m.message ? () => setDetails({ said: m.message, grammar: ofMessage(m) }) : undefined}>{m.message}{m.isAiTaskCompleted && <span className="good"> ✓</span>}</Me>
        : <Partner key={m.id} text={m.message} voice={voice} cover={cover} />))}
        {thinking && <Typing cover={cover} text={first ? t('web.speech.loading') : undefined} />}</div>
      <div className="bottom">
        {!thinking && pending.current && <button className="btn block" onClick={() => void partnerTurn(pending.current!)}>{t('common.try.again')}</button>}
        {chat.task && !thinking && !preview && !pending.current && !chat.completed && <div className="card row"><Icon name="ic_rocket" /><p className="grow small">{chat.task}</p>
          <button className="link" onClick={async () => setHint(hint ? null : (await speechText()).hint(partner?.message ?? '', chat.task ?? ''))}>{t('chats.conversation.guided.speaking.meaning.hint')}</button></div>}
        {hint && !preview && !thinking && <div className="card row"><p className="grow">{hint}</p><SayButton text={hint} voice="FEMALE" /></div>}
        {preview && <div className="card"><p className="strong"><Diff text={preview.text} ranges={wrongWords(preview.grammar)} className="bad" /></p>{!right(preview.grammar) && <><p className="muted small" style={{ marginTop: 8 }}>{t('chats.conversation.free.speaking.grammar.details.subtitle')}</p><div className="row"><p className="grow"><Diff text={preview.grammar.corrected_sentence ?? ''} ranges={betterWords(preview.grammar)} className="good" /></p><SayButton text={preview.grammar.corrected_sentence ?? ''} voice="FEMALE" /></div></>}</div>}
        {preview && speaking.state === 'idle' ? <div className="row"><button className="btn second grow" onClick={() => setPreview(null)}>{t('common.try.again')}</button><button className="btn grow" onClick={() => { const p = preview; setPreview(null); setHint(null); send(p).catch((e: unknown) => { console.error(e); setPreview(p); toast(t('web.speech.failed')); }); }}>{t('common.send')}</button></div>
          : !chat.completed && !pending.current && <Mic speaking={speaking} disabled={thinking} options={() => { setHint(null); return { maxMs: 15_000 }; }} label={t('screen.chat.user.input.hint.free.speaking')} />}
      </div>
      {details && <GrammarSheet {...details} voice={voice} onClose={() => setDetails(null)} />}
      {tooLong && <Sheet title={t('screen.chats.free.speaking.text.length.limit.title')} onClose={() => setTooLong(false)}><p className="muted">{t('screen.chats.free.speaking.text.length.limit.message')}</p><button className="btn block" onClick={() => setTooLong(false)}>{t('common.try.again')}</button></Sheet>}
      {restart && <Restart onClose={() => setRestart(false)} onYes={() => void startOver()} />}
    </Page>);
}
const ofMessage = (m: TutorChat['messages'][number]): GrammarResult => ({
  corrected_sentence: m.correctedText, similarity: m.similarity, inserts: m.inserts, deletions: m.deletions, replaces: m.replaces, equals: m.equals,
  recognized_sentence_list: m.recognizedSentenceList, improved_sentence_list: m.improvedSentenceList, nativeness: m.nativeness as GrammarResult['nativeness'],
});
