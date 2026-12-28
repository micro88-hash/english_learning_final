/** The Journey tab: the path of units and items. */
import { journeyChatDifficulty, type AchievementItem, type JourneyItem, type StreakDay } from '@lola/data';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams, type NavigateFunction } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { settings, updateSettings } from '../settings.ts';
import { resolveMedia } from '@lola/platform';
import { Bar, Icon, Loading, Page, Pic, Sheet, toast, useLoad } from '../ui.tsx';

export const KINDS: Record<string, { icon: string; color: string; label: () => string }> = {
  WORDS: { icon: 'ic_journey_new_words_32', color: 'var(--words)', label: () => t('content.kind.new.words') },
  WORDS_IN_PROGRESS: { icon: 'ic_journey_review_words_32', color: 'var(--words)', label: () => t('content.kind.review.words') },
  EPISODES: { icon: 'ic_journey_episode_32', color: 'var(--episodes)', label: () => t('content.kind.episode') },
  TIPS: { icon: 'ic_journey_tips_32', color: 'var(--episodes)', label: () => t('content.kind.tips') },
  PHRASES: { icon: 'ic_journey_pronunciation_32', color: 'var(--pronunciation)', label: () => t('content.kind.pronunciation') },
  WATCH_VIDEO: { icon: 'ic_journey_video_32', color: 'var(--watch)', label: () => t('content.kind.watch') },
  CHATS: { icon: 'ic_journey_chats_32', color: 'var(--chats)', label: () => t('content.kind.chat') },
  GUIDED: { icon: 'ic_journey_guided_speaking_32', color: 'var(--chats)', label: () => t('content.kind.guided.speaking') },
  FREE_SPEAKING: { icon: 'ic_journey_free_speaking_32', color: 'var(--chats)', label: () => t('content.kind.free.speaking') },
};
const kindOf = (item: JourneyItem) => KINDS[item.type === 'CHATS' && item.isGuidedSpeaking ? 'GUIDED' : item.type]!;

/** Port of JourneyInteractor.openJourneyItem. */
export async function openJourneyItem(item: JourneyItem, navigate: NavigateFunction): Promise<void> {
  if (item.state === 'FUTURE') { toast(t('screen.journey.locked.content.hint.text')); return; }
  const j = `journey=${item.itemId}`;
  switch (item.type) {
    case 'WORDS': navigate(item.started ? `/words/practice?${j}&type=WORDS` : `/words/learn?${j}`); break;
    case 'WORDS_IN_PROGRESS': navigate(`/words/practice?${j}&type=WORDS_IN_PROGRESS`); break;
    case 'EPISODES': navigate(`/episode/${item.id}/practice?${j}&unit=${item.unitId}${item.isLoscarMode ? '&loscar=1' : ''}${item.useReadAndSpeakMode ? '&read=1' : ''}${item.improveEpisodesPronunciation ? '&improve=1' : ''}`); break;
    case 'PHRASES': navigate(`/pronunciation/pack/${item.id}?${j}`); break;
    case 'CHATS': navigate(`/chat/${item.id}/${journeyChatDifficulty(item)}?${j}`); break;
    case 'FREE_SPEAKING': navigate(`/tutor/${item.id}?${j}`); break;
    // as on Android these are done when they are opened
    case 'TIPS': await backend.journey.completeJourneyItem(item.itemId); navigate(`/episode/${item.id}/tips?${j}`); break;
    case 'WATCH_VIDEO': await backend.journey.completeJourneyItem(item.itemId); navigate(`/watch/${item.id}?${j}`); break;
  }
}

/** For the practice screens: the Journey item they were opened from, and closing it when the practice is passed. */
export function useJourneyItem() {
  const [params] = useSearchParams();
  const id = Number(params.get('journey')) || null;
  return {
    id, unitId: Number(params.get('unit')) || null,
    finish: async () => { if (id) await backend.journey.completeJourneyItemIfFinished(id); },
    complete: async () => { if (id) await backend.journey.completeJourneyItem(id); },
  };
}

