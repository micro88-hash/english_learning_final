/** Recording the learner, for every screen where one speaks. */
import { effect, MicrophoneError, startRecording, stopPlaying, type Recording, type RecordingOptions } from '@lola/speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from './i18n.ts';
import { Icon, toast } from './ui.tsx';

/** `starting`: the microphone was asked for, but it does not record yet. */
export type SpeakState = 'idle' | 'starting' | 'recording' | 'checking';

/**
 * `check` gets the recording. While it works the state is "checking"; when it fails the learner is told and can try again.
 */
export function useSpeaking(check: (pcm: Float32Array) => Promise<void>) {
  const [state, setState] = useState<SpeakState>('idle');
  const [level, setLevel] = useState(0);
  const recording = useRef<Recording | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const run = useRef(check); run.current = check;
  useEffect(() => { alive.current = true; return () => { alive.current = false; recording.current?.cancel(); }; }, []);

  const start = useCallback(async (options: RecordingOptions = {}) => {
    if (busy.current) return;
    busy.current = true;
    stopPlaying();
    setState('starting');
    let open = false;
    try {
      const r = await startRecording({ ...options, onLevel: (l, s) => { if (alive.current) { if (!open) { open = true; setState('recording'); } setLevel(l); } options.onLevel?.(l, s); } });
      recording.current = r;
      if (!alive.current) { r.cancel(); return; }
      const pcm = await r.result;
      setLevel(0);
      if (!pcm || !alive.current) return;
      if (pcm.length < 4800) { toast(t('web.nothing_heard')); return; } // under 0.3 s: a double press
      setState('checking');
      await run.current(pcm);
    } catch (e) {
      console.error(e);
      if (alive.current) toast(e instanceof MicrophoneError ? t(e.denied ? 'web.mic.denied' : 'web.mic.failed') : t('web.speech.failed'));
    } finally {
      recording.current = null; busy.current = false;
      if (alive.current) setState('idle');
    }
  }, []);
  const stop = useCallback(() => recording.current?.stop(), []);
  const cancel = useCallback(() => recording.current?.cancel(), []);
  return { state, level, start, stop, cancel };
}

export function Mic({ speaking, options, disabled, label }: { speaking: ReturnType<typeof useSpeaking>; options?: RecordingOptions | (() => RecordingOptions); disabled?: boolean; label?: string }) {
  const { state, level, start, stop } = speaking;
  const on = state === 'recording', busy = state === 'checking' || state === 'starting';
  return (
    <div className="center">
      <button className={`mic${on ? ' on' : ''}${busy ? ' busy' : ''}`} disabled={disabled || busy} aria-label={on ? t('web.recording') : t('screen.pronunciation.tooltips.mic.tooltip')}
        onClick={() => { if (on) stop(); else void start(typeof options === 'function' ? options() : options); }}>
        {on && <span className="halo" style={{ transform: `scale(${1.05 + Math.min(1, level * 2.5) * 0.7})` }} />}
        {busy ? <span className="spinner" /> : <Icon name={on ? 'ic_stop' : 'ic_mic_40_white'} size={on ? 26 : 40} color={on ? '#fff' : '#111'} />}
      </button>
      <p className="muted small" style={{ marginTop: 10, minHeight: 20 }}>{on ? t('web.recording') : state === 'checking' ? t('web.checking') : state === 'starting' ? '\u00a0' : label ?? t('screen.pronunciation.tooltips.mic.tooltip')}</p>
    </div>
  );
}
export const cheer = () => effect('pronunciation_success.wav');
export const oops = () => effect('mistake_sound.wav');
