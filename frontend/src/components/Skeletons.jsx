export function Skeleton() {
  return <div aria-hidden="true" className="skeleton-card" />;
}

export function TableSkeleton() {
  return <table className="insights-table" aria-hidden="true">
    <tbody>{[1, 2, 3, 4, 5].map(i =>
      <tr key={i} className="skeleton-row"><td><div className="skeleton-line" /></td></tr>
    )}</tbody>
  </table>;
}
