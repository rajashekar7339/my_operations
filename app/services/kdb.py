from __future__ import annotations

import json
import os
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

BASE_DIR = Path(__file__).resolve().parent.parent.parent
CONFIG_PATH = BASE_DIR / "config" / "kdb.yaml"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "kdb_queries.sqlite3"

DEFAULT_PORT = 2345
DEFAULT_TIMEOUT_SECONDS = 60.0
DEFAULT_MAX_RESULT_MB = 30.0
PLACEHOLDER_HOSTS = {"your_kdb_host", "change_me", "kdb-host.example"}


class KdbError(Exception):
    """Error surfaced to the KDB Console UI."""


def load_config() -> dict[str, Any]:
    raw: dict[str, Any] = {}
    if CONFIG_PATH.exists():
        with CONFIG_PATH.open(encoding="utf-8") as f:
            loaded = yaml.safe_load(f) or {}
        if not isinstance(loaded, dict):
            raise KdbError(f"{CONFIG_PATH} must contain a YAML map.")
        raw = loaded

    try:
        host = str(os.environ.get("KDB_HOST") or raw.get("host") or "").strip()
        port = int(os.environ.get("KDB_PORT") or raw.get("port") or DEFAULT_PORT)
        timeout = float(
            os.environ.get("KDB_TIMEOUT")
            or raw.get("timeout_seconds")
            or DEFAULT_TIMEOUT_SECONDS
        )
        max_mb = float(raw.get("max_result_mb") or DEFAULT_MAX_RESULT_MB)
    except (TypeError, ValueError) as exc:
        raise KdbError(f"Invalid KDB configuration in {CONFIG_PATH}: {exc}") from exc

    if not 0 < port < 65536:
        raise KdbError(f"Invalid KDB port: {port}")
    if timeout <= 0 or max_mb <= 0:
        raise KdbError("KDB timeout and max_result_mb must be positive.")

    return {
        "host": host,
        "port": port,
        "timeout_seconds": timeout,
        "max_result_mb": max_mb,
        "configured": bool(host) and host.lower() not in PLACEHOLDER_HOSTS,
    }


def endpoint_info() -> dict[str, Any]:
    config = load_config()
    return {
        "host": config["host"],
        "port": config["port"],
        "target": f"{config['host']}:{config['port']}",
        "configured": config["configured"],
        "timeout_seconds": config["timeout_seconds"],
    }


def _base_url(config: dict[str, Any]) -> str:
    return f"http://{config['host']}:{config['port']}"


def run_query(query: str, as_json: bool = True) -> dict[str, Any]:
    """Evaluate a q expression through the kdb+ HTTP interface.

    With ``as_json`` the expression is wrapped in ``.j.j`` so the browser can
    render a real table instead of parsing fixed-width q console output.
    """
    expr = (query or "").strip()
    if not expr:
        raise KdbError("Enter a q expression to run.")

    config = load_config()
    if not config["configured"]:
        raise KdbError(
            "KDB endpoint is not configured. Edit config/kdb.yaml or set the "
            "KDB_HOST (and optionally KDB_PORT) environment variable."
        )

    if as_json and not expr.startswith(".j."):
        expr = f".j.j {expr}"

    url = f"{_base_url(config)}/{urllib.parse.quote(expr, safe='')}"
    max_bytes = int(config["max_result_mb"] * 1024 * 1024)
    started = time.perf_counter()

    try:
        with urllib.request.urlopen(
            url, timeout=config["timeout_seconds"]
        ) as response:
            raw = response.read(max_bytes + 1)
    except urllib.error.HTTPError as exc:
        detail = _error_body(exc)
        message = f"KDB returned HTTP {exc.code}"
        if detail:
            message = f"{message}: {detail}"
        raise KdbError(message) from exc
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, TimeoutError):
            raise KdbError(
                f"Timed out after {config['timeout_seconds']:g}s calling "
                f"{_base_url(config)}."
            ) from exc
        raise KdbError(
            f"Cannot reach KDB at {_base_url(config)}: {exc.reason}"
        ) from exc
    except TimeoutError as exc:
        raise KdbError(
            f"Timed out after {config['timeout_seconds']:g}s calling "
            f"{_base_url(config)}."
        ) from exc

    if len(raw) > max_bytes:
        raise KdbError(
            f"Result exceeded {config['max_result_mb']:g} MB. Add a filter or "
            "row limit to the query and try again."
        )

    elapsed_ms = int(round((time.perf_counter() - started) * 1000))
    text = raw.decode("utf-8", "replace")
    result: dict[str, Any] = {
        "ok": True,
        "mode": "json" if as_json else "text",
        "target": f"{config['host']}:{config['port']}",
        "query": query,
        "elapsed_ms": elapsed_ms,
        "bytes": len(raw),
    }

    if as_json:
        try:
            result["data"] = json.loads(text)
        except json.JSONDecodeError:
            result["data"] = None
            result["text"] = text
            result["json_error"] = (
                "KDB response was not valid JSON; showing raw text instead."
            )
        else:
            # The parsed data is what the UI renders. Don't also ship the raw
            # JSON string to the browser; for large results that nearly doubles
            # the response size and browser memory.
            if result["data"] is None:
                result["text"] = text
    else:
        result["text"] = text
    return result


def _error_body(exc: urllib.error.HTTPError) -> str:
    try:
        return exc.read().decode("utf-8", "replace").strip()[:2000]
    except OSError:
        return ""


def _connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS saved_queries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def list_saved_queries() -> list[dict[str, Any]]:
    try:
        with closing(_connect()) as conn:
            rows = conn.execute(
                "SELECT id, name, body, created_at, updated_at "
                "FROM saved_queries ORDER BY name COLLATE NOCASE, id"
            ).fetchall()
    except sqlite3.Error as exc:
        raise KdbError(f"Saved-query database error: {exc}") from exc
    return [dict(row) for row in rows]


def create_saved_query(name: str, body: str) -> dict[str, Any]:
    name = (name or "").strip()
    body = (body or "").strip()
    if not name:
        raise KdbError("Give the query a name before saving.")
    if not body:
        raise KdbError("There is no query to save.")
    if len(name) > 120:
        raise KdbError("Query names must be 120 characters or fewer.")

    now = _now()
    try:
        with closing(_connect()) as conn, conn:
            cursor = conn.execute(
                "INSERT INTO saved_queries (name, body, created_at, updated_at) "
                "VALUES (?, ?, ?, ?)",
                (name, body, now, now),
            )
            row = conn.execute(
                "SELECT id, name, body, created_at, updated_at "
                "FROM saved_queries WHERE id = ?",
                (cursor.lastrowid,),
            ).fetchone()
    except sqlite3.Error as exc:
        raise KdbError(f"Saved-query database error: {exc}") from exc

    if row is None:
        raise KdbError("Could not read back the saved query.")
    return dict(row)


def delete_saved_query(query_id: int) -> None:
    try:
        with closing(_connect()) as conn, conn:
            cursor = conn.execute(
                "DELETE FROM saved_queries WHERE id = ?", (query_id,)
            )
    except sqlite3.Error as exc:
        raise KdbError(f"Saved-query database error: {exc}") from exc

    if cursor.rowcount == 0:
        raise KdbError("Saved query not found.")
