/** The Words tab: progress, collections, lists and choosing new words. */
import type { UserPack, Word, WordRow, WordsKind, WordsPack, WordsSort } from '@lola/data';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { backend } from '../backend.ts';
import { t } from '../i18n.ts';
import { Bar, Confirm, Icon, Loading, Page, Pic, SayButton, Section, Sheet, useLoad, useStopSound } from '../ui.tsx';
import { useJourneyItem } from './journey.tsx';

export function WordsPage() {
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(() => backend.words.getWordsData(), []);
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const found = useLoad(() => (text.trim() ? backend.words.searchWords(text.trim()) : Promise.resolve([])), [text]);
  if (!data) return <Page title={t('screen.words.header')}><Loading error={error} /></Page>;
  const counter = (n: number, today: number, label: string, to: string) => (
    <Link to={to} className="card grow"><h1>{n}</h1><p className="muted">{label}</p><p className="small good" style={{ minHeight: 19 }}>{today > 0 ? `+${today} ${t('level.check.result.today')}` : ''}</p></Link>);
  return (
    <Page title={t('screen.words.header')}>
      <input className="input" type="search" placeholder={t('web.search.words')} aria-label={t('web.search.words')} value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() ? <div style={{ marginTop: 16 }}>{found.data?.length === 0 ? <p className="muted center">{t('words.collections.adding.word.no.result')}</p> : <WordItems words={found.data ?? []} onOpen={setOpen} />}</div> : <>
        <div className="row" style={{ marginTop: 16, alignItems: 'stretch' }}>
          {counter(data.inProgress, data.todayInProgress, t('screen.words.progress.amount.inProgress'), '/words/list/IN_PROGRESS')}
          {counter(data.completed, data.todayCompleted, t('screen.words.progress.amount.learned'), '/words/list/COMPLETED')}
        </div>
        <div className="col" style={{ marginTop: 16 }}>
          <button className="btn block" onClick={() => navigate('/words/learn')}><Icon name="ic_journey_new_words_32" size={24} />{t('onboarding.short.new.words.title')}</button>
          <button className="btn second block" disabled={!data.inProgress} onClick={() => navigate('/words/practice?kind=IN_PROGRESS')}><Icon name="ic_journey_review_words_32" size={24} />{t('content.kind.review.words')}</button>
        </div>
        <Section title={t('words.collections.header')} more={<button className="link" onClick={() => setCreating(true)}>+ {t('words.collections.selector.add.new')}</button>}>
          <div className="list">
            <Link className="item" to="/words/list/FAVORITES"><Icon name="ic_favorites_gradient_24" /><span className="grow strong">{t('screen.favorites.title')}</span><span className="muted">{data.favorites.total}</span></Link>
            {data.userPacks.map((p) => <Link key={p.id} className="item" to={`/words/list/USER_PACKS/${p.id}`}><span style={{ fontSize: 22 }}>{p.emoji || '📘'}</span><span className="grow strong">{p.title}</span><span className="muted">{p.progress.completed}/{p.progress.total}</span></Link>)}
          </div>
        </Section>
        {data.categories.map((c) => <Section key={c.id} title={c.title}><div className="scroll">{c.packs.map((p) => <PackTile key={p.id} pack={p} />)}</div></Section>)}
      </>}
      {open !== null && <WordSheet id={open} onClose={() => { setOpen(null); reload(); }} />}
      {creating && <PackEditor onClose={() => { setCreating(false); reload(); }} />}
    </Page>
  );
}
function PackTile({ pack }: { pack: WordsPack }) {
  return (
    <Link className="tile" to={`/words/list/PACKS/${pack.id}`}><Pic src={pack.cover} icon="ic_nav_words" />{pack.englishLevel && <span className="level">{pack.englishLevel}</span>}
      <div className="cap">{pack.title}<div style={{ marginTop: 8 }}><Bar value={pack.progress.total ? pack.progress.completed / pack.progress.total : 0} color="var(--words)" /></div></div></Link>);
}
function PackEditor({ pack, onClose }: { pack?: { id: number; title: string; emoji: string | null }; onClose: () => void }) {
  const [title, setTitle] = useState(pack?.title ?? '');
  const [emoji, setEmoji] = useState(pack?.emoji || '📘');
  const save = async () => { if (pack) await backend.words.updateWordsUserPack(pack.id, title.trim(), emoji); else await backend.words.createWordsUserPack(title.trim(), emoji); onClose(); };
  return (
    <Sheet title={t(pack ? 'words.collections.adding.collection.edit.header' : 'words.collections.adding.collection.new.header')} onClose={onClose}>
      <input className="input" autoFocus maxLength={60} placeholder={t('words.collections.adding.collection.placeholder')} value={title} onChange={(e) => setTitle(e.target.value)} />
      <div className="row wrap">{['📘', '✈️', '💼', '🍔', '🏠', '❤️', '🎬', '⚽', '🎓', '🌿', '💡', '🛒'].map((e) => <button key={e} className="chip" aria-pressed={e === emoji} style={{ fontSize: 20, outline: e === emoji ? '2px solid var(--brand)' : undefined }} onClick={() => setEmoji(e)}>{e}</button>)}</div>
      <button className="btn block" disabled={!title.trim()} onClick={() => void save()}>{t(pack ? 'common.save' : 'common.create')}</button>
    </Sheet>);
}

