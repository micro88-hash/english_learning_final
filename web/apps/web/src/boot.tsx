/** Opens the content pack and the database, then shows the app. */
import { useEffect, useState } from 'react';
import { contentUrl, dropOldContent, loadContentVersion } from '@lola/platform';
import { connectTutor } from '@lola/speech';
import { App } from './app.tsx';
import { backend } from './backend.ts';
import { initLanguage, t } from './i18n.ts';

const DATABASE = 'database/backend_no_tran.db';

async function start(first: () => void): Promise<boolean> {
  if (!('storage' in navigator) || !navigator.storage.getDirectory || !globalThis.WebAssembly || !navigator.locks) throw new Error('UNSUPPORTED');
  await loadContentVersion();
  const slow = setTimeout(first, 1200);
  try { await backend.open(contentUrl(DATABASE)); } finally { clearTimeout(slow); }
  connectTutor(backend.misc);
  void navigator.storage.persist?.();
  void dropOldContent();
  const preferences = await backend.misc.getPreferences();
  return preferences.onboardingFinishedAt === null;
}

export function Boot() {
  const [state, setState] = useState<{ step: 'loading' | 'first' | 'ready' | 'failed'; onboarding?: boolean; error?: string }>({ step: 'loading' });
  useEffect(() => {
    let alive = true;
    initLanguage()
      .then(() => start(() => alive && setState({ step: 'first' })))
      .then((onboarding) => alive && setState({ step: 'ready', onboarding }))
      .catch((e: unknown) => { console.error(e); if (alive) setState({ step: 'failed', error: e instanceof Error ? e.message : String(e) }); });
    return () => { alive = false; };
  }, []);
  if (state.step === 'ready') return <App onboarding={state.onboarding!} />;
  if (state.step === 'failed') {
    const known = state.error === 'ALREADY_OPEN' ? t('web.start.other_tab') : state.error === 'UNSUPPORTED' ? t('web.start.unsupported') : null;
    return (
      <div className="splash"><h1>{t('web.start.failed')}</h1><p>{known ?? state.error}</p>
        <button className="btn" onClick={() => location.reload()}>{t('common.try.again')}</button></div>
    );
  }
  return <div className="splash"><img src="/icon-192.png" alt="" width={96} height={96} /><div className="spinner" /><p>{state.step === 'first' ? t('web.start.first') : ''}</p></div>;
}
