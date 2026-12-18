"""Process queued Reels and topic grouping requests on this PC.

Pass --drain to exit once the queue is empty instead of idling.
"""
import os
import sys

if sys.stderr is None:  # pythonw.exe (the scheduled task) has no console; give logging and yt-dlp somewhere to write
    sys.stdout = sys.stderr = open(os.devnull, "w")

from importlib.metadata import version

from main import logger, run_worker  # importing main loads .env and configures logging

if __name__ == "__main__":
    logger.info("Standalone reels queue worker started locally.")
    logger.info("yt-dlp version: %s", version("yt-dlp"))

    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_KEY"):
        logger.error("SUPABASE_URL / SUPABASE_SERVICE_KEY env vars not set. Exiting.")
        sys.exit(1)

    drain_mode = "--drain" in sys.argv
    if drain_mode:
        logger.info("Running in DRAIN mode. Will exit once queue is empty.")
    try:
        run_worker(drain=drain_mode)
    except Exception as exc:
        # Scheduled runs have no console. Keep only the last failure, without private row data.
        from datetime import datetime
        from pathlib import Path

        Path(__file__).with_name("last-worker-error.log").write_text(
            f"{datetime.now().astimezone().isoformat()} {type(exc).__name__}\n", encoding="utf-8")
        raise
