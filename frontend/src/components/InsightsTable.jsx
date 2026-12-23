import { reelTitle, resourceNames } from '../source';
import { Status } from './ReelCard';
import { Trash2 } from 'lucide-react';
import { formatDate } from '../formatDate';

export default function InsightsTable({ reels, onSelect, handleDelete, relatedIds = new Set() }) {
  return (
    <div className="table-scroll">
      <table className="insights-table">
        <thead>
          <tr>
            <th>Topic</th><th>Cluster</th><th>Key takeaways</th><th>Tools</th><th>Saved</th><th></th>
          </tr>
        </thead>
        <tbody>
          {reels.map(reel => {
            const ej = reel.extracted_json || {};
            return (
              <tr key={reel.id} onClick={() => onSelect(reel)}>
                <td>
                  <button className="card-title">{reelTitle(reel)}</button>
                  <Status status={reel.status} />
                  {relatedIds.has(reel.id) && <span className="related-badge">Related</span>}
                </td>
                <td><span className="cluster-pill">{reel.cluster || 'Unclustered'}</span></td>
                <td className="table-takeaways">{ej.key_takeaway}</td>
                <td>{resourceNames(reel).map((t, i) => (
                  <span className="tool-chip" key={i}>{t}</span>
                ))}</td>
                <td>{formatDate(reel.created_at) || '—'}</td>
                <td>
                  <button className="delete-btn" title="Delete reel" onClick={(e) => handleDelete(reel.id, e)}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
