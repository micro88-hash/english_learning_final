/** Episodes: overview, practice (training and Loscar mode), review, tips and watch lessons. */
import type { Segment } from '@lola/data';
import { readRecording, resolveMedia, saveRecording } from '@lola/platform';
import { heardWords, MicrophoneError, mixVoice, play, release, speedUp, startRecording, stopPlaying, toWav, transcribe, warmUp, type Recording } from '@lola/speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { BEGINNER_SENSITIVITY, phraseTimeout, updateSettings, useSettings, type PracticeMode } from '../settings.ts';
import { cheer, useSpeaking } from '../speaking.tsx';
import { Bar, Confirm, Icon, Loading, Page, Pic, Ring, sayText, scoreColor, toast, useLoad, usePracticeTime, useStopSound } from '../ui.tsx';
import { useJourneyItem } from './journey.tsx';
import { scorePhrase } from './pronunciation.tsx';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const LOSCAR = 80;

export function EpisodeInfoPage() {
  const id = Number(useParams().id);
  const { data, error } = useLoad(async () => {
    const [episode, phrases] = await Promise.all([backend.speak.getEpisode(id), backend.speak.getPhrasesByEpisode(id)]);
    const passed = phrases.filter((p) => p.progress);
    return { episode, phrases: phrases.length, accent: passed.length ? passed.reduce((n, p) => n + p.progress!.pronunciationQuality, 0) / phrases.length : null };
  }, [id]);
  if (!data) return <Page back><Loading error={error} /></Page>;
  const { episode: e } = data, p = e.progress;
  const part = (to: string, icon: string, title: string, text: string, quality: number | null | undefined, extra?: React.ReactNode) => (
    <Link to={to} className="item" style={{ padding: 16 }}><Icon name={icon} size={32} /><span className="grow"><b>{title}</b><br /><span className="muted small">{text}</span></span>{extra ?? (quality != null ? <Ring value={quality / 100} size={52} color={scoreColor(quality)} /> : <Icon name="ic_chevron_right" />)}</Link>);
  return (
    <Page back title={e.name}>
      <Pic src={e.cover} icon="ic_journey_episode_32" size={56} style={{ aspectRatio: '16/9', borderRadius: 24 }} />
      <p className="muted" style={{ margin: '12px 0 20px' }}>{e.courseTitle} · {clock(e.duration)}</p>
      <div className="list">
        {part(`/episode/${id}/practice`, 'ic_training_icon', t('episode.info.training.mode.title'), t('episode.info.training.mode.description'), p?.trainingQuality)}
        {data.phrases > 0 && part(`/pronunciation/episode/${id}`, 'ic_pronunciation_icon', t('episode.info.part.pronunciation.title'), t('episode.info.part.pronunciation.description'), data.accent)}
        {part(`/episode/${id}/practice?loscar=1`, 'ic_crown', t('episode.info.oscar.mode.title'), t('episode.info.oscar.mode.description'), p?.oscarQuality, (p?.oscarQuality ?? 0) >= LOSCAR ? <img src="/img/loscar_gold.webp" alt="" height={52} /> : undefined)}
        {e.tipsCount > 0 && part(`/episode/${id}/tips`, 'ic_tips_icon', t('episode.info.tips.title'), t('episode.info.tips.description'), null, <span className="muted">{p?.tipsPassed ?? 0}/{e.tipsCount}</span>)}
        {e.segmentProgress.length > 0 && part(`/episode/${id}/review`, 'ic_review_icon', t('screen.practice.review.title'), t('screen.practice.recording.blurview.label'), null)}
      </div>
    </Page>);
}

