import { MIN_AVAILABLE_ITEM_TYPES } from '@lola/data';
import { effect } from '@lola/speech';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { Bar, Icon, Loading, Lottie, Page, Pic, toast, useLoad } from '../ui.tsx';

export function SectionsPage() {
  const navigate = useNavigate();
  const { data, error } = useLoad(() => backend.journey.getJourneySections(), []);
  return (
    <Page back title={t('screen.journey.header')}>
      {!data ? <Loading error={error} /> : <div className="list">{data.map((s) => (
        <button key={s.id} className="item" disabled={s.locked} onClick={() => navigate(`/journey?section=${s.id}`)}>
          <Pic src={s.image} icon={s.locked ? 'ic_lock_grey_24' : 'ic_nav_journey'} style={{ width: 72, height: 72 }} />
          <span className="grow col" style={{ gap: 6 }}><span className="strong">{s.name}</span><span className="muted small ellipsis">{s.description}</span>
            {!s.locked && <Bar value={s.total ? s.completed / s.total : 0} />}</span>
          {s.isCompleted ? <Icon name="ic_tick_in_green_circle_32" /> : s.locked ? <Icon name="ic_lock_grey_24" /> : <span className="muted small">{s.completed}/{s.total}</span>}
        </button>))}</div>}
    </Page>
  );
}

const TYPES: Record<string, () => string> = {
  WORDS: () => t('content.kind.settings.words'), EPISODE: () => t('content.kind.episode'), TIP: () => t('content.kind.tips'), PHRASE_PACK: () => t('content.kind.pronunciation'),
  CHAT: () => t('content.kind.chat'), GUIDED_CHAT: () => t('content.kind.guided.speaking'), WATCH_VIDEO: () => t('content.kind.watch'), FREE_SPEAKING: () => t('content.kind.free.speaking'),
};
export function JourneySettingsPage() {
  const { data, error, reload } = useLoad(() => backend.journey.getJourneyItemTypes(), []);
  const active = data?.filter((x) => !x.disabled).length ?? 0;
  return (
    <Page back title={t('screen.settings.journey.settings')}>
      {!data ? <Loading error={error} /> : <><p className="muted" style={{ marginBottom: 16 }}>{t('screen.journey.settings.hint', MIN_AVAILABLE_ITEM_TYPES)}</p>
        <div className="list">{data.map((x) => (
          <label key={x.type} className="item"><span className="grow">{TYPES[x.type]?.() ?? x.type}</span>
            <input type="checkbox" className="switch" checked={!x.disabled} onChange={async () => {
              if (!x.disabled && active <= MIN_AVAILABLE_ITEM_TYPES) { toast(t('screen.journey.settings.alert.text', MIN_AVAILABLE_ITEM_TYPES)); return; }
              await backend.journey.saveJourneyItemType(x.type, !x.disabled); reload();
            }} /></label>))}</div></>}
    </Page>
  );
}

export function UnitCompletedPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  useEffect(() => { effect('success.mp3'); }, []);
  return (
    <Page fill>
      <div className="center col" style={{ margin: 'auto', alignItems: 'center' }}><Lottie name="Pronunciation_Congratulations.json" loop={false} style={{ width: 260, height: 260 }} />
        <h1>{t('screen.unit.completed.header.label')}</h1><p className="muted">{t('screen.unit.completed.header.description')}</p><h1 style={{ fontSize: 64, color: 'var(--brand)' }}>{params.get('count')}</h1></div>
      <div className="bottom"><button className="btn block" onClick={() => navigate('/journey', { replace: true })}>{t('common.continue')}</button></div>
    </Page>
  );
}
