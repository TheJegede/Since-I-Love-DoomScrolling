"""Supabase-backed data layer for Transcriber.

All persistence goes through this module so main.py never touches the DB driver
directly. The backend authenticates with the Supabase SERVICE ROLE key (bypasses
RLS) and must only ever run on a trusted machine.
"""
import json
import os
from datetime import datetime, timezone
from typing import Any, Callable, Iterator, Optional, TypeVar, cast

from supabase import create_client, Client

TABLE = "saved_reels"
AUDIO_BUCKET = "audio-uploads"  # private Storage bucket for dashboard audio uploads
FAILURE_STATUSES = frozenset({"failed", "cookies_expired", "unsupported_format"})
_client: Optional[Client] = None


def get_client() -> Client:
    """Lazily create the Supabase client so importing db.py never needs creds."""
    global _client
    if _client is None:
        url = os.getenv("SUPABASE_URL")
        key = os.getenv("SUPABASE_SERVICE_KEY")
        if not url or not key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set.")
        _client = create_client(url, key)
    return _client


Row = dict[str, Any]
T = TypeVar("T")


def _rows(data: object) -> list[Row]:
    """Validate the JSON boundary before treating a table result as rows."""
    if not isinstance(data, list) or not all(isinstance(item, dict) for item in data):
        raise ValueError("Expected a list of database rows")
    return cast(list[Row], data)


def _chunked(seq: list[T], size: int) -> Iterator[list[T]]:
    """Yield successive size-length slices of a sequence."""
    for i in range(0, len(seq), size):
        yield seq[i:i + size]


def _select_newest_first(columns: str, limit: Optional[int] = None, refine: Callable[[Any], Any] | None = None) -> list[Row]:
    """Select rows newest-first, paging past PostgREST's per-request row cap.

    refine, if given, adds filters to each page's query."""
    rows: list[Row] = []
    while limit is None or len(rows) < limit:
        last = len(rows) + 999 if limit is None else limit - 1
        query = get_client().table(TABLE).select(columns)
        if refine:
            query = refine(query)
        page = (query.order("created_at", desc=True).order("id")
                .range(len(rows), last).execute().data or [])
        if not page:
            break
        rows.extend(_rows(page))
    return rows


def extraction(row: Row) -> Row:
    """Legacy imports sometimes store the JSON object as a string."""
    data = row.get("extracted_json")
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except json.JSONDecodeError:
            return {}
    return data if isinstance(data, dict) else {}


def other_reels_with_url(url: str, exclude_id: str) -> list[Row]:
    """[{id, status}] of every row except exclude_id saved under exactly this URL."""
    res = get_client().table(TABLE).select("id, status").eq("url", url).neq("id", exclude_id).execute()
    return _rows(res.data or [])


def reels_for_clustering() -> list[Row]:
    """Every row as {id, extracted_json, embedding}, with embedding as a list of floats or None."""
    rows: list[Row] = []
    for r in _select_newest_first("id, extracted_json, embedding"):
        embedding = r.get("embedding")
        if isinstance(embedding, str):  # PostgREST returns pgvector as text: "[0.1,0.2,...]"
            embedding = json.loads(embedding)
        rows.append({"id": r["id"], "extracted_json": extraction(r), "embedding": embedding})
    return rows


def reels_missing_embedding() -> list[Row]:
    """Rows with no search embedding yet, as [{id, extracted_json}]."""
    return _select_newest_first("id, extracted_json", refine=lambda q: q.is_("embedding", "null"))


def set_url(reel_id: str, url: str) -> None:
    get_client().table(TABLE).update({"url": url}).eq("id", reel_id).execute()


def set_embedding(reel_id: str, embedding: list[float]) -> None:
    get_client().table(TABLE).update({"embedding": embedding}).eq("id", reel_id).execute()


def nearest_cluster(embedding: list[float], min_similarity: float) -> Optional[str]:
    """Cluster of the most similar already-clustered reel at or above min_similarity, else None."""
    c = get_client()
    matches = c.rpc("match_reels", {"query_embedding": embedding, "match_threshold": min_similarity,
                                    "match_count": 10}).execute().data or []
    ids = [m["id"] for m in _rows(matches)]  # closest first
    if not ids:
        return None
    rows = c.table(TABLE).select("id, cluster").in_("id", ids).execute().data or []
    clusters = {r["id"]: r["cluster"] for r in _rows(rows) if r.get("cluster")}
    return next((clusters[i] for i in ids if i in clusters), None)


def set_cluster(reel_ids: list[str], cluster: Optional[str]) -> None:
    for chunk in _chunked(reel_ids, 100):
        get_client().table(TABLE).update({"cluster": cluster}).in_("id", chunk).execute()


def download_audio(path: str) -> bytes:
    return get_client().storage.from_(AUDIO_BUCKET).download(path)


def delete_audio(path: str) -> None:
    get_client().storage.from_(AUDIO_BUCKET).remove([path])