// ------------------------------------------------------------------ practice
const norm = (w: string) => w.toLowerCase().replaceAll('\u2019', "'").replace(/[^a-z0-9']/g, '');
const MODES: PracticeMode[] = ['READ_SPEAK', 'LISTEN_SPEAK', 'HIDDEN_WORDS'];
const MODE: Record<PracticeMode, { icon: string; label: () => string }> = {
  READ_SPEAK: { icon: 'ic_read_speak', label: () => t('screen.practice.header.mode.read.and.speak') }, LISTEN_SPEAK: { icon: 'ic_listen_speak', label: () => t('screen.practice.header.mode.listen.and.speak') }, HIDDEN_WORDS: { icon: 'ic_hidden_words', label: () => t('screen.practice.header.mode.hidden.words') },
};
const modeLabel = (m: PracticeMode) => MODE[m].label().replace('\n', ' ');
/** LEAD: the microphone opens before the line; EARLY: how much sooner than the actor the learner may start (Loscar mode). */
const SLOW = 0.75, LEAD = 0.9, EARLY = 0.5, TAIL = 0.25;
interface Done { segmentId: number; file: string | null; recognizedText: string; quality: number }

/** The words of a phrase; those of the mode are covered, heard ones are colored. */
function Phrase({ s, mode, heard, show }: { s: Segment; mode: PracticeMode | null; heard: boolean[] | null; show: boolean }) {
  const covered = useMemo(() => new Set((mode === 'LISTEN_SPEAK' ? s.listenAndSpeak : mode === 'HIDDEN_WORDS' ? s.hiddenWords : []).map(norm)), [s, mode]);
  return <>{s.text.split(/\s+/).filter(Boolean).map((w, i) => <span key={i}><span className={heard ? (heard[i] ? 'good' : 'bad') : !show && covered.has(norm(w)) ? 'hidden-word' : ''}>{w}</span> </span>)}</>;
}

type Stage = 'setup' | 'countdown' | 'playing' | 'ready' | 'opening' | 'speaking' | 'checking' | 'result' | 'saving';

/** Port of PracticeInteractor: the soundtrack plays, and the learner speaks the lines of the main character. */
export function EpisodePage() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const journey = useJourneyItem();
  usePracticeTime(); useStopSound();
  const loscar = params.has('loscar');
  const saved = useSettings();
  const { data: e, error } = useLoad(() => backend.speak.getEpisode(id), [id]);
  const readOnly = params.has('read') || e?.readAndSpeakOnly === true;
  const [stage, setStageState] = useState<Stage>('setup');
  const [count, setCount] = useState(3);
  const [time, setTime] = useState(0);
  const [line, setLine] = useState<Segment | null>(null);
  const [mode, setMode] = useState<PracticeMode>('READ_SPEAK');
  const [heard, setHeard] = useState<boolean[] | null>(null);
  const [show, setShow] = useState(false);
  const [slow, setSlow] = useState(false);
  const [level, setLevel] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [quality, setQuality] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<Stage>('setup'), lineRef = useRef<Segment | null>(null), alive = useRef(true);
  const recording = useRef<{ r: Recording; s: Segment; from: number } | null>(null), opening = useRef<number | null>(null);
  const done = useRef(new Map<number, Done>()), attempts = useRef(new Map<number, number>()), scoring = useRef<Promise<unknown>>(Promise.resolve()), checks = useRef<Promise<unknown>[]>([]);
  const setStage = (s: Stage) => { stageRef.current = s; if (alive.current) setStageState(s); };

  useEffect(() => {
    alive.current = true;
    void warmUp.speech().catch(console.error);
    return () => { alive.current = false; recording.current?.r.cancel(); audio.current?.pause(); audio.current = null; release.pronunciation(); };
  }, []);

  const pause = () => audio.current?.pause();
  const fail = useCallback((x: unknown) => {
    console.error(x);
    toast(x instanceof MicrophoneError ? t(x.denied ? 'web.mic.denied' : 'web.mic.failed') : t('web.speech.failed'));
  }, []);

  /** Records from now on. `from` is the time of the soundtrack at the first sample. */
  const record = async (s: Segment) => {
    opening.current = s.id;
    const a = audio.current!, rate = a.playbackRate;
    let started!: () => void;
    const first = new Promise<void>((r) => { started = r; });
    const r = await startRecording({ overSound: true, maxMs: ((s.endTime - s.startTime) / 1000 / rate + LEAD + 6) * 1000, onLevel: (l) => { started(); if (alive.current) setLevel(l); } });
    if (!alive.current || opening.current !== s.id) { r.cancel(); return false; }
    await first;
    // the first message carries 0.1 s of sound that was there before it
    recording.current = { r, s, from: a.currentTime - (a.paused ? 0 : 0.1 * rate) };
    return true;
  };
  /** The sound of the segment: saved at the normal speed, so that the review can place it at the start of the segment. */
  const cut = async (): Promise<{ pcm: Float32Array; s: Segment } | null> => {
    const x = recording.current, rate = audio.current?.playbackRate ?? 1;
    recording.current = null; opening.current = null; setLevel(0);
    if (!x) return null;
    x.r.stop();
    const all = await x.r.result;
    if (!all) return null;
    const start = ((x.s.startTime / 1000 - x.from) / rate - (loscar ? EARLY : 0)) * 16_000;
    let pcm = start >= 0 ? all.subarray(Math.round(start)) : all;
    if (start < 0) { pcm = new Float32Array(all.length - Math.round(start)); pcm.set(all, -Math.round(start)); }
    return { pcm: rate < 1 ? speedUp(pcm, 1 / rate) : pcm.slice(), s: x.s };
  };
  const check = async ({ pcm, s }: { pcm: Float32Array; s: Segment }) => {
    const text = await transcribe(pcm), words = heardWords(text, s.text);
    const percent = words.length ? words.filter(Boolean).length / words.length * 100 : 0;
    if (text.trim()) {
      const file = loscar ? null : await saveRecording(`audio-files/local/episode/${id}_${s.id}.wav`, await toWav(pcm));
      done.current.set(s.id, { segmentId: s.id, file, recognizedText: text, quality: percent });
      // the pronunciation is scored behind the scenes, one phrase after the other
      if (!loscar && s.phraseId && s.transcription) scoring.current = scoring.current.then(() => scorePhrase(s.phraseId!, s.transcription!, pcm, BEGINNER_SENSITIVITY)).catch(console.error);
    }
    return { text, words, percent };
  };

  const finish = async () => {
    if (stageRef.current === 'saving') return;
    setStage('saving');
    pause();
    try {
      await Promise.all(checks.current);
      const list = [...done.current.values()], spoken = e!.segments.filter((s) => s.recognition).length;
      const q = Math.round(list.reduce((n, x) => n + x.quality, 0) / Math.max(1, loscar ? spoken : list.length));
      await scoring.current;
      if (loscar) await backend.speak.saveEpisodeInfoProgress({ episodeId: id, oscarQuality: q, journeyUnitId: journey.unitId ?? undefined });
      else await backend.speak.saveEpisodeInfoProgress({ episodeId: id, trainingQuality: q, segments: list, journeyUnitId: journey.unitId ?? undefined });
      await journey.finish();
      if (alive.current) setQuality(q);
    } catch (x) { fail(x); if (alive.current) setStage('setup'); }
  };

  /** Called on every frame while the soundtrack plays. */
  const follow = () => {
    const a = audio.current;
    if (!a || !e) return;
    const now = a.currentTime, ms = now * 1000;
    setTime(now);
    if (stageRef.current === 'playing') {
      const next = e.segments.find((s) => s.recognition && !done.current.has(s.id) && (attempts.current.get(s.id) ?? 0) < 99 && ms < s.endTime);
      if (loscar && next && opening.current !== next.id && !recording.current && ms >= next.startTime - LEAD * 1000) {
        attempts.current.set(next.id, 99); // one chance
        record(next).catch((x: unknown) => { fail(x); pause(); setStage('setup'); });
      } else if (!loscar && next && ms >= next.startTime) {
        pause(); a.currentTime = next.startTime / 1000;
        lineRef.current = next; setLine(next); setHeard(null); setShow(false);
        const m = readOnly ? 'READ_SPEAK' : saved.shuffleModes ? (done.current.size ? MODES[Math.floor(Math.random() * 3)]! : saved.practiceMode) : saved.practiceMode;
        setMode(m); setStage('ready');
        if (m === 'LISTEN_SPEAK') void listen(next);
        return;
      }
      const x = recording.current;
      if (loscar && x && (a.ended || ms >= x.s.endTime + TAIL * 1000)) checks.current.push(cut().then(async (c) => { if (c) { const r = await check(c); if (alive.current) setHeard(r.words); } }).catch(console.error));
      const current = e.segments.find((s) => ms >= s.startTime && ms <= s.endTime + 300) ?? null;
      if (current !== lineRef.current) { lineRef.current = current; setLine(current); setHeard(null); }
    } else if (stageRef.current === 'speaking' && ms >= lineRef.current!.endTime + TAIL * 1000) void spoken();
    if (a.ended) { if (stageRef.current === 'speaking') void spoken(); else if (stageRef.current === 'playing') void finish(); }
  };
  const followRef = useRef(follow); followRef.current = follow;
  useEffect(() => {
    let frame = 0;
    const tick = () => { followRef.current(); frame = requestAnimationFrame(tick); };
    if (stage === 'playing' || stage === 'speaking') frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [stage]);
  // a hidden page draws no frames: the episode waits
  useEffect(() => {
    const hide = () => { if (document.hidden && stageRef.current === 'opening') opening.current = null; else if (document.hidden && (stageRef.current === 'playing' || stageRef.current === 'speaking')) { pause(); recording.current?.r.cancel(); recording.current = null; opening.current = null; if (loscar) { setStage('setup'); restart(); } else setStage(stageRef.current === 'speaking' ? 'ready' : 'playing'); } else if (!document.hidden && stageRef.current === 'playing') void audio.current?.play(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [loscar]);

  const resume = (rate = 1) => { const a = audio.current!; a.playbackRate = rate; a.preservesPitch = true; return a.play(); };
  const speak = async () => {
    const s = lineRef.current!;
    stopPlaying(); setHeard(null); setStage('opening');
    const a = audio.current!;
    a.currentTime = s.startTime / 1000; a.playbackRate = slow ? SLOW : 1;
    try { if (await record(s)) { setStage('speaking'); await resume(slow ? SLOW : 1); } else if (alive.current) setStage('ready'); } catch (x) { fail(x); setStage('ready'); }
  };
  /** The end of the learner's line, or a press on the button before it. */
  const spoken = async () => {
    if (stageRef.current !== 'speaking') return;
    setStage('checking'); pause();
    const s = lineRef.current!, a = audio.current!, last = a.ended;
    try {
      const c = await cut();
      if (!c) { setStage('ready'); return; }
      const r = await check(c);
      if (!alive.current) return;
      const n = (attempts.current.get(s.id) ?? 0) + 1;
      attempts.current.set(s.id, n);
      if (!r.text.trim() && n < 3) { a.currentTime = s.startTime / 1000; toast(t('web.nothing_heard')); setStage('ready'); return; }
      if (!r.text.trim()) attempts.current.set(s.id, 99);
      setHeard(r.words); setStage('result');
      if (r.percent === 100) cheer();
      setTimeout(() => { if (alive.current && stageRef.current === 'result') void goOn(s, last); }, r.percent === 100 ? 900 : 2500);
    } catch (x) { fail(x); setStage('ready'); }
  };
  const goOn = async (s: Segment, last = false) => {
    if (last) { void finish(); return; }
    setStage('playing');
    const a = audio.current!;
    if (a.currentTime * 1000 < s.endTime) a.currentTime = s.endTime / 1000;
    await resume().catch(fail);
  };
  const retry = () => { const s = lineRef.current!; done.current.delete(s.id); attempts.current.set(s.id, 0); audio.current!.currentTime = s.startTime / 1000; setHeard(null); setStage('ready'); };
  const listen = (s: Segment) => play(resolveMedia(e!.nativeAudio) ?? resolveMedia(e!.audio), { key: 'native', from: s.startTime / 1000, to: s.endTime / 1000 + 0.15, rate: slow ? SLOW : 1 });
  const restart = () => { done.current.clear(); attempts.current.clear(); checks.current = []; if (audio.current) audio.current.currentTime = 0; setTime(0); setLine(null); lineRef.current = null; setHeard(null); setQuality(null); };
  const begin = async () => {
    restart();
    const a = audio.current ??= new Audio(resolveMedia(e!.audio) ?? undefined);
    a.muted = true; a.play().then(() => { if (stageRef.current === 'countdown') a.pause(); }, () => undefined); // allowed by this press; it starts after the countdown
    setStage('countdown');
    try { // the question for the microphone comes before the show and not in it
      const test = await startRecording({ maxMs: 200 }); test.cancel();
      if (loscar) await warmUp.speech();
    } catch (x) { fail(x); a.pause(); setStage('setup'); return; }
    for (let n = 3; n > 0 && alive.current; n--) { setCount(n); await new Promise((r) => setTimeout(r, 800)); }
    if (!alive.current || stageRef.current !== 'countdown') return;
    a.pause(); a.currentTime = 0; a.muted = false;
    setStage('playing');
    await resume().catch(fail);
  };
  const leave = () => (journey.id ? navigate('/journey', { replace: true }) : navigate(-1));

  if (!e) return <Page back><Loading error={error} /></Page>;
  const spokenCount = e.segments.filter((s) => s.recognition).length;
  const title = t(loscar ? 'episode.info.oscar.mode.title' : 'episode.info.training.mode.title');
  if (quality !== null) {
    const award = loscar && quality >= LOSCAR;
    return (
      <Page fill back={leave} title={e.name}>
        <div className="col center" style={{ margin: 'auto', alignItems: 'center', gap: 20 }}>
          {loscar && <img src={award ? '/img/loscar_gold.webp' : '/img/loscar_black.webp'} alt="" height={220} />}
          <h1 className="pre">{award ? t('episode.reward.congratulation.title') : loscar ? t('episode.reward.oscar.failure.higlighted') : t('screen.congratulations.header.label')}</h1><Ring value={quality / 100} size={140} color={scoreColor(quality)} />
          <p className="muted">{award ? t('episode.reward.oscar.success.description', e.name) : loscar ? t('episode.reward.oscar.failure.description', t('episode.reward.oscar.failure.higlighted')) : t('screen.today.improve.your.accent')}</p></div>
        <div className="bottom">
          {loscar && !award && <button className="btn block" onClick={() => { restart(); setStage('setup'); }}>{t('common.try.again')}</button>}
          <button className={`btn block${loscar && !award ? ' second' : ''}`} onClick={leave}>{t('common.continue')}</button>
          {!loscar && <div className="row"><button className="btn second grow" onClick={() => navigate(`/pronunciation/episode/${id}`, { replace: true })}>{t(params.has('improve') ? 'screen.pronunciation.score.improve.button' : 'content.kind.pronunciation')}</button><button className="btn second grow" onClick={() => navigate(`/episode/${id}/review`, { replace: true })}>{t('screen.practice.review.title')}</button></div>}
        </div>
      </Page>);
  }
  const mine = line?.recognition === true, active = mine && (stage !== 'playing' || loscar);
  return (
    <Page fill back={() => (stage === 'setup' ? leave() : (pause(), setLeaving(true)))} title={e.name} right={<span className="muted">{title}</span>}>
      <div className="stage" style={{ outline: active ? '3px solid var(--brand)' : undefined }}><Pic src={e.cover} icon="ic_journey_episode_32" size={56} />
        {stage === 'countdown' && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#000a' }}><div className="center"><h1 style={{ fontSize: 88 }}>{count}</h1><p>{t(loscar ? 'screen.episodes.countdown.oscar.title' : 'screen.episodes.countdown.training.title')}</p></div></div>}
        {line?.text && !mine && saved.subtitles && <div className="subs">{line.text}</div>}
      </div>
      <div style={{ margin: '10px 0' }}><Bar value={time / (audio.current?.duration || e.duration)} color="var(--episodes)" /></div>
      {stage === 'setup' ? <div className="col" style={{ margin: 'auto 0', gap: 16 }}>
        {loscar ? <p className="center muted">{t('episode.info.oscar.mode.description')}</p> : !readOnly && <>
          <h3>{t('screen.practice.mode.selector.no.shuffle.title')}</h3>
          <div className="grid">{MODES.map((m) => <button key={m} className={`option center${saved.practiceMode === m && !saved.shuffleModes ? ' picked' : ''}`} onClick={() => updateSettings({ practiceMode: m, shuffleModes: false })}><Icon name={MODE[m].icon} size={32} /><br />{modeLabel(m)}</button>)}
            <button className={`option center${saved.shuffleModes ? ' picked' : ''}`} onClick={() => updateSettings({ shuffleModes: !saved.shuffleModes })}><Icon name="ic_shuffle_dialog" size={32} /><br />{t('screen.practice.header.mode.shuffle')}</button></div></>}
        <label className="item"><span className="grow">{t('screen.practice.modal.settings.show.virtual.companion.phrases')}</span><input type="checkbox" className="switch" checked={saved.subtitles} onChange={(x) => updateSettings({ subtitles: x.target.checked })} /></label>
      </div> : <div className="col center" style={{ margin: 'auto 0', gap: 14, alignItems: 'center' }}>
        {mine && <p className="phrase"><Phrase s={line} mode={loscar ? null : mode} heard={heard} show={show || stage === 'result'} /></p>}
        {mine && saved.translations && line.translation && <p className="muted">{line.translation}</p>}
        {mine && !loscar && stage === 'ready' && <div className="row"><button className="icon-btn" aria-label={t('screen.watch.header.play')} onClick={() => void listen(line)}><Icon name="ic_sound" size={32} /></button>
          <button className="icon-btn" aria-pressed={slow} aria-label={t('video.hint.slow.down')} onClick={() => setSlow(!slow)}><Icon name="ic_snail" size={32} color={slow ? 'var(--brand)' : undefined} /></button>
          {mode !== 'READ_SPEAK' && <button className="icon-btn" aria-label={t('chats.conversation.guided.speaking.meaning.hint')} onClick={() => setShow(!show)}><Icon name={MODE[mode].icon} size={32} /></button>}</div>}
      </div>}
      <div className="bottom center" style={{ minHeight: 150, justifyContent: 'flex-end' }}>
        {stage === 'setup' && <button className="btn block" onClick={() => void begin()}>{t('personalizing.button.start')}</button>}
        {(stage === 'ready' || stage === 'opening' || stage === 'speaking' || stage === 'checking') && !loscar && <><button className={`mic${stage === 'speaking' ? ' on' : ''}${stage === 'checking' || stage === 'opening' ? ' busy' : ''}`} disabled={stage === 'checking' || stage === 'opening'} aria-label={t('screen.pronunciation.tooltips.mic.tooltip')} onClick={() => void (stage === 'speaking' ? spoken() : speak())}>
          {stage === 'speaking' && <span className="halo" style={{ transform: `scale(${1.05 + Math.min(1, level * 2.5) * 0.7})` }} />}{stage === 'checking' || stage === 'opening' ? <span className="spinner" /> : <Icon name={stage === 'speaking' ? 'ic_stop' : 'ic_mic_40_white'} size={stage === 'speaking' ? 26 : 40} color={stage === 'speaking' ? '#fff' : '#111'} />}</button>
          {stage === 'ready' && <button className="btn text" onClick={() => { attempts.current.set(lineRef.current!.id, 99); void goOn(lineRef.current!); }}>{t('common.skip')}</button>}</>}
        {stage === 'result' && <div className="row"><button className="btn second grow" onClick={retry}>{t('common.try.again')}</button><button className="btn grow" onClick={() => void goOn(line!, audio.current?.ended)}>{t('screen.practice.guide.control.next')}</button></div>}
        {stage === 'saving' && <><div className="spinner" /><p className="muted">{t('web.checking')}</p></>}
        {loscar && stage === 'playing' && <><span className="row" style={{ justifyContent: 'center' }}><Icon name="ic_mic_40_white" size={28} color={mine ? 'var(--red)' : 'var(--text3)'} /><span style={{ width: 120 }}><Bar value={mine ? level * 2.5 : 0} color="var(--red)" /></span></span><p className="muted small">{Math.min(spokenCount, checks.current.length)}/{spokenCount}</p></>}
        {!loscar && stage === 'playing' && <p className="muted small">{done.current.size}/{spokenCount}</p>}
      </div>
      {leaving && <Confirm danger title={t('screen.practice.modal.exit.title')} text={t('screen.practice.modal.exit.description')} yes={t('screen.practice.modal.exit.button.close')} onYes={leave}
        onClose={() => { setLeaving(false); if (stageRef.current === 'playing' && alive.current) void audio.current?.play(); }} />}
    </Page>);
}

// ------------------------------------------------------------------ review
export function ReviewPage() {
  const id = Number(useParams().id);
  usePracticeTime();
  const { data, error } = useLoad(async () => {
    const e = await backend.speak.getEpisode(id);
    const parts = (await Promise.all(e.segmentProgress.map(async (p) => {
      const wav = await readRecording(p.file), s = e.segments.find((x) => x.id === p.segmentId);
      return wav && s ? { wav: wav.buffer as ArrayBuffer, at: s.startTime / 1000 } : null;
    }))).filter((x) => x !== null);
    const mine = URL.createObjectURL(await mixVoice(resolveMedia(e.audio)!, parts));
    return { e, mine, own: parts.length > 0 };
  }, [id]);
  const ref = useRef<HTMLAudioElement>(null);
  const [voice, setVoice] = useState<'mine' | 'native'>('mine');
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(false);
  useEffect(() => () => { if (data) URL.revokeObjectURL(data.mine); }, [data]);
  const change = (v: 'mine' | 'native') => {
    const a = ref.current!, at = a.currentTime, on = !a.paused;
    setVoice(v); a.src = v === 'mine' ? data!.mine : resolveMedia(data!.e.nativeAudio) ?? '';
    a.currentTime = at; if (on) void a.play();
  };
  if (!data) return <Page back title={t('screen.practice.review.title')}><Loading error={error} />{!error && <p className="center muted">{t('screen.practice.review.processing.label.0')}</p>}</Page>;
  const { e } = data, line = e.segments.find((s) => time * 1000 >= s.startTime && time * 1000 <= s.endTime + 300);
  const said = line && e.segmentProgress.find((p) => p.segmentId === line.id);
  const seek = (to: number) => { const a = ref.current!; a.currentTime = Math.max(0, Math.min(to, a.duration || 0)); setTime(a.currentTime); };
  return (
    <Page fill back title={e.name}>
      <audio ref={ref} src={data.mine} onTimeUpdate={(x) => setTime(x.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <div className="stage"><Pic src={e.cover} icon="ic_journey_episode_32" size={56} />{line?.text && <div className="subs">{line.recognition ? <Phrase s={line} mode={null} show heard={said && voice === 'mine' ? heardWords(said.recognizedText, line.text) : null} /> : line.text}</div>}</div>
      <div className="col" style={{ margin: 'auto 0', gap: 20 }}>
        <input type="range" min={0} max={e.duration} step={0.1} value={time} aria-label={t('screen.practice.review.title')} style={{ width: '100%', accentColor: 'var(--brand)' }} onChange={(x) => seek(Number(x.target.value))} />
        <div className="row between small muted"><span>{clock(time)}</span><span>{clock(e.duration)}</span></div>
        <div className="row" style={{ justifyContent: 'center', gap: 28 }}><button className="icon-btn" aria-label="-5 s" onClick={() => seek(time - 5)}><Icon name="ic_rewind_backward" size={36} /></button>
          <button className="mic" aria-label={t('screen.watch.header.play')} onClick={() => (playing ? ref.current!.pause() : void ref.current!.play())}><Icon name={playing ? 'ic_stop_intonation' : 'ic_play_black_24'} size={36} color="#111" /></button>
          <button className="icon-btn" aria-label="+5 s" onClick={() => seek(time + 5)}><Icon name="ic_rewind_forward" size={36} /></button></div>
        <div className="row"><button className={`btn grow${voice === 'mine' ? '' : ' second'}`} onClick={() => change('mine')}>{t('screen.practice.review.voice.my')}</button><button className={`btn grow${voice === 'native' ? '' : ' second'}`} onClick={() => change('native')}>{t('screen.practice.review.voice.actor')}</button></div>
        {!data.own && <p className="muted center small">{t('web.empty')}</p>}
      </div>
    </Page>);
}

// ------------------------------------------------------------------ tips and watch: read aloud, their videos are not in the pack
function Lesson({ segments, onFinish }: { segments: Segment[]; onFinish?: () => void }) {
  const [at, setAt] = useState<number | null>(null);
  const running = useRef(0);
  const lines = useMemo(() => segments.filter((s) => s.text.trim()), [segments]);
  useStopSound();
  useEffect(() => () => { running.current++; }, []);
  const run = async (from: number) => {
    const mine = ++running.current;
    for (let i = from; i < lines.length; i++) {
      setAt(i);
      void document.getElementById(`line${i}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const ok = await sayText(lines[i]!.text, { key: `lesson${mine}` });
      if (mine !== running.current) return;
      if (!ok) { setAt(null); return; }
    }
    setAt(null); onFinish?.();
  };
  if (!lines.length) return <p className="muted center" style={{ margin: 'auto' }}>{t('web.empty')}</p>;
  return (
    <>
      <p className="muted small" style={{ marginBottom: 12 }}>{t('web.video.text')}</p>
      <div className="list">{lines.map((s, i) => <div key={s.id} id={`line${i}`} className="item" style={{ outline: at === i ? '2px solid var(--brand)' : undefined }}>
        <button className="grow" onClick={() => void run(i)}>{s.text}{s.translation && <><br /><span className="muted small">{s.translation}</span></>}</button>{s.recognition && <Repeat text={s.text} />}</div>)}</div>
      <div className="bottom"><button className="btn block" onClick={() => { if (at === null) void run(0); else { running.current++; stopPlaying(); setAt(null); } }}><Icon name={at === null ? 'ic_play_black_24' : 'ic_stop'} size={20} color="#111" />{at === null ? t('screen.watch.header.play') : t('web.offline.stop')}</button></div>
    </>);
}
/** A phrase of a tip to repeat. */
function Repeat({ text }: { text: string }) {
  const [quality, setQuality] = useState<number | null>(null);
  const speaking = useSpeaking(async (pcm) => { const w = heardWords(await transcribe(pcm), text); const q = w.filter(Boolean).length / Math.max(1, w.length) * 100; setQuality(q); if (q === 100) cheer(); });
  return <button className="icon-btn" disabled={speaking.state === 'checking' || speaking.state === 'starting'} aria-label={t('screen.pronunciation.tooltips.mic.tooltip')} onClick={() => (speaking.state === 'recording' ? speaking.stop() : void speaking.start({ maxMs: phraseTimeout(text), endOfSpeechMs: 2000 }))}>
    {quality !== null && speaking.state === 'idle' ? <Ring value={quality / 100} size={36} color={scoreColor(quality)} /> : <Icon name={speaking.state === 'recording' ? 'ic_stop' : 'ic_mic_30'} color={speaking.state === 'recording' ? 'var(--red)' : undefined} />}</button>;
}

export function TipsPage() {
  const id = Number(useParams().id);
  usePracticeTime();
  const { data, error, reload } = useLoad(() => backend.speak.getEpisodeTips(id), [id]);
  const [open, setOpen] = useState<number | null>(null);
  const tip = data?.tips.find((x) => x.id === open);
  useEffect(() => { if (data?.tips.length === 1) setOpen(data.tips[0]!.id); }, [data]);
  if (!data) return <Page back title={t('content.kind.tips')}><Loading error={error} /></Page>;
  if (tip) return <Page fill back={data.tips.length > 1 ? () => setOpen(null) : true} title={tip.name}><Lesson key={tip.id} segments={tip.segments} onFinish={() => { void backend.speak.saveTipProgress(tip.id).then(reload); }} /></Page>;
  return (
    <Page back title={data.episodeName ?? t('content.kind.tips')}>
      <p className="muted" style={{ marginBottom: 16 }}>{t('episode.info.tips.description')}</p>
      <div className="list">{data.tips.map((x) => <button key={x.id} className="item" style={{ padding: 16 }} onClick={() => setOpen(x.id)}><Icon name="ic_tips_icon" /><span className="grow strong">{x.name}</span>{x.completed ? <Icon name="ic_green_tick_in_circle_24" /> : <span className="muted small">{clock(x.duration)}</span>}</button>)}</div>
      {!data.tips.length && <p className="muted">{t('web.empty')}</p>}
    </Page>);
}
export function WatchPage() {
  const id = Number(useParams().id);
  usePracticeTime();
  const { data, error } = useLoad(() => backend.misc.getWatchLesson(id), [id]);
  if (data === undefined) return <Page back title={t('content.kind.watch')}><Loading error={error} /></Page>;
  return <Page fill back title={data?.name ?? t('content.kind.watch')}><Pic src={data?.cover} icon="ic_journey_video_32" size={56} style={{ aspectRatio: '16/9', borderRadius: 24, marginBottom: 16 }} /><Lesson segments={data?.segments ?? []} /></Page>;
}
