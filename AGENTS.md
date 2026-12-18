# Transcriber

Read [README.md](README.md) for commands, setup and deployment. This is a single-owner Instagram library designed for free tiers. Preserve reliable phone capture and fast retrieval on mobile.

## Architecture

- The React/Vite app in frontend/ signs in with a Supabase email link. queue.js writes owner actions directly. The Shortcut only inserts pending URLs. Keep the service key on the trusted home PC.
- backend/run_worker.py runs continuously or with --drain under Task Scheduler. backend/main.py processes jobs, backend/db.py owns persistence. Keep download work on a residential network. No FastAPI server or hosted backend is required.
- The worker claims the oldest eligible saved_reels row using a status comparison. It resolves Instagram share links to validated Reel or post URLs before checking for duplicates. It handles URL, audio and text, then cluster_jobs when no Reel is ready. A failed queue read must not look like a successful check-in.
- Preserve retry backoff, abandoned-claim recovery, model fallback, final-attempt caption fallback and temporary file cleanup. Only remove stored audio after a successful save. Failed jobs remain retryable.
- For fewer than 15 transcribed words, use only the caption for extraction. Reject missing captions before the model call. Retain raw text for inspection. Pasted text bypasses this gate.
- ReelExtraction validates core_topic, key_takeaway, action_items and tools_or_resources. Keep prompt, validation, storage and rendering in sync. Treat literal source URLs as authoritative.
- Embeddings use all-MiniLM-L6-v2 on the PC and the corresponding browser model. Changing either requires a compatibility check and potentially re-embedding the library. Saving must work even if embedding fails.
- useLibrary.js pages past the Supabase row limit and refreshes queued and newly shared Reels. Keep transcripts and captions out of bulk list reads. semanticSearch.js combines local words, database text searches and browser meaning search. Show degraded modes explicitly.
- App.jsx owns filters, selection by ID and local checklist state. Keep styling in index.css and App.css. Verify mobile and desktop, light and dark themes, keyboard use and failed or empty states.

## Changes

Write regression tests before changing behavior. Run the checks in README.md. Mock remote services in tests. Do not put private backups, cookies or credentials in version control. Schema changes, production writes, service retirement and deployments require the owner's authorization. Older plans and incident notes are historical context.
