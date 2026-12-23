import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Trash2, X } from 'lucide-react';
import { reelTitle, resourceNames, sourceReferences, takeawayPoints } from '../source';
import { supabase } from '../supabaseClient';
import { formatDate } from '../formatDate';

function CopyButton({ text }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 1800);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('Copied');
    } catch {
      setFeedback('Copy failed');
    }
  }
  return <button className="icon" aria-label={feedback || 'Copy ' + text} title="Copy" onClick={copy}>
    {feedback === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
    {feedback && <span role="status" className="feedback">{feedback}</span>}
  </button>;
}

function Source({ reel }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!supabase || error) return;
    let active = true;
    async function load() {
      try {
        const result = await supabase.from('saved_reels').select('raw_transcript, post_caption').eq('id', reel.id).single();
        if (result.error) throw result.error;
        if (active) setData(result.data);
      } catch {
        if (active) setError(true);
      }
    }
    load();
    return () => { active = false; };
  }, [reel.id, error]);
  if (error) return <p role="alert">Could not load the source. <button onClick={() => setError(false)}>Retry</button></p>;
  const { raw_transcript: transcript, post_caption: caption } = data || reel;
  const links = sourceReferences(caption, transcript);
  const showCaption = caption && (!transcript || transcript.trim().split(/\s+/).length < 15 || /^\s*\d+[.)]/m.test(caption));
  return <>
    {links.length > 0 && <section><h3>Links from the source</h3>
      {links.map(url => <div className="detail-row" key={url}>
        <a href={url} target="_blank" rel="noreferrer">{url}</a><CopyButton text={url} />
      </div>)}
    </section>}
    {showCaption && <section><h3>Caption</h3><p className="source-text">{caption}</p></section>}
    {caption && !showCaption && <details><summary>Caption</summary><p>{caption}</p></details>}
    {transcript && <details><summary>Transcript</summary><p>{transcript}</p></details>}
    {!data && supabase && <p role="status">Loading source…</p>}
  </>;
}

export default function ReelModal({ reel, onClose, checkedActions, toggleCheckAction, handleDelete, onRetry, notice }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal?.();
    return () => el.close?.();
  }, []);
  const { core_topic, key_takeaway, action_items = [] } = reel.extracted_json || {};
  const takeaways = takeawayPoints(key_takeaway);
  const tools = resourceNames(reel);
  const done = !reel.status || reel.status === 'done';
  const waiting = ['pending', 'processing'].includes(reel.status);
  return (
    <dialog ref={dialog} className="modal-overlay" role="dialog" aria-labelledby="detail-title"
      onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-content">
        <div className="spread">
          <span>{formatDate(reel.created_at)}</span>
          <button className="icon modal-close" aria-label="Close" onClick={onClose}><X size={20} /></button>
        </div>
        {notice}
        <h2 id="detail-title">{reelTitle(reel)}</h2>
        {core_topic && reel.title && reel.title !== core_topic && <small>{reel.title}</small>}
        {!done && (waiting ? <p role="status">{reel.status === 'pending' ? 'Queued' : 'Processing'}</p> :
          reel.status === 'unsupported_format' ? <section>
            <h3>Unsupported post</h3>
            <p>No downloadable video was found. Open the original, then paste the caption under Add → Transcript text.</p>
            <button onClick={e => onRetry(reel.id, e)}>Retry video download</button>
          </section> :
          <section role="alert">
            <h3>Failed</h3><p>{reel.error?.startsWith('Invalid Instagram Reel URL') && reel.url?.includes('/share/')
              ? 'This share link can now be resolved. Retry to process it.'
              : reel.error?.split(' Error: ')[0] || 'Could not process this Reel.'}</p>
            {reel.status === 'cookies_expired' && <p>Refresh Instagram cookies on your PC before retrying.</p>}
            <button onClick={e => onRetry(reel.id, e)}>Retry</button>
          </section>)}
        {takeaways.length > 0 && <section aria-labelledby="takeaways-heading">
          <h3 id="takeaways-heading">Key takeaways</h3>
          {takeaways.length === 1 ? <p>{takeaways[0]}</p> : <ul className="takeaway-points">
            {takeaways.map((point, index) => <li key={index}>{point}</li>)}
          </ul>}
        </section>}
        {done && <Source reel={reel} />}
        {tools.length > 0 && <section><h3>Resources</h3>
          {tools.map(tool => <div className="detail-row" key={tool}><span>{tool}</span><CopyButton text={tool} /></div>)}
        </section>}
        {action_items.length > 0 && <section><h3>Steps</h3>
          {action_items.map((step, i) => <div className="detail-row" key={i}>
            <label><input type="checkbox" checked={!!checkedActions[reel.id + '-' + i]}
              onChange={() => toggleCheckAction(reel.id, i)} /><span>{step}</span></label>
            <CopyButton text={step} />
          </div>)}
        </section>}
        <footer className="spread">
          {reel.url && <a href={reel.url} target="_blank" rel="noreferrer">View original <ArrowUpRight size={16} /></a>}
          <button className="danger" onClick={e => handleDelete(reel.id, e)}><Trash2 size={15} /> Delete</button>
        </footer>
      </div>
    </dialog>
  );
}
