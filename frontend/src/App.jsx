import { resourceNames } from './source';
import { useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, List, LogOut, Moon, Plus, Search, SlidersHorizontal, Sun, Table2, X } from 'lucide-react';
import { supabase } from './supabaseClient';
import { deleteReel, retryReel, FAILURE_STATUSES } from './queue';
import { useWorkerStatus, isWorkerStale, timeSince } from './useWorkerStatus';
import { useLibrary, waiting } from './useLibrary';
import { useSession } from './useSession';
import { rankReels, useSemanticSearch } from './semanticSearch';
import { Skeleton, TableSkeleton } from './components/Skeletons';
import ReelModal from './components/ReelModal';
import InsightsTable from './components/InsightsTable';
import ReelCard from './components/ReelCard';
import IngestionPanel from './components/IngestionPanel';
import Login from './components/Login';
import './App.css';

const PAGE = 25;
const statusFilters = {
  active: waiting,
  failed: r => r.status !== 'unsupported_format' && FAILURE_STATUSES.includes(r.status),
  unsupported: r => r.status === 'unsupported_format',
};

export default function App() {
  const { session, loading } = useSession();
  if (!supabase) return <main role="alert">Configure the Supabase URL and publishable key to open your library.</main>;
  if (loading) return <main aria-busy="true" />;
  if (!session) return <Login />;
  return <Dashboard key={session.user.id} owner={session.user.id} />;
}

