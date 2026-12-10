# My Operations — CLAUDE.md

High-level map for agents and developers working in this folder. **Keep this file updated** whenever tasks, APIs, or structure change.

## Purpose

Small FastAPI web toolkit for calculations and related quick tasks. UI and JSON APIs run on the **same port** (default `:8000`).

## Run

```bash
cd my_operations
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Or from Cursor: **Run and Debug** → **My Operations** (installs `requirements.txt`, then starts uvicorn). For the App Dashboard mock: **Mock Actuators** (`:9001`) or **My Operations + Mock** (both).

Open http://127.0.0.1:8000

## Folder map

| Path | Role |
|------|------|
| `.vscode/launch.json` | Cursor/VS Code launch config for uvicorn |
| `.vscode/tasks.json` | Pre-launch task: `pip install -r requirements.txt` |
| `app/main.py` | FastAPI app: mounts static files, serves `index.html`, includes routers |
| `app/routers/calculators.py` | HTTP endpoints under `/api/*` |
| `app/routers/dashboard.py` | `GET /api/dashboard` — app version matrix |
| `app/services/calculators.py` | Sustain TPS and fixed dataset duration formulas |
| `app/services/dashboard.py` | YAML config load, parallel actuator GETs, version tones |
| `app/routers/kdb.py` | KDB Console endpoints under `/api/kdb/*` |
| `app/services/kdb.py` | kdb+ HTTP proxy, `.j.j` JSON wrapping, SQLite saved queries |
| `config/apps.yaml` | App × environment actuator URLs (local mock by default) |
| `config/apps.example.yaml` | Template for real environment URLs |
| `config/kdb.yaml` | kdb+ host/port/timeout for KDB Console (local mock by default) |
| `data/` | Runtime SQLite store for saved queries (gitignored) |
| `templates/index.html` | Shell: sidebar + task panels |
| `static/css/app.css` | UI styles |
| `static/js/app.js` | Sidebar nav, form submit, (i) info popovers |
| `CLAUDE.md` | This file — architecture and extension guide |
| `PLAN.md` | Original implementation plan and design spec |
| `.cursor/rules/my-operations-docs.mdc` | Cursor rule: read/update CLAUDE.md on changes |

## Architecture

```
Browser (:8000)
 → GET /                 → redirect to /tps_calculator
 → GET /tps_calculator   → Jinja shell (TPS panel active)
 → GET /app_dashboard    → Jinja shell (dashboard panel active)
 → /static/*             → CSS, JS
 → POST /api/sustain     → app/services/calculators.py
 → POST /api/duration    → app/services/calculators.py
 → GET /api/dashboard    → app/services/dashboard.py → config/apps.yaml
 → POST /api/kdb/run     → app/services/kdb.py → kdb+ HTTP endpoint
 → /api/kdb/queries      → app/services/kdb.py → data/kdb_queries.sqlite3
```

Sidebar clicks update the URL via `history.pushState` so refresh stays on the current task.
## Current sidebar tasks

### 1. TPS Calculator (`id: tps`, path: `/tps_calculator`)

Single screen with two calculators side by side.

#### Sustain TPS

| Input | Field |
|-------|-------|
| TPS | `tps` |
| Duration | `minutes` |

**Formula:** `transactions = tps × 60 × minutes`

**API:** `POST /api/sustain`  
**Body:** `{ "tps": 300, "minutes": 20 }`  
**Response:** `{ "transactions", "formula", "explanation", "inputs" }`

**Logic:** `app/services/calculators.py` → `calculate_sustain_tps()`

#### Fixed Dataset Duration

| Input | Field |
|-------|-------|
| Total transactions | `transactions` |
| TPS | `tps` |

**Formula:** `seconds = transactions ÷ tps` (minutes = seconds ÷ 60)

**API:** `POST /api/duration`  
**Body:** `{ "transactions": 1000000, "tps": 300 }`  
**Response:** `{ "seconds", "minutes", "formula", "explanation", "inputs" }`

**Logic:** `app/services/calculators.py` → `calculate_duration()`

### 2. App Dashboard (`id: dashboard`, path: `/app_dashboard`)

Matrix of **App1 / App2 / App3** × environments × regions. Layout is inferred from each app’s `urls` map in [`config/apps.yaml`](config/apps.yaml) — no separate environments list. Every env uses region keys (e.g. `east` / `west`). Use a URL string, or `N/A` when that region does not exist (no HTTP call; cell shows N/A).

**API:** `GET /api/dashboard`

**Cell tones (per app row, across all region cells):**
- **Green** (`match`) — version matches the majority among healthy cells
- **Yellow** (`conflict`) — healthy but different version
- **Red** (`error`) — timeout, non-200, or missing version
- **Muted** (`na`) — YAML value is `N/A` (skipped; does not count toward majority)

**Logic:** `app/services/dashboard.py`

#### Local mock (outside repo)

Sibling folder `../mock_actuators/` on port **9001** — do not check in. See that folder's README.

```bash
# Terminal 1
cd ../mock_actuators && uvicorn mock:app --reload --port 9001

# Terminal 2 — My Operations
uvicorn app.main:app --reload --port 8000
```

Swap URLs in `config/apps.yaml` for real actuator endpoints when ready.

### 3. KDB Console (`id: kdb`, path: `/kdb_console`)

Multiline q editor that proxies expressions to the kdb+ HTTP interface — the same `http://<host>:<port>/<q expression>` the team uses in a browser.

**Endpoint config:** `config/kdb.yaml` (`host`, `port`, `timeout_seconds`, `max_result_mb`). The checked-in default is the local mock at `127.0.0.1:9002`; swap it for the real host when ready. `KDB_HOST`, `KDB_PORT`, and `KDB_TIMEOUT` env vars override the file.

**How it works:**
- `app/services/kdb.py` URL-encodes the expression and GETs it from the kdb+ HTTP endpoint.
- JSON mode (default) prefixes `.j.j ` so table results come back as JSON and the UI renders a real table.
- Raw mode returns the q console text output.
- Table results have a generic client-side filter: it matches text across every column, so no schema-specific filter fields are needed. Space-separated terms are ANDed.
- Tables paginate at 50 rows per page by default (selector: 50/100/200). The filter always runs over the full response, then pagination applies to the filtered rows.
- Saved queries live in SQLite at `data/kdb_queries.sqlite3` (gitignored); the table is created on first use.
- `AgentData` rows contain `time`, `sym`, and 19 data fields.

**APIs:**
- `GET /api/kdb/info` — `{ host, port, target, configured, timeout_seconds }`
- `POST /api/kdb/run` — body `{ "query": "select from AgentData", "json_result": true }` → `{ ok, mode, target, query, elapsed_ms, bytes, data?, text?, json_error? }` (`text` is included for raw mode and JSON-parse fallback only)
- `GET /api/kdb/queries` — `{ "queries": [{ id, name, body, created_at, updated_at }] }`
- `POST /api/kdb/queries` — body `{ "name": "…", "body": "select …" }`
- `DELETE /api/kdb/queries/{id}` — 204 on success

**Safety:** expressions execute on the kdb+ process with its permissions. Keep console queries read-only and filter large tables (date/partition or row limit); the proxy caps responses at `max_result_mb`.

#### Local mock (outside repo)

Sibling folder `../mock_kdb/` on port **9002** — do not check in. It is a dependency-free Python HTTP server that mimics the kdb+ GET interface with a small persisted `AgentData` dataset (90 rows × `time`, `sym`, 19 metrics) in `data/agent_data.json`. It supports the console examples (`tables[]`, `meta`, `count`, `N#select`, simple `where`, and `count`/`avg`/`min`/`max`/`sum ... by sym`) — not full q.

```bash
# Terminal 1 — mock KDB
cd ../mock_kdb && python mock.py

# Terminal 2 — My Operations
uvicorn app.main:app --reload --port 8000
```

Then open `/kdb_console`. The mock returns `'nyi` for unsupported expressions, which also exercises the error path. Swap `config/kdb.yaml` back to the real actuator host when available.

## API response contract

Every calculator returns:

- Primary result fields (e.g. `transactions`, `seconds`)
- `formula` — human-readable formula string (shown in (i) popover)
- `explanation` — worked example with input values
- `inputs` — echo of request inputs

## How to add a new task

1. **Logic** — Add a function in `app/services/` returning `{ result fields, formula, explanation, inputs }`.
2. **Router** — Add Pydantic request model + `POST /api/<task>` in `app/routers/` (or new router included in `app/main.py`).
3. **Sidebar** — Add entry to `TASKS` in `app/main.py` with `id`, `title`, and `path`, plus a matching `GET` route that renders the shell.
4. **UI panel** — Add `<section class="task-panel">` in `templates/index.html` with form + result card + (i) popover.
5. **JS** — Add form handler in `static/js/app.js` calling the new endpoint.
6. **CLAUDE.md** — Document the new task in "Current sidebar tasks" and update folder map if needed.

## UI notes

- Left sidebar lists tasks; clicking switches panels and updates the URL (`/tps_calculator`, `/app_dashboard`, `/kdb_console`).
- Refresh or direct links stay on the active task.
- Each calculator result has an **(i)** icon; popover shows `formula` and `explanation` from API response.
- KDB Console: multiline q editor, **Ctrl+Enter** runs the query, JSON mode is applied server-side via `.j.j`, and saved queries persist in SQLite (`data/kdb_queries.sqlite3`). Table results have a generic all-columns filter and client-side pagination (50 rows/page default).
- Do not duplicate formula logic in JavaScript — always use backend `formula` / `explanation`.

## Dependencies

- FastAPI, Uvicorn, Jinja2, Pydantic — see `requirements.txt`
