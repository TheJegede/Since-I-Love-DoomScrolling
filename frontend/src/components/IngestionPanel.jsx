import { useState } from 'react';
import { UploadCloud, FileAudio, FileText, Link } from 'lucide-react';
import { queueReelUrl, queueText, queueAudio, queueBulk, FAILURE_STATUSES } from '../queue';

const modes = [
  ['url', 'Reel URL', Link],
  ['file', 'Audio file', FileAudio],
  ['text', 'Transcript text', FileText],
  ['bulk', 'Bulk import', UploadCloud],
];

function BatchProgress({ urls, reels }) {
  const statuses = new Map(reels.map(r => [r.url, r.status]));
  const ok = urls.filter(url => statuses.get(url) === 'done').length;
  const failed = urls.filter(url => FAILURE_STATUSES.includes(statuses.get(url))).length;
  const done = ok + failed;
  return <div className="batch-progress" role="status">
    <progress value={done} max={urls.length} aria-label="Import progress" />
    <p>{done === urls.length ? 'Done' : 'Running'} — {done}/{urls.length} · ok {ok} · failed {failed}</p>
  </div>;
}

export default function IngestionPanel({ reels, onIngested, onError, onBatchQueued }) {
  const [mode, setMode] = useState('url');
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState({});
  const [urls, setUrls] = useState([]);
  const [drafts, setDrafts] = useState({});
  const file = files[mode];
  const draft = drafts[mode] || {};
  const bulk = mode === 'bulk';
  const upload = bulk || mode === 'file';

  function field(name) {
    return {
      value: draft[name] || '',
      onChange: e => setDrafts({ ...drafts, [mode]: { ...draft, [name]: e.target.value } }),
    };
  }

  function choose(item) {
    if (!item || busy) return;
    if (bulk ? !/\.json$/i.test(item.name) : item.type && !item.type.startsWith('audio/')) {
      onError(bulk ? 'Select saved_posts.json.' : 'Select an audio file.');
      return;
    }
    onError(null);
    setFiles({ ...files, [mode]: item });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || (upload && !file)) return;
    onError(null);
    setBusy(true);
    try {
      if (bulk) {
        let parsed;
        try { parsed = JSON.parse(await file.text()); }
        catch { throw new Error('Could not parse uploaded JSON.'); }
        const batch = await queueBulk(parsed);
        setUrls(batch.urls);
        onBatchQueued();
      } else {
        const row = mode === 'url' ? await queueReelUrl(draft.url, reels)
          : mode === 'file' ? await queueAudio({ ...draft, file }) : await queueText(draft);
        onIngested(row);
      }
      setDrafts({ ...drafts, [mode]: {} });
      setFiles({ ...files, [mode]: null });
    } catch (err) {
      if (bulk) onBatchQueued(); // Earlier chunks may already have been saved.
      onError(err.message);
    } finally { setBusy(false); }
  }

  return <section className="ingestion-panel" aria-label="Add to library">
    <div className="ingestion-tabs">
      {modes.map(([id, label, Icon]) => <button key={id} className="ingestion-tab"
        aria-pressed={id === mode} disabled={busy} onClick={() => setMode(id)}>
        <Icon size={16} /> {label}
      </button>)}
    </div>
    <form onSubmit={submit} className={mode === 'url' ? 'input-group' : 'form-stack'}>
      {mode === 'url' && <input {...field('url')} aria-label="Instagram URL" placeholder="https://www.instagram.com/reel/…" required disabled={busy} />}
      {upload && <label className="upload-zone" onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
        {bulk ? 'Choose saved_posts.json from your Instagram export' : 'Drag & drop audio file or choose a file (up to 25 MB)'}
        <input type="file" key={mode} accept={bulk ? '.json' : 'audio/*'} disabled={busy}
          onChange={e => { choose(e.target.files[0]); e.target.value = ''; }} />
        {file && <strong>{file.name}</strong>}
      </label>}
      {(mode === 'text' || (mode === 'file' && file)) && <>
        <label>Title (optional)<input {...field('title')} disabled={busy} /></label>
        <label>Caption<textarea {...field('caption')} disabled={busy} /></label>
        {mode === 'text' && <label>Transcript<textarea {...field('transcript')} disabled={busy} /></label>}
      </>}
      <button className="primary" disabled={busy || (upload && !file) || (mode === 'url' && !draft.url?.trim())}>
        {busy ? 'Saving…' : bulk ? 'Start bulk import' : 'Save'}
      </button>
    </form>
    <p className="input-hint">Your PC checks for new saves every 5 minutes.</p>
    {bulk && urls.length > 0 && <BatchProgress urls={urls} reels={reels} />}
  </section>;
}
