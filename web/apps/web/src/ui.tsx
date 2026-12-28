/** The building blocks of the screens. */
import { resolveMedia } from '@lola/platform';
import { onPlaying, play, playingKey, stopPlaying, voiceUrl } from '@lola/speech';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type DependencyList, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { backend } from './backend.ts';
import { t } from './i18n.ts';
import { ICONS } from './icons.generated.ts';

// ------------------------------------------------------------------ data
export type Loaded<T> = { data: T; error?: undefined } | { data?: undefined; error?: Error };
/** Loads data for a screen. `reload` loads it again and keeps the old data on the screen until then. */
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList): { data: T | undefined; error: Error | undefined; reload: () => void; set: (v: T) => void } {
  const [state, setState] = useState<{ data?: T; error?: Error }>({});
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    load().then((data) => alive && setState({ data }), (e: unknown) => { console.error(e); if (alive) setState({ error: e instanceof Error ? e : new Error(String(e)) }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data: state.data, error: state.error, reload: () => setN((x) => x + 1), set: (data) => setState({ data }) };
}
export function Loading({ error }: { error?: Error | undefined }) {
  if (error) return <div className="loading center col"><p>{t('web.speech.failed')}</p><p className="muted small">{error.message}</p></div>;
  return <div className="loading"><div className="spinner" /></div>;
}

/** The time a practice screen is open counts as practice ("Lord of Time"). */
export function usePracticeTime(): void {
  useEffect(() => {
    let seconds = 0;
    const save = () => { if (seconds) { const s = seconds; seconds = 0; backend.progress.addActivityTime(s).catch(console.error); } };
    const timer = setInterval(() => { if (!document.hidden) seconds++; if (seconds >= 30) save(); }, 1000);
    return () => { clearInterval(timer); save(); };
  }, []);
}

// ------------------------------------------------------------------ pictures
export function Icon({ name, size = 24, color, style }: { name: string; size?: number; color?: string; style?: CSSProperties }) {
  const icon = ICONS[name];
  if (!icon) return null;
  return <svg aria-hidden width={size} height={size} viewBox={`0 0 ${icon[0]} ${icon[1]}`} style={{ color, flex: 'none', ...style }} dangerouslySetInnerHTML={{ __html: icon[2] }} />;
}
/** A picture of the content pack. Without a local file the icon stays. */
export function Pic({ src, icon = 'ic_ai_stars_white_24', size = 28, className = '', style }: { src: string | null | undefined; icon?: string; size?: number; className?: string; style?: CSSProperties }) {
  const url = resolveMedia(src);
  const [failed, setFailed] = useState<string | null>(null), [loaded, setLoaded] = useState<string | null>(null);
  return (
    <div className={`pic ${className}`} style={style}>
      {(!url || loaded !== url) && <Icon name={icon} size={size} />}
      {url && failed !== url && <img src={url} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />}
    </div>
  );
}
export function Lottie({ name, loop = true, style, onDone }: { name: string; loop?: boolean; style?: CSSProperties; onDone?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    let alive = true, stop = () => {};
    void Promise.all([import('lottie-web/build/player/lottie_light'), backend.misc.getAssetJson(name)]).then(([m, animationData]) => {
      if (!alive || !ref.current || !animationData) return;
      const a = m.default.loadAnimation({ container: ref.current, renderer: 'svg', loop, autoplay: true, animationData });
      a.addEventListener('complete', () => done.current?.());
      stop = () => a.destroy();
    }).catch(console.error);
    return () => { alive = false; stop(); };
  }, [name, loop]);
  return <div ref={ref} style={style} aria-hidden />;
}

// ------------------------------------------------------------------ frame
export function Page({ title, back, right, wide, fill, children }: { title?: ReactNode; back?: boolean | (() => void); right?: ReactNode; wide?: boolean; fill?: boolean; children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  // without a page before this one (a reload, a link) "back" goes to the start
  const goBack = typeof back === 'function' ? back : () => (location.key === 'default' ? navigate('/', { replace: true }) : navigate(-1));
  return (
    <div className={`page${wide ? ' wide' : ''}${fill ? ' fill' : ''}`}>
      <header>
        {back && <button className="icon-btn" aria-label={t('common.back')} onClick={goBack}><Icon name="ic_arrow_back_white_24" /></button>}
        <h1>{title}</h1>{right}
      </header>
      <div className="body">{children}</div>
    </div>
  );
}
export function Section({ title, more, children }: { title: ReactNode; more?: ReactNode; children: ReactNode }) {
  return <section><div className="title"><h2>{title}</h2>{more}</div>{children}</section>;
}
export function Bar({ value, color }: { value: number; color?: string }) {
  const percent = Math.max(0, Math.min(100, value * 100));
  return <div className="bar" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%`, background: color }} /></div>;
}
export function Ring({ value, size = 96, label, color = 'var(--brand)' }: { value: number; size?: number; label?: ReactNode; color?: string }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffffff1c" strokeWidth={7} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))} style={{ transition: 'stroke-dashoffset .6s' }} />
      </svg>
      <b style={{ fontSize: size / 4 }}>{label ?? `${Math.round(value * 100)}%`}</b>
    </div>
  );
}
export const scoreColor = (percent: number) => (percent >= 80 ? 'var(--green)' : percent >= 50 ? 'var(--yellow)' : 'var(--red)');
export const levelName = (level: string | null | undefined) => {
  switch (level) {
    case 'BEGINNER': return t('english.level.beginner');
    case 'INTERMEDIATE': return t('english.level.intermediate');
    case 'ADVANCED': return t('english.level.advanced');
    case 'GUIDED_SPEAKING': return t('content.kind.guided.speaking');
    default: return level ?? '';
  }
};

export function Sheet({ onClose, title, children }: { onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return (
    <div className="sheet-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet col" role="dialog" aria-modal tabIndex={-1} ref={ref} style={{ outline: 'none' }}>{title && <h2>{title}</h2>}{children}</div>
    </div>
  );
}
/** A question with two answers. */
export function Confirm({ title, text, yes, danger, onYes, onClose }: { title: ReactNode; text?: ReactNode; yes: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet onClose={onClose} title={title}>{text && <p className="muted">{text}</p>}
      <button className={`btn block${danger ? ' danger' : ''}`} onClick={() => { onClose(); onYes(); }}>{yes}</button>
      <button className="btn second block" onClick={onClose}>{t('common.cancel')}</button></Sheet>
  );
}

let toastText: string | null = null, toastTimer = 0;
const toastListeners = new Set<() => void>();
export function toast(text: string): void {
  toastText = text; clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastText = null; toastListeners.forEach((l) => l()); }, 3500);
  toastListeners.forEach((l) => l());
}
export function Toasts() {
  const text = useSyncExternalStore((l) => { toastListeners.add(l); return () => { toastListeners.delete(l); }; }, () => toastText);
  return text ? <div className="toast" role="status">{text}</div> : null;
}

// ------------------------------------------------------------------ sound
export const usePlaying = () => useSyncExternalStore(onPlaying, playingKey);
/** Speaks a text, or plays its recording when there is a local one. */
export function sayText(text: string, o: { audio?: string | null; voice?: string; slow?: boolean; key?: string } = {}): Promise<boolean> {
  return play(resolveMedia(o.audio) ?? voiceUrl(text, o.voice), { key: o.key ?? text, rate: o.slow ? 0.75 : 1 });
}
export function SayButton({ text, audio, voice, slow, size = 24, label }: { text: string; audio?: string | null; voice?: string; slow?: boolean; size?: number; label?: string }) {
  const key = `${slow ? 'slow' : 'say'}|${voice ?? ''}|${text}`;
  const on = usePlaying() === key;
  return (
    <button className="icon-btn" aria-label={label ?? t('screen.watch.header.play')} aria-pressed={on} onClick={(e) => { e.stopPropagation(); if (on) stopPlaying(); else void sayText(text, { audio, voice, slow, key }); }}>
      <Icon name={on ? 'ic_stop_intonation' : slow ? 'ic_snail' : 'ic_sound'} size={size} color={on ? 'var(--brand)' : undefined} />
    </button>
  );
}
/** Sounds stop when the screen is left. */
export function useStopSound(): void { useEffect(() => stopPlaying, []); }

/** Colors parts of a text. Later spans win. */
export function Marked({ text, spans }: { text: string; spans: { start: number; end: number; className: string }[] }) {
  const classes: string[] = new Array<string>(text.length).fill('');
  for (const s of spans) for (let i = Math.max(0, s.start); i < s.end && i < text.length; i++) classes[i] = s.className;
  const out: ReactNode[] = [];
  for (let i = 0; i < text.length;) {
    let j = i + 1;
    while (j < text.length && classes[j] === classes[i]) j++;
    out.push(classes[i] ? <span key={i} className={classes[i]}>{text.slice(i, j)}</span> : text.slice(i, j));
    i = j;
  }
  return <>{out}</>;
}