export function JourneyPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const section = Number(params.get('section')) || undefined;
  const { data, error } = useLoad(() => backend.journey.getJourney(section), [section]);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!data) return;
    current.current?.scrollIntoView({ block: 'center' });
    // a unit was completed since the Journey was shown last
    const seen = sessionStorage.getItem('lola.units');
    sessionStorage.setItem('lola.units', String(data.unitsPassedCount));
    if (seen !== null && data.unitsPassedCount > Number(seen)) navigate(`/journey/unit-completed?count=${data.unitsPassedCount}`);
  }, [data, navigate]);
  if (!data) return <Page title={t('screen.journey.header')}><Loading error={error} /></Page>;
  const items = data.section.units.flatMap((u) => u.items), done = items.filter((i) => i.state === 'COMPLETED').length;
  // the pictures of the sections are not in the content pack
  const cover = resolveMedia(data.section.image) ? data.section.image : items.find((i) => resolveMedia(i.coverImage))?.coverImage;
  return (
    <Page title={data.section.name} right={<>
      <Link to="/profile" className="chip" aria-label={t('achievements.streak.power.title')} style={{ textDecoration: 'none' }}><Icon name="ic_flame_40" size={20} style={{ filter: data.streakActivated ? undefined : 'grayscale(1)' }} />{data.streaksCount}</Link>
      <Link to="/journey/settings" className="icon-btn" aria-label={t('screen.settings.journey.settings')}><Icon name="ic_setting" /></Link>
      <Link to="/profile" className="icon-btn" aria-label={t('screen.profile.header')}><Icon name="ic_profile" /></Link>
    </>}>
      <Link to="/journey/sections" className="hero" style={{ textDecoration: 'none' }}>
        <Pic src={cover} style={{ width: 72, height: 72, borderRadius: 18 }} icon="ic_nav_journey" />
        <div className="grow col" style={{ gap: 8 }}><h2>{data.section.name}</h2><Bar value={items.length ? done / items.length : 0} /><span className="small muted">{done}/{items.length} · {t('screen.journey.view.all.sections')}</span></div>
        <Icon name="ic_chevron_right" />
      </Link>
      {data.section.units.map((u, i) => (
        <div className="unit" key={u.id}>
          <h2>{u.name || `${i + 1}`}{u.completed && ' ✓'}</h2>
          <div className="path">
            {u.items.map((item) => {
              const k = kindOf(item);
              return (
                <button key={item.itemId} ref={item.state === 'CURRENT' ? current : undefined} className={`node ${item.state}`} style={{ '--c': k.color } as React.CSSProperties}
                  onClick={() => void openJourneyItem(item, navigate)}>
                  <span className="disc"><Pic src={item.largePreviewImage ?? item.coverImage} icon={k.icon} size={32} />
                    {item.state === 'COMPLETED' && <Icon name="ic_tick_in_green_circle_32" size={28} style={{ position: 'absolute', right: -6, bottom: -4 }} />}
                    {item.state === 'FUTURE' && <Icon name="ic_lock_grey_24" size={24} style={{ position: 'absolute', right: -4, bottom: -4 }} />}
                  </span>
                  <span className="kind row" style={{ gap: 6 }}><Icon name={k.icon} size={16} color={item.state === 'FUTURE' ? undefined : k.color} />{k.label()}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {items.length === 0 && <p className="center muted">{t('screen.journey.settings.no.lessons')}</p>}
      {data.next && (
        <div className="card row" style={{ opacity: .7 }}>
          <Pic src={data.next.image} style={{ width: 64, height: 64, borderRadius: 16 }} icon="ic_lock_grey_24" />
          <div className="grow"><h3>{data.next.name}</h3><p className="muted small">{data.next.description}</p><p className="muted small">{t('web.lessons', data.next.numberOfItems)}</p></div>
        </div>
      )}
      <News />
    </Page>
  );
}

const RESULTS = {
  PRONUNCIATION_GURU: ['achievements.pronunciation.guru.title', 'achievements.pronunciation.guru.result', 'common.plural.phrases'], LORD_OF_TIME: ['achievements.lord.of.time.title', 'achievements.lord.of.time.result', 'common.plural.minutes'],
  SPEAKING_MASTER: ['achievements.speaking.master.title', 'achievements.speaking.master.result', 'common.plural.unique.words'], STREAKS_POWER: ['achievements.streak.power.title', 'achievements.streak.power.result', 'common.plural.days'],
  UNSPEAKABLE: ['achievements.word.wizard.title', null, 'common.plural.words.learned'],
} as const;
export const achievementTitle = (a: AchievementItem) => t(RESULTS[a.type][0]);
export const achievementResult = (a: AchievementItem) => { const [, text, plural] = RESULTS[a.type], amount = t(plural, a.amount); return text ? t(text, amount) : amount; };

/** New awards, and the first practice of a day. */
export function News() {
  const [award, setAward] = useState<AchievementItem[]>([]);
  const [streak, setStreak] = useState<{ current: number; week: StreakDay[] } | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [items, s] = await Promise.all([backend.progress.takeNewAchievements(), backend.progress.getStreak()]);
      if (!alive) return;
      setAward(items);
      const today = s.week.findLast((d) => d.state === 'ACTIVE')?.date ?? '';
      if (s.today && settings().streakShown !== today) { updateSettings({ streakShown: today }); setStreak(s); }
    })().catch(console.error);
    return () => { alive = false; };
  }, []);
  if (streak) {
    return (
      <Sheet onClose={() => setStreak(null)}>
        <div className="center col" style={{ alignItems: 'center' }}><Icon name="ic_flame_40" size={96} /><h1>{streak.current}</h1><p className="muted">{t('screen.my.progress.streak.days.label')}</p></div>
        <Week days={streak.week} />
        <button className="btn block" onClick={() => setStreak(null)}>{t('common.continue')}</button>
      </Sheet>
    );
  }
  const a = award[0];
  if (!a) return null;
  return (
    <Sheet onClose={() => setAward(award.slice(1))}>
      <div className="center col" style={{ alignItems: 'center' }}>
        <h1>{t('screen.congratulations.header.label')}</h1><p className="muted">{t('screen.congratulations.subtitle.label')}</p>
        <Pic src={a.image} style={{ width: 200, height: 200, borderRadius: 32, background: 'none' }} icon="ic_crown" size={64} /><h2>{achievementTitle(a)}</h2><p className="muted">{achievementResult(a)}</p>
      </div>
      <button className="btn block" onClick={() => setAward(award.slice(1))}>{t('common.continue')}</button>
    </Sheet>
  );
}
export function Week({ days }: { days: StreakDay[] }) {
  return <div className="week">{days.map((d) => <div key={d.date}><i className={d.state}>{d.state === 'ACTIVE' ? '✓' : ''}</i>{new Date(`${d.date}T12:00`).toLocaleDateString(document.documentElement.lang, { weekday: 'short' })}</div>)}</div>;
}
