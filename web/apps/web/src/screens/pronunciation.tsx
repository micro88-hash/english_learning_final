/** Pronunciation cards. Port of PronunciationInteractor and PronunciationDetailsInteractor. */
import type { Phrase, TranscriptionElementInfo } from '@lola/data';
import { contentUrl, readRecording, saveRecording } from '@lola/platform';
import { play, processScore, release, scorePronunciation, stopPlaying, toWav, warmUp, type ProcessedScore } from '@lola/speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { BEGINNER_SENSITIVITY, END_OF_SPEECH_MS, phraseTimeout, sensitivity, SENSITIVITY, updateSettings, useSettings } from '../settings.ts';
import { cheer, Mic, useSpeaking } from '../speaking.tsx';
import { Icon, Loading, Marked, Page, Pic, Ring, SayButton, scoreColor, Sheet, usePlaying, usePracticeTime, useLoad, useStopSound } from '../ui.tsx';
import { useJourneyItem } from './journey.tsx';

/** StringExt.cleaned */
export const cleaned = (s: string | null | undefined) => (s ?? '').replace(/[ˈˌ()]/g, '').replace(/\s{2,}/g, ' ').trim();

/** Scores a recording, saves the progress of the phrase and returns the colored transcription. */
export async function scorePhrase(phraseId: number, transcription: string, pcm: Float32Array, level = sensitivity()): Promise<ProcessedScore & { audio: string; fluency: number }> {
  const target = cleaned(transcription);
  const beginner = level === BEGINNER_SENSITIVITY;
  const r = await scorePronunciation(pcm, target);
  const result = processScore(target, level, r.char_levels_probs);
  const audio = await saveRecording(`audio-files/local/pronunciation/${phraseId}.wav`, await toWav(pcm));
  await backend.speak.savePhraseProgress(phraseId, {
    pronunciationQuality: result.score, fluencyQuality: r.fluency, intonationQuality: r.intonation, results: r.result, phonemesProbabilities: r.char_levels_probs,
    englishLevel: beginner ? 'INTERMEDIATE' : 'ADVANCED', audioFile: audio,
  });
  return { ...result, audio, fluency: r.fluency };
}
export async function playRecording(path: string | null | undefined, key: string): Promise<boolean> {
  const wav = await readRecording(path);
  if (!wav) return false;
  const url = URL.createObjectURL(new Blob([wav as BlobPart], { type: 'audio/wav' }));
  try { return await play(url, { key }); } finally { URL.revokeObjectURL(url); }
}
export const spansOf = (s: ProcessedScore) => [...s.good.map((x) => ({ ...x, className: 'good' })), ...s.weak.map((x) => ({ ...x, className: 'weak' })), ...s.bad.map((x) => ({ ...x, className: 'bad' }))];

const saved = (p: Phrase): ProcessedScore | null => (p.progress?.phonemesProbabilities
  ? processScore(cleaned(p.info.transcription), p.progress.englishLevel === 'INTERMEDIATE' ? BEGINNER_SENSITIVITY : SENSITIVITY, p.progress.phonemesProbabilities) : null);

