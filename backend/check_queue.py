"""Read queue counts and the last successful worker check without changing any rows."""
from collections import Counter

import db
import main  # noqa: F401  load the same configuration as the scheduled worker


def report() -> None:
    rows, last_seen = db.queue_snapshot()
    print(f"Worker last checked in (UTC) {last_seen or 'unknown'}")
    print(f"Total rows {len(rows)}")
    for status, count in sorted(Counter(str(r["status"]) for r in rows).items()):
        print(f"{status} {count}")
    unfinished = [r for r in rows if r["status"] != "done"]
    for r in unfinished[:10]:
        print(f"{r['id']} {r['status']} {r['source']} attempts={r['attempt_count']} "
              f"started={r['processing_started_at']} retry={r['next_attempt_at']}")


if __name__ == "__main__":
    report()
