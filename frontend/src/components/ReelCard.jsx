import { reelTitle, resourceNames, takeawayPoints } from '../source';
import { ChevronRight, RotateCw, Trash2 } from 'lucide-react';
import { formatDate } from '../formatDate';
import { FAILURE_STATUSES } from '../queue';

export function Status({ status }) {
  if (status === 'unsupported_format') return <span>Unsupported</span>;
  if (FAILURE_STATUSES.includes(status)) return <span className="failed">Failed</span>;
  if (status === 'pending' || status === 'processing') return <span className="waiting">{status === 'pending' ? 'Queued' : 'Processing'}</span>;
}

export default function ReelCard({ reel, onSelect, handleDelete, onRetry, checkedActions = {}, related }) {
  const { key_takeaway, action_items = [] } = reel.extracted_json || {};
  const [takeaway] = takeawayPoints(key_takeaway);
  const title = reelTitle(reel);
  const count = action_items.filter((_, i) => checkedActions[reel.id + '-' + i]).length;
  const tools = resourceNames(reel);
  return <article className="reel-card" onClick={() => onSelect(reel)}>
    <div className="result-body">
      <div className="meta">
        <Status status={reel.status} />
        {related && <span className="related-badge">Related</span>}
        {reel.cluster && reel.cluster !== 'Unclustered' && <span>{reel.cluster}</span>}
        <time>{formatDate(reel.created_at)}</time>
      </div>
      <h3><button className="card-title" onClick={e => { e.stopPropagation(); onSelect(reel); }}>{title}</button></h3>
      {takeaway && <p className="card-takeaway">{takeaway}</p>}
      <div className="meta byline">
        {reel.title && reel.title !== title && <span>{reel.title}</span>}
        {tools.slice(0, 2).map(t => <span className="tool" key={t}>{t}</span>)}
        {tools.length > 2 && <span>+{tools.length - 2}</span>}
        {action_items.length > 0 && <span>{count}/{action_items.length} steps</span>}
      </div>
    </div>
    <div className="result-actions">
      {reel.status !== 'unsupported_format' && FAILURE_STATUSES.includes(reel.status) && onRetry &&
        <button onClick={e => onRetry(reel.id, e)}><RotateCw size={14} /> Retry</button>}
      <button className="icon danger" title="Delete reel" aria-label={'Delete ' + title} onClick={e => handleDelete(reel.id, e)}><Trash2 size={16} /></button>
      <ChevronRight size={19} aria-hidden="true" />
    </div>
  </article>;
}