function Dashboard({ owner }) {
  const { reels, setReels, error, setError, syncError, loading, reload, job, grouping, recompute } = useLibrary();
  const worker = useWorkerStatus();
  const [selectedId, select] = useState(null);
  const selected = reels.find(r => r.id === selectedId);
  const [light, setLight] = useState(() => localStorage.getItem('transcriber_theme') === 'light');
  const [adding, setAdding] = useState(false);
  const [filters, setFilters] = useState(false);
  const [table, setTable] = useState(false);
  const [query, setQuery] = useState('');
  const [cluster, setCluster] = useState('');
  const [tool, setTool] = useState('');
  const [statusFilter, setStatus] = useState('');
  const [oldest, setOldest] = useState(false);
  const [page, setPage] = useState(1);
  const storageKey = 'steps:' + owner;
  const [checked, setChecked] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { return {}; }
  });

  function toggleStep(id, i) {
    const key = id + '-' + i;
    const next = { ...checked };
    if (next[key]) delete next[key];
    else next[key] = true;
    setChecked(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setError('Could not save your steps on this device.'); }
  }

  function toggleTheme() {
    const theme = light ? 'dark' : 'light';
    document.documentElement.className = theme;
    localStorage.setItem('transcriber_theme', theme);
    setLight(!light);
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) setError('Could not sign out: ' + error.message);
  }

  async function handleDelete(id, event) {
    event.stopPropagation();
    if (!window.confirm('Delete this reel? This cannot be undone.')) return;
    try {
      await deleteReel(reels.find(r => r.id === id));
      setReels(prev => prev.filter(r => r.id !== id));
      if (selectedId === id) select(null);
    } catch (err) { setError(err.message); }
  }

  async function onRetry(id, event) {
    event.stopPropagation();
    try {
      await retryReel(id);
      setReels(prev => prev.map(r => r.id === id ? { ...r, status: 'pending', error: null } : r));
    } catch (err) { setError(err.message); }
  }

  function onIngested(row) {
    setReels(prev => [row, ...prev.filter(r => r.id !== row.id)]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)));
    setAdding(false);
    select(row.id);
  }

  const countsByStatus = Object.fromEntries(Object.entries(statusFilters).map(([key, matches]) => [key, reels.filter(matches).length]));
  const status = countsByStatus[statusFilter] ? statusFilter : '';
  const stale = worker.loaded && isWorkerStale(worker.lastSeen);
  const workerTime = worker.lastSeen && timeSince(worker.lastSeen);
  const counts = new Map();
  for (const r of reels) {
    const name = r.cluster || 'Unclustered';
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  const clusters = [...counts.keys()].sort((a, b) => Number(a === 'Unclustered') - Number(b === 'Unclustered') || a.localeCompare(b));
  const matchesTool = t => t.toLowerCase().includes(tool.trim().toLowerCase());
  const tools = filters ? [...new Set(reels.flatMap(resourceNames))].filter(matchesTool).sort().slice(0, 20) : [];
  const smart = useSemanticSearch(query, reels.filter(r => r.status === 'done').map(r => r.id).join(','));
  const filtered = reels.filter(r =>
    (!cluster || (r.cluster || 'Unclustered') === cluster) &&
    (!tool || resourceNames(r).some(matchesTool)) &&
    (!status || statusFilters[status](r)));
  const { reels: results, relatedIds } = rankReels(oldest ? filtered.reverse() : filtered, query, smart.scores, smart.textIds);
  const pages = Math.ceil(results.length / PAGE) || 1;
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE;
  const visible = results.slice(start, start + PAGE);
  const actions = { onSelect: row => select(row.id), handleDelete, onRetry };
  const adjust = (set, value) => { set(value); setPage(1); };
  function clear() {
    setTool(''); setCluster(''); setStatus(''); setQuery(''); setPage(1);
  }
  const notice = error && <div role="alert" className="notice spread">{error}
    <button className="icon" aria-label="Dismiss error" onClick={() => setError('')}><X size={18} /></button>
  </div>;

  return <main className="library">
    <header className="spread">
      <div className="brand"><Bookmark size={21} fill="currentColor" /> Transcriber</div>
      <div className="controls">
        <button className="icon" aria-label="Toggle theme" onClick={toggleTheme}>{light ? <Moon size={18} /> : <Sun size={18} />}</button>
        <button className="icon" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={18} /></button>
        <button className="primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {adding ? <X size={17} /> : <Plus size={17} />}{adding ? 'Close' : 'Add'}
        </button>
      </div>
    </header>
    {!selected && notice}
    {syncError && <p role="alert" className="notice">{syncError} <button onClick={reload}>Retry</button></p>}
    <div hidden={!adding}>
      <IngestionPanel reels={reels} onIngested={onIngested} onError={setError} onBatchQueued={reload} />
    </div>
    {stale && (countsByStatus.active > 0 || grouping) && <p className="notice" role="status">
      {workerTime ? 'Your PC worker last ran ' + workerTime + ' ago.' : 'Your PC worker has not checked in.'} Queued work will resume when it runs.
    </p>}
    {worker.error && <p className="notice" role="status">Worker status unavailable. Retrying automatically.</p>}
    <div className="spread heading">
      <h1>Library</h1>
      <div className="controls">
        {Object.entries(countsByStatus).map(([key, count]) => count > 0 && <button key={key}
          className={key === 'failed' ? 'failure-filter' : ''} aria-pressed={status === key}
          onClick={() => adjust(setStatus, status === key ? '' : key)}>{count} {key}</button>)}
      </div>
    </div>
    <div className="search-row">
      <label className="search-bar">
        <Search size={20} />
        <input aria-label="Search" placeholder="Search your saved reels" value={query} onChange={e => adjust(setQuery, e.target.value)} />
        {query && <button className="icon" aria-label="Clear search" onClick={() => adjust(setQuery, '')}><X size={18} /></button>}
      </label>
      <button aria-label="Filters" aria-expanded={filters} className={cluster || tool ? 'applied' : ''} onClick={() => setFilters(!filters)}>
        <SlidersHorizontal size={18} /><span>Filters</span>
      </button>
    </div>
    {smart.status === 'loading' && <p role="status">Smart search loading… showing exact matches for now</p>}
    {smart.status === 'error' && <p role="status">Smart search unavailable — showing exact matches only <button onClick={smart.retry}>Retry</button></p>}
    {smart.transcriptsFailed && <p role="status">Transcript search unavailable <button onClick={smart.retry}>Retry</button></p>}
    {filters && <section className="filters">
      <label>Topic<select value={cluster} onChange={e => adjust(setCluster, e.target.value)}>
        <option value="">All topics</option>
        {clusters.map(c => <option key={c} value={c}>{c} ({counts.get(c)})</option>)}
      </select></label>
      <label>Tool<input list="tools" placeholder="Any tool" value={tool} onChange={e => adjust(setTool, e.target.value)} /></label>
      <datalist id="tools">{tools.map(t => <option key={t} value={t} />)}</datalist>
      <label>Order by date<select disabled={!!query.trim()} value={oldest ? 'old' : 'new'} onChange={e => adjust(setOldest, e.target.value === 'old')}>
        <option value="new">Newest first</option><option value="old">Oldest first</option>
      </select></label>
      <button onClick={recompute} disabled={grouping}>{job?.status === 'pending' ? 'Queued…' : grouping ? 'Clustering…' : 'Recompute clusters'}</button>
    </section>}
    <div className="spread result-bar">
      <span aria-live="polite">{loading ? 'Loading…' : results.length + (results.length === 1 ? ' reel' : ' reels')}</span>
      {(cluster || tool || status) && <button className="reset" onClick={clear}>Clear filters</button>}
      <div className="controls">
        <button aria-label="List" aria-pressed={!table} onClick={() => setTable(false)}><List size={17} /> List</button>
        <button aria-label="Table" aria-pressed={table} onClick={() => setTable(true)}><Table2 size={16} /> Table</button>
      </div>
    </div>
    {loading ? (table ? <TableSkeleton /> : <Skeleton />) :
      !reels.length ? <p className="empty">Your library is empty. Share a Reel from your phone or choose Add.</p> :
      !results.length ? <div className="empty">No matches. <button onClick={clear}>Clear search and filters</button></div> :
      table ? <InsightsTable reels={visible} relatedIds={relatedIds} {...actions} /> :
      visible.map(r => <ReelCard key={r.id} reel={r} related={relatedIds.has(r.id)} checkedActions={checked} {...actions} />)}
    {pages > 1 && <nav className="spread">
      <span>Showing {start + 1}–{start + visible.length} of {results.length} Reels</span>
      <div className="controls">
        <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={17} /></button>
        <span>Page {current} of {pages}</span>
        <button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight size={17} /></button>
      </div>
    </nav>}
    {worker.loaded && <small className="worker">{workerTime ? 'Worker ran ' + workerTime + ' ago' : 'Worker not seen yet'}</small>}
    {selected && <ReelModal key={selected.id} reel={selected} onClose={() => select(null)}
      checkedActions={checked} toggleCheckAction={toggleStep} notice={notice} {...actions} />}
  </main>;
}