function WordItems({ words, onOpen, right }: { words: (Word | WordRow)[]; onOpen: (id: number) => void; right?: (w: Word | WordRow) => React.ReactNode }) {
  const [shown, setShown] = useState(100);
  useEffect(() => { // long lists grow while one scrolls
    const more = () => { if (innerHeight + scrollY > document.body.scrollHeight - 800) setShown((n) => (n < words.length ? n + 100 : n)); };
    addEventListener('scroll', more, { passive: true });
    return () => removeEventListener('scroll', more);
  }, [words.length]);
  return (
    <div className="list">{words.slice(0, shown).map((w) => (
      <div className="item" key={w.id}><button className="grow" onClick={() => onOpen(w.id)}><span className="strong">{w.word}</span> {w.cefrLevel && <span className="muted small">{w.cefrLevel}</span>}<br /><span className="muted small">{w.meaning}</span>
        {'trainTotal' in w && w.started && !w.completed && <span style={{ display: 'block', marginTop: 8, maxWidth: 120 }}><Bar value={Math.max(0, w.trainTotal - w.mistakeTotal) / 8} color="var(--words)" /></span>}</button>
        {'completed' in w && w.completed && <Icon name="ic_green_tick_in_circle_24" />}<SayButton text={w.word} audio={w.audio} />{right?.(w)}</div>))}</div>);
}

/** One word: meaning, sentences, favorites and collections. */
export function WordSheet({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, error, reload } = useLoad(() => Promise.all([backend.words.getWord(id), backend.words.getUserPacks()]), [id]);
  const [word, packs] = data ?? [];
  const toggle = async (p: UserPack) => { if (word!.packs.includes(p.id)) await backend.words.deleteWordFromCollection(p.id, id); else await backend.words.addWordToCollection(p.id, id); reload(); };
  return (
    <Sheet onClose={onClose}>{!word ? <Loading error={error} /> : <>
      <div className="row"><h1 className="grow">{word.word.word}</h1><SayButton text={word.word.word} audio={word.word.audio} /><SayButton text={word.word.word} slow label={t('video.hint.slow.down')} />
        <button className="icon-btn" aria-pressed={word.favorite} aria-label={t('screen.study.buddy.add.to.favorites')} onClick={async () => { await backend.words.setFavorite(id, !word.favorite); reload(); }}><Icon name={word.favorite ? 'ic_favorites_gradient_24' : 'ic_favorites_add_white_48'} color={word.favorite ? 'var(--brand)' : undefined} /></button></div>
      {word.word.transcription && <p className="ipa">{word.word.transcription}</p>}
      <p>{word.word.meaning}</p>{word.word.description !== word.word.meaning && <p className="muted">{word.word.description}</p>}
      <div className="list">{word.sentences.slice(0, 4).map((s) => <div className="item" key={s.text}><span className="grow">{s.text}{s.translation && <><br /><span className="muted small">{s.translation}</span></>}</span><SayButton text={s.text} /></div>)}</div>
      {packs!.length > 0 && <><h3>{t('words.collections.selector.header')}</h3><div className="row wrap">{packs!.map((p) => <button key={p.id} className={`chip${word.packs.includes(p.id) ? ' on' : ''}`} aria-pressed={word.packs.includes(p.id)} onClick={() => void toggle(p)}>{p.emoji} {p.title}</button>)}</div></>}
    </>}</Sheet>);
}

