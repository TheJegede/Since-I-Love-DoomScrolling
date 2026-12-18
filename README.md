# Transcriber

Share an Instagram Reel from your phone and find its links, transcript or takeaway later in [your library](https://reels-transcriber.vercel.app).

## Everyday use

1. Share to the iPhone Shortcut, or choose **Add** for a URL, audio file, pasted text or Instagram saved_posts.json export.
2. Your PC checks for work every five minutes. Saves wait in Supabase while the PC is asleep. A large import may take several runs.
3. Search for remembered words, a tool or an idea. Exact word results appear before related results. The first meaning search downloads a model to this browser.
4. Open a result to read the source, follow links or check off steps. Checkmarks stay in this browser. **Filters** contains topics, tools, date order and manual topic regrouping. Choose **failed** to retry saves or **unsupported** to open posts without downloadable video.

## How it runs

The signed-in dashboard and phone write to Supabase. The scheduled Python worker downloads Reels on a residential connection, transcribes audio using Groq Whisper, extracts structured information and updates the same row. The dashboard reads Supabase directly. No application server is required. The project targets free tiers and depends on their quotas.

## Local setup

Use Python 3.11+, ffmpeg and ffprobe, and a Node version supported by the installed Vite release. Copy .env.example to .env at the repository root. Fill in the Groq and Supabase credentials. Only the trusted PC gets the service key. Keep browser cookies in backend/cookies.txt if Instagram requires sign-in.

From PowerShell in the project root, choose either scheduled or interactive processing. Both use the same queue.

```powershell
# Install once, then register the hidden five-minute task
./backend/run_local.ps1 -SetupOnly
./backend/schedule_worker.ps1

# Alternatively, install and run in the foreground
./backend/run_local.ps1
```

For the dashboard, copy frontend/.env.example to frontend/.env.local and use the Supabase URL and public key. Set those same two values in Vercel. Pushing main deploys the frontend.

```powershell
Set-Location frontend
npm ci
npm run dev
```

## Supabase prerequisites

This checkout expects an existing project. The [migration SQL](docs/sql/supabase-only.sql) extends an existing saved_reels table. It is not a standalone installer. Keep production schema changes in the Supabase SQL Editor.

- saved_reels stores the URL, title, source, transcript, caption, extraction, creation date, status, error, audio path, cluster, retry metadata and a 384-dimensional search vector. Use unique IDs with a database default and a unique URL. See the [search function](docs/superpowers/specs/2026-10-10-semantic-search-design.md#database-supabase-sql-editor--run-by-hand-before-deploying-code).
- Set up one owner with email link sign-in, allowed redirect URLs and owner-only access to the library, cluster_jobs, worker_status and the private audio-uploads bucket. Confirm that a signed-out request sees zero rows. For an existing library with the old public read policy, use the [separate privacy change](docs/sql/private-library.sql) after verifying owner access and the Shortcut headers.
- The iPhone Shortcut only needs to insert a pending Instagram URL. In Get Contents of URL, POST to the project REST endpoint /rest/v1/saved_reels with the public apikey, JSON content type and Prefer set to return=minimal. Supply url, status pending, source share and an empty extracted_json object. Never use the service key. Test a share before changing permissions.

## Checks and recovery

```powershell
# From the repository root
./backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
./backend/.venv/Scripts/python.exe -m pytest backend
./backend/.venv/Scripts/python.exe -m ruff check backend
./backend/.venv/Scripts/python.exe -m mypy --strict backend --exclude 'test_pipeline|\.venv'
./backend/.venv/Scripts/python.exe backend/check_queue.py
Set-Location frontend
npm test
npm run lint
npm run build
```

If saves stop moving, check Task Scheduler for InstagramTranscriberQueueDrainer and compare the last run with the worker check-in. A failed drain exits with an error. The latest caught drain failure is recorded in backend/last-worker-error.log. Refresh expired cookies before retrying. For an unsupported post, paste the caption instead.

Use backend/export_reels.py for a private backup before maintenance. backend/normalize_urls.py defaults to a dry run. backend/backfill_embeddings.py writes missing vectors. These tools access the configured database. Tests use local substitutes.