def delete_reel(reel_id: str) -> bool:
    """Delete a reel by id. Returns True if a row was removed, False if none matched."""
    res = get_client().table(TABLE).delete().eq("id", reel_id).execute()
    return bool(res.data)


def claim_next_pending() -> Optional[Row]:
    """Atomically claim the oldest pending reel: flip it to 'processing' and
    return the raw row. Returns None if the queue is empty or another worker
    won the claim."""
    c = get_client()
    now = datetime.now(timezone.utc).isoformat()
    res = (c.table(TABLE).select("*")
           .eq("status", "pending")
           .or_(f"next_attempt_at.is.null,next_attempt_at.lte.{now}")
           .order("created_at").limit(1).execute())
    rows = res.data or []
    if not rows:
        return None
    row = _rows(rows)[0]
    attempt_count = int(row.get("attempt_count") or 0) + 1
    payload = {
        "status": "processing",
        "processing_started_at": now,
        "next_attempt_at": None,
        "attempt_count": attempt_count,
    }
    upd = (c.table(TABLE).update(payload)
           .eq("id", row["id"]).eq("status", "pending").execute())
    if not upd.data:
        return None  # lost the race
    return {**row, **payload}


def update_reel_result(reel_id: str, title: str | None, raw_transcript: str, post_caption: str | None,
                       extracted_json: Row, status: str = "done", embedding: list[float] | None = None,
                       cluster: str | None = None,
                       url: Optional[str] = None) -> None:
    """Write pipeline results back onto an existing (claimed) row; url replaces a raw share link."""
    payload: Row = {
        "title": title,
        "raw_transcript": raw_transcript,
        "post_caption": post_caption,
        "extracted_json": extracted_json,
        "status": status,
        "error": None,
        "processing_started_at": None,
        "next_attempt_at": None,
    }
    if embedding is not None:
        payload["embedding"] = embedding
    if cluster is not None:
        payload["cluster"] = cluster
    if url is not None:
        payload["url"] = url
    get_client().table(TABLE).update(payload).eq("id", reel_id).execute()


def mark_failed(reel_id: str, error: str, status: str = "failed") -> None:
    """Mark a claimed row with a failure status, recording a truncated error message."""
    get_client().table(TABLE).update({
        "status": status,
        "error": str(error)[:500],
        "processing_started_at": None,
        "next_attempt_at": None,
    }).eq("id", reel_id).execute()


def recover_stale_processing(stale_before: datetime) -> int:
    """Return abandoned claims older than stale_before to the queue."""
    res = (get_client().table(TABLE).update({
        "status": "pending",
        "error": "Recovered stale processing claim",
        "processing_started_at": None,
    }).eq("status", "processing")
      .lt("processing_started_at", stale_before.astimezone(timezone.utc).isoformat())
      .execute())
    return len(res.data or [])


def heartbeat() -> None:
    """Record that the worker is alive; the dashboard warns when this goes stale."""
    get_client().table("worker_status").upsert(
        {"id": 1, "last_seen": datetime.now(timezone.utc).isoformat()}).execute()


def claim_next_cluster_job() -> Optional[Row]:
    """Atomically claim the oldest pending recompute request, like claim_next_pending."""
    c = get_client()
    rows = (c.table("cluster_jobs").select("*").eq("status", "pending")
            .order("created_at").limit(1).execute().data or [])
    if not rows:
        return None
    row = _rows(rows)[0]
    payload = {"status": "running", "started_at": datetime.now(timezone.utc).isoformat()}
    upd = (c.table("cluster_jobs").update(payload)
           .eq("id", row["id"]).eq("status", "pending").execute())
    if not upd.data:
        return None  # lost the race
    return {**row, **payload}


def finish_cluster_job(job_id: str, status: str, assigned: int = 0, error: Optional[str] = None) -> None:
    get_client().table("cluster_jobs").update({
        "status": status,
        "assigned": assigned,
        "error": str(error)[:500] if error else None,
        "finished_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", job_id).execute()


def recover_stale_cluster_jobs(stale_before: datetime) -> int:
    """Return recomputes abandoned by a crashed worker to the queue."""
    res = (get_client().table("cluster_jobs").update({"status": "pending", "started_at": None})
           .eq("status", "running")
           .lt("started_at", stale_before.astimezone(timezone.utc).isoformat())
           .execute())
    return len(res.data or [])


def schedule_retry(reel_id: str, error: str, next_attempt_at: datetime) -> None:
    """Release a claim for a future retry while preserving its attempt count."""
    get_client().table(TABLE).update({
        "status": "pending",
        "error": str(error)[:500],
        "processing_started_at": None,
        "next_attempt_at": next_attempt_at.astimezone(timezone.utc).isoformat(),
    }).eq("id", reel_id).execute()


def queue_snapshot() -> tuple[list[Row], str | None]:
    """Read only the metadata needed to check the local worker."""
    rows = _select_newest_first("id,status,source,attempt_count,processing_started_at,next_attempt_at")
    beats = _rows(get_client().table("worker_status").select("last_seen").eq("id", 1).execute().data)
    return rows, str(beats[0]["last_seen"]) if beats else None
