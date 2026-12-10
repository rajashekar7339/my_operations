# My Operations

FastAPI app with a sidebar UI for quick calculations and related tasks. HTML and JSON APIs run on the same port.

## Setup

```bash
cd my_operations
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## Run

```bash
uvicorn app.main:app --reload --port 8000
```

Or from Cursor: **Run and Debug** → **My Operations** (installs dependencies first).

Open http://127.0.0.1:8000

## Tasks

| Task | Description |
|------|-------------|
| TPS Calculator | Sustain TPS + Fixed Dataset Duration side by side |
| App Dashboard | App1–3 version matrix across envs/regions (east/west) with conflict coloring |
| KDB Console | Run q expressions against kdb+ over HTTP; table results and saved queries |

Click the **(i)** icon on calculator results to see the formula and worked example.

### App Dashboard local test

```bash
cd ../mock_actuators && uvicorn mock:app --reload --port 9001
```

Then run My Operations and open **App Dashboard**.

### KDB Console

Point `config/kdb.yaml` at your kdb+ HTTP endpoint (the same `host:port` you use in the browser), or set `KDB_HOST` / `KDB_PORT` environment variables. Open **KDB Console**, type a q expression, and press **Ctrl+Enter** to run it. Results render as tables via the `.j.j` JSON view, with a generic filter box that searches every column and pagination (50/100/200 rows per page); filtering always covers the full response, not just the current page. Saved queries are stored in SQLite at `data/kdb_queries.sqlite3`.

The checked-in config points at a local mock on `127.0.0.1:9002`. To try the console without a kdb+ install:

```bash
cd ../mock_kdb && python mock.py     # terminal 1
uvicorn app.main:app --reload --port 8000   # terminal 2, from my_operations
```

The mock serves 90 `AgentData` records (`time`, `sym`, 19 metrics) and understands the console examples; it is not a q engine. See `../mock_kdb/README.md`.

## Docs for agents

See [CLAUDE.md](CLAUDE.md) for architecture and how to add new tasks.