const SORTS: [WordsSort, () => string][] = [['default', () => t('screen.favorites.sort.newest')], ['oldest', () => t('screen.favorites.sort.oldest')], ['az', () => t('screen.favorites.sort.letter.asc')], ['za', () => t('screen.favorites.sort.letter.desc')]];
export function WordsListPage() {
  const { kind, packId } = useParams() as { kind: WordsKind; packId?: string };
  const navigate = useNavigate();
  useStopSound();
  const pack = packId ? Number(packId) : null;
  const [sort, setSort] = useState<WordsSort>('default');
  const { data, error, reload } = useLoad(() => backend.words.getWords(kind, pack, sort), [kind, pack, sort]);
  const [open, setOpen] = useState<number | null>(null);
  const [sheet, setSheet] = useState<'edit' | 'delete' | null>(null);
  const title = data?.title || { FAVORITES: t('screen.favorites.title'), COMPLETED: t('screen.unspeakable.list.learned.header.title'), IN_PROGRESS: t('screen.unspeakable.list.inProgress.header.title'), PACKS: '', USER_PACKS: '' }[kind];
  const empty = { FAVORITES: t('screen.favorites.empty.clarification'), COMPLETED: t('screen.unspeakable.list.learned.empty.title'), IN_PROGRESS: t('screen.unspeakable.list.inProgress.empty.title'), PACKS: t('web.empty'), USER_PACKS: t('words.collections.empty.clarification') }[kind];
  return (
    <Page fill back title={<>{data?.emoji} {title}</>} right={kind === 'USER_PACKS' && <>
      <button className="icon-btn" aria-label={t('words.collections.adding.collection.edit.header')} onClick={() => setSheet('edit')}><Icon name="ic_edit_white_24" /></button>
      <button className="icon-btn" aria-label={t('words.collections.adding.collection.remove')} onClick={() => setSheet('delete')}><Icon name="ic_delete_white_24" /></button></>}>
      {!data ? <Loading error={error} /> : data.words.length === 0 ? <p className="muted center" style={{ margin: 'auto' }}>{empty}</p> : <>
        {kind !== 'PACKS' && <div className="chips" style={{ marginBottom: 12 }}>{SORTS.map(([s, label]) => <button key={s} className={`chip${s === sort ? ' on' : ''}`} onClick={() => setSort(s)}>{label()}</button>)}</div>}
        <WordItems words={data.words} onOpen={setOpen} right={kind === 'USER_PACKS' ? (w) => <button className="icon-btn" aria-label={t('common.remove')} onClick={async () => { await backend.words.deleteWordFromCollection(pack!, w.id); reload(); }}><Icon name="ic_close" size={18} /></button> : undefined} />
        <div className="bottom"><button className="btn block" onClick={() => navigate(`/words/practice?kind=${kind}${pack ? `&pack=${pack}` : ''}`)}>{t('personalizing.button.start')}</button></div></>}
      {open !== null && <WordSheet id={open} onClose={() => { setOpen(null); reload(); }} />}
      {sheet === 'edit' && data && <PackEditor pack={{ id: pack!, title: data.title, emoji: data.emoji }} onClose={() => { setSheet(null); reload(); }} />}
      {sheet === 'delete' && data && <Confirm danger title={t('words.collections.adding.collection.remove.with.name.title', data.title)} text={t('words.collections.adding.collection.remove.with.name.description', data.title)} yes={t('common.delete')}
        onClose={() => setSheet(null)} onYes={async () => { await backend.words.deleteCollection(pack!); navigate('/words', { replace: true }); }} />}
    </Page>);
}

/** Port of WordsToLearnInteractor: learn or skip words until there are enough for one practice. */
export function WordsToLearnPage() {
  const navigate = useNavigate();
  const journey = useJourneyItem();
  useStopSound();
  const { data, error } = useLoad(() => Promise.all([backend.words.getWordsToLearn(), backend.words.getDailyWordsCount()]), []);
  const [more, setMore] = useState<Word[]>([]);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<Word[]>([]);
  const words = useMemo(() => [...(data?.[0] ?? []), ...more], [data, more]);
  const goal = data?.[1] ?? 0, word = words[index];
  const start = async (list: Word[]) => {
    const ids = list.map((w) => w.id);
    if (journey.id) {
      await backend.words.startJourneyWords(journey.id, ids); await backend.journey.markStarted(journey.id);
      navigate(`/words/practice?journey=${journey.id}&type=WORDS`, { replace: true });
    } else navigate(`/words/practice?words=${ids.join(',')}`, { replace: true });
  };
  const answer = async (learn: boolean) => {
    if (!word) return;
    const list = learn ? [...chosen, word] : chosen;
    setChosen(list);
    await backend.words.saveSelectedWords([{ id: word.id, skipped: !learn }]);
    if (list.length >= goal) { await start(list); return; }
    if (index + 1 >= words.length) { // the chosen and skipped words do not come again
      const next = await backend.words.getWordsToLearn();
      if (!next.length && list.length) { await start(list); return; }
      setMore((x) => [...x, ...next]);
    }
    setIndex(index + 1);
  };
  return (
    <Page fill back title={t('content.kind.new.words')} right={data && <span className="muted">{chosen.length}/{goal}</span>}>
      {!data ? <Loading error={error} /> : !word ? <div className="center col" style={{ margin: 'auto' }}><h1>{t('screen.select.words.congrats.title')}</h1><p className="muted">{t('screen.select.words.congrats.subtitle.2')}</p></div> : <>
        <Bar value={goal ? chosen.length / goal : 0} />
        <div className="card center col" style={{ margin: 'auto 0', padding: '48px 20px', alignItems: 'center' }} key={word.id}>
          {word.cefrLevel && <span className="chip">{word.cefrLevel}</span>}<h1 style={{ fontSize: 36 }}>{word.word}</h1><SayButton text={word.word} audio={word.audio} size={32} /><p>{word.meaning}</p></div>
        <div className="bottom"><div className="row"><button className="btn second grow" onClick={() => void answer(false)}>{t('screen.select.words.skip.button.title')}</button><button className="btn grow" onClick={() => void answer(true)}>{t('screen.select.words.learn.button.title')}</button></div></div></>}
    </Page>);
}