export function PronunciationPage() {
  const { packId, episodeId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const journey = useJourneyItem();
  usePracticeTime(); useStopSound();
  const { beginnerModel } = useSettings();
  const { data, error } = useLoad(async () => {
    const [phrases, elements] = await Promise.all([
      packId ? backend.speak.getPhrasesByPack(Number(packId)) : backend.speak.getPhrasesByEpisode(Number(episodeId)).then((p) => ({ pack: null, phrases: p })),
      backend.speak.getTranscriptionElements()]);
    return { ...phrases, elements };
  }, [packId, episodeId]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Record<number, ProcessedScore & { audio: string | null }>>({});
  const [details, setDetails] = useState(false);
  const [hard, setHard] = useState(false);
  const misses = useRef(0);
  useEffect(() => { void warmUp.pronunciation().catch(console.error); return () => release.pronunciation(); }, []);
  useEffect(() => {
    if (!data) return;
    setResults(Object.fromEntries(data.phrases.flatMap((p) => { const s = saved(p); return s ? [[p.info.id, { ...s, audio: p.progress!.audioFile }]] : []; })));
    const start = Number(params.get('phrase'));
    const open = start ? data.phrases.findIndex((p) => p.info.id === start) : data.phrases.findIndex((p) => !p.progress);
    setIndex(Math.max(0, open));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const phrase = data?.phrases[index], result = phrase && results[phrase.info.id];
  const speaking = useSpeaking(async (pcm) => {
    const r = await scorePhrase(phrase!.info.id, phrase!.info.transcription!, pcm);
    setResults((x) => ({ ...x, [phrase!.info.id]: r }));
    if (r.score === 100) cheer();
    else if (!beginnerModel && ++misses.current === 3) setHard(true);
  });
  const go = (i: number) => { speaking.cancel(); stopPlaying(); setIndex(i); };
  const close = async () => { await journey.finish(); if (journey.id) navigate('/journey', { replace: true }); else navigate(-1); };
  if (!data) return <Page back title={t('content.kind.pronunciation')}><Loading error={error} /></Page>;
  if (!phrase) return <Page back title={t('content.kind.pronunciation')}><p className="muted">{t('web.empty')}</p></Page>;
  const text = phrase.info.text, transcription = cleaned(phrase.info.transcription), last = index === data.phrases.length - 1;
  return (
    <Page fill back={() => void close()} title={data.pack?.title ?? t('content.kind.pronunciation')} right={<>
      <span className="muted">{index + 1}/{data.phrases.length}</span>
      <button className="chip" onClick={() => updateSettings({ beginnerModel: !beginnerModel })} title={t('screen.pronunciation.modal.subtitle.label')}>{beginnerModel ? t('screen.pronunciation.difficulty.switcher.regular.label') : t('screen.pronunciation.score.header')}</button></>}>
      <div className="col center" style={{ alignItems: 'center', margin: 'auto', padding: '16px 0', gap: 18, width: '100%' }} key={phrase.info.id}>
        <Mouth playing={`say||${text}`} cover={phrase.info.coverImage} />
        <p className="phrase">{text}</p>
        <p className="ipa" lang="en-fonipa">{result ? <Marked text={result.transcription} spans={spansOf(result)} /> : transcription}</p>
        {phrase.info.translation && <p className="muted">{phrase.info.translation}</p>}
        <div className="row"><SayButton text={text} audio={phrase.info.audio} size={32} /><SayButton text={text} audio={phrase.info.audio} slow size={32} label={t('video.hint.slow.down')} />
          {result?.audio && <Replay path={result.audio} />}</div>
        <div style={{ minHeight: 92 }}>{result && <button onClick={() => setDetails(true)} aria-label={t('screen.pronunciation.tooltips.pronunciation.tooltip')}><Ring value={result.score / 100} color={scoreColor(result.score)} size={88} /></button>}</div>
      </div>
      <div className="bottom">
        <Mic speaking={speaking} options={() => ({ maxMs: phraseTimeout(transcription), endOfSpeechMs: END_OF_SPEECH_MS })} />
        <div className="row"><button className="btn second" disabled={index === 0} onClick={() => go(index - 1)}>{t('common.back')}</button>
          <button className={`btn grow${result ? '' : ' second'}`} onClick={() => (last ? void close() : go(index + 1))}>{last ? t('web.finish') : t('screen.practice.guide.control.next')}</button></div>
      </div>
      {details && result && <Details result={result} text={text} elements={data.elements} onClose={() => setDetails(false)} />}
      {hard && <Sheet title={t('screen.pronunciation.modal.title.label')} onClose={() => setHard(false)}><p className="muted">{t('screen.pronunciation.modal.subtitle.label')}</p>
        <button className="btn block" onClick={() => { updateSettings({ beginnerModel: true }); setHard(false); }}>{t('screen.pronunciation.difficulty.switcher.regular.label')}</button></Sheet>}
    </Page>
  );
}

export function Replay({ path }: { path: string }) {
  const key = `rec|${path}`, on = usePlaying() === key;
  return <button className="icon-btn" aria-label={t('screen.pronunciation.tooltips.listen.record.tooltip')} aria-pressed={on} onClick={() => (on ? stopPlaying() : void playRecording(path, key))}>
    <Icon name={on ? 'ic_stop_intonation' : 'ic_play_48'} size={32} color={on ? 'var(--brand)' : undefined} /></button>;
}

/** The mouth moves while the native speaker talks. */
function Mouth({ playing, cover }: { playing: string; cover: string | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const key = usePlaying();
  const on = key === playing || key === playing.replace('say|', 'slow|');
  useEffect(() => { const v = ref.current; if (!v) return; if (on) { v.playbackRate = key?.startsWith('slow') ? 0.75 : 1; v.play().catch(() => undefined); } else { v.pause(); v.currentTime = 0; } }, [on, key]);
  if (cover) return <Pic src={cover} style={{ width: 'min(100%, 320px)', aspectRatio: '16/10', borderRadius: 24 }} />;
  return <video ref={ref} src={contentUrl('video/video_mouth.mp4')} muted loop playsInline preload="auto" style={{ width: 'min(100%, 280px)', aspectRatio: '16/10', objectFit: 'cover', borderRadius: 24, background: '#000' }} />;
}

/** The sounds that were not right, with an example word for each. */
function Details({ result, text, elements, onClose }: { result: ProcessedScore; text: string; elements: TranscriptionElementInfo[]; onClose: () => void }) {
  const sounds = useMemo(() => {
    const byLength = [...elements].sort((a, b) => b.symb.length - a.symb.length);
    const color = (i: number) => (result.bad.some((s) => i >= s.start && i < s.end) ? 'bad' : result.weak.some((s) => i >= s.start && i < s.end) ? 'weak' : '');
    const found = new Map<string, { e: TranscriptionElementInfo; color: string }>();
    for (let i = 0; i < result.transcription.length;) {
      const e = byLength.find((x) => result.transcription.startsWith(x.symb, i));
      const n = e?.symb.length ?? 1;
      const c = [...Array(n).keys()].map((k) => color(i + k));
      const worst = c.includes('bad') ? 'bad' : c.includes('weak') ? 'weak' : '';
      if (e && worst && found.get(e.symb)?.color !== 'bad') found.set(e.symb, { e, color: worst });
      i += n;
    }
    return [...found.values()];
  }, [result, elements]);
  return (
    <Sheet title={t('screen.pronunciation.score.title')} onClose={onClose}>
      <div className="row"><Ring value={result.score / 100} color={scoreColor(result.score)} /><div className="grow"><p className="phrase" style={{ fontSize: 20 }}>{text}</p><p className="ipa"><Marked text={result.transcription} spans={spansOf(result)} /></p></div></div>
      <div className="list">{sounds.map(({ e, color }) => (
        <div className="item" key={e.symb}><Pic src={e.watchImageCover} icon="ic_pronunciation_icon" /><b className={color} style={{ fontSize: 22, minWidth: 44 }}>{e.symb}</b><span className="grow muted">{e.example}</span>{e.example && <SayButton text={e.example} />}</div>))}</div>
      <button className="btn block" onClick={onClose}>{t('common.try.again')}</button>
    </Sheet>
  );
}
