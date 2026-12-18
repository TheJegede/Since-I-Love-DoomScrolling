import { useEffect, useState } from 'react';
import { supabase, rowToRecord, REEL_COLUMNS } from './supabaseClient';
import { latestClusterJob, requestClusterRecompute } from './queue';

export const waiting = r => r.status === 'pending' || r.status === 'processing';
const list = () => supabase.from('saved_reels').select(REEL_COLUMNS, { count: 'exact' });

// Keep results newest first even when multiple rows arrive in one import.
async function readSince(newest) {
  const rows = [];
  for (;;) {
    const query = newest ? list().gt('created_at', newest) : list();
    const { data, count, error } = await query.order('created_at', { ascending: false })
      .order('id').range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...data.map(rowToRecord));
    if (!data.length || rows.length >= count) return rows;
  }
}

export function useLibrary() {
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [job, setJob] = useState(null);
  const reload = () => setLoading(true);
  const grouping = job?.status === 'pending' || job?.status === 'running';

  // Cancel obsolete reads after local edits. Empty libraries must still poll for phone shares.
  useEffect(() => {
    let active = true;
    let timer;
    async function refresh(full) {
      try {
        const ids = full ? [] : reels.filter(waiting).slice(-100).map(r => r.id);
        const [added, queued] = await Promise.all([
          readSince(full ? null : reels[0]?.created_at),
          ids.length ? list().in('id', ids) : { data: [] },
        ]);
        if (!active) return;
        if (queued.error) throw queued.error;
        setSyncError('');
        if (full || added.length || ids.length) {
          const rows = new Map(full ? [] : reels.map(r => [r.id, r]));
          ids.forEach(id => rows.delete(id));
          for (const r of [...added, ...queued.data.map(rowToRecord)]) rows.set(r.id, r);
          setReels([...rows.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)));
        }
      } catch (err) {
        if (active) setSyncError('Could not refresh your library. ' + err.message);
      } finally {
        if (active) {
          setLoading(false);
          timer = setTimeout(() => refresh(false), 5000);
        }
      }
    }
    if (loading) refresh(true);
    else timer = setTimeout(() => refresh(false), 5000);
    return () => { active = false; clearTimeout(timer); };
  }, [loading, reels]);

  useEffect(() => {
    let active = true;
    latestClusterJob().then(result => {
      if (active) setJob(result);
    }, err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!grouping) return;
    let active = true;
    const id = setInterval(async () => {
      try {
        const result = await latestClusterJob();
        if (!active) return;
        setJob(result);
        if (result?.status === 'done') setLoading(true);
        if (result?.status === 'error') setError('Recompute failed: ' + result.error);
      } catch (err) {
        if (active) setError(err.message);
      }
    }, 3000);
    return () => { active = false; clearInterval(id); };
  }, [grouping]);

  async function recompute() {
    try {
      await requestClusterRecompute();
      const result = await latestClusterJob();
      setJob(result);
      if (result?.status === 'done') setLoading(true);
    } catch (err) {
      setError(err.message);
    }
  }

  return { reels, setReels, loading, reload, error, setError, syncError, job, grouping, recompute };
}
