(function () {
  "use strict";

  const navItems = document.querySelectorAll(".nav-item");
  const panels = document.querySelectorAll(".task-panel");

  const PATH_TO_TASK = {
    "/tps_calculator": "tps",
    "/app_dashboard": "dashboard",
    "/kdb_console": "kdb",
  };

  // App Dashboard elements (needed early for activateTask)
  const dashboardBody = document.getElementById("dashboard-body");
  const dashboardMeta = document.getElementById("dashboard-meta");
  const dashboardError = document.getElementById("dashboard-error");
  const dashboardRefresh = document.getElementById("dashboard-refresh");

  // KDB Console elements
  const kdbTarget = document.getElementById("kdb-target");
  const kdbQuery = document.getElementById("kdb-query");
  const kdbRun = document.getElementById("kdb-run");
  const kdbJson = document.getElementById("kdb-json");
  const kdbSaveName = document.getElementById("kdb-save-name");
  const kdbSaveBtn = document.getElementById("kdb-save");
  const kdbSaveMsg = document.getElementById("kdb-save-msg");
  const kdbResult = document.getElementById("kdb-result");
  const kdbResultMeta = document.getElementById("kdb-result-meta");
  const kdbErrorEl = document.getElementById("kdb-error");
  const kdbTableWrap = document.getElementById("kdb-table-wrap");
  const kdbRaw = document.getElementById("kdb-raw");
  const kdbNote = document.getElementById("kdb-note");
  const kdbSavedList = document.getElementById("kdb-saved-list");
  const kdbSavedEmpty = document.getElementById("kdb-saved-empty");

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function actuatorLink(cell) {
    if (!cell || !cell.url || cell.na) return "";
    const href = escapeHtml(cell.url);
    return `<a class="dashboard-cell-link" href="${href}" target="_blank" rel="noopener noreferrer" title="${href}" aria-label="Open actuator">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
        <polyline points="15 3 21 3 21 9"/>
        <line x1="10" y1="14" x2="21" y2="3"/>
      </svg>
    </a>`;
  }

  function renderCell(cell) {
    if (!cell) {
      return `<td class="dashboard-cell tone-na">N/A</td>`;
    }
    if (cell.na || cell.tone === "na") {
      return `<td class="dashboard-cell tone-na">N/A</td>`;
    }
    const tone = cell.tone || "error";
    const link = actuatorLink(cell);
    if (cell.ok && cell.version) {
      const sub = cell.tone === "conflict" ? "differs from majority" : "";
      return `<td class="dashboard-cell tone-${tone}">
        <div class="dashboard-cell-main">
          <span>${cell.version}</span>
          ${link}
        </div>
        ${sub ? `<span class="dashboard-cell-sub">${sub}</span>` : ""}
      </td>`;
    }
    const label = cell.status ? `HTTP ${cell.status}` : (cell.error || "Error");
    return `<td class="dashboard-cell tone-error">
      <div class="dashboard-cell-main">
        <span>${label}</span>
        ${link}
      </div>
    </td>`;
  }

  function renderDashboardHeader(data) {
    const thead = document.querySelector("#dashboard-table thead");
    const envs = data.environments;
    const columns = data.columns;
    const hasRegions = columns.some((c) => c.region);

    if (!hasRegions) {
      thead.innerHTML =
        "<tr><th scope=\"col\">App</th>" +
        columns.map((c) => `<th scope="col">${c.label}</th>`).join("") +
        "</tr>";
      return;
    }

    const top = ['<th scope="col" rowspan="2">App</th>'];
    const bottom = [];

    for (const env of envs) {
      const regions = env.regions || [];
      if (!regions.length) {
        top.push(`<th scope="col" rowspan="2">${env.id}</th>`);
      } else {
        top.push(
          `<th scope="colgroup" colspan="${regions.length}">${env.id}</th>`
        );
        for (const region of regions) {
          bottom.push(`<th scope="col">${region}</th>`);
        }
      }
    }

    thead.innerHTML =
      `<tr>${top.join("")}</tr>` +
      (bottom.length ? `<tr>${bottom.join("")}</tr>` : "");
  }

  function renderDashboard(data) {
    const columns = data.columns;
    renderDashboardHeader(data);

    dashboardBody.innerHTML = data.apps
      .map((app) => {
        const cells = columns
          .map((col) => renderCell(app.cells[col.key]))
          .join("");
        const conflict = app.has_conflict
          ? ' <span class="dashboard-cell-sub">conflict</span>'
          : "";
        return `<tr>
          <td class="dashboard-app-name">${app.name}${conflict}</td>
          ${cells}
        </tr>`;
      })
      .join("");

    if (data.checked_at) {
      const when = new Date(data.checked_at).toLocaleString();
      dashboardMeta.textContent = `Last checked: ${when}`;
      dashboardMeta.classList.remove("hidden");
    }
  }

  async function loadDashboard() {
    if (!dashboardBody) return;
    dashboardError.classList.add("hidden");
    dashboardRefresh.disabled = true;
    dashboardBody.innerHTML =
      '<tr><td class="dashboard-loading">Loading…</td></tr>';

    try {
      const res = await fetch("/api/dashboard");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || res.statusText || "Request failed");
      }
      renderDashboard(data);
    } catch (err) {
      dashboardBody.innerHTML = "";
      dashboardError.textContent = err.message;
      dashboardError.classList.remove("hidden");
    } finally {
      dashboardRefresh.disabled = false;
    }
  }

  function activateTask(taskId, { push = false } = {}) {
    const btn = document.querySelector(`.nav-item[data-task="${taskId}"]`);
    if (!btn) return;

    navItems.forEach((n) => {
      n.classList.remove("active");
      n.setAttribute("aria-current", "false");
    });
    panels.forEach((p) => p.classList.remove("active"));

    btn.classList.add("active");
    btn.setAttribute("aria-current", "page");
    document.getElementById(`panel-${taskId}`)?.classList.add("active");

    const path = btn.dataset.path;
    if (path && push && window.location.pathname !== path) {
      history.pushState({ taskId }, "", path);
    }

    if (taskId === "dashboard") {
      loadDashboard();
    }
    if (taskId === "kdb") {
      loadKdbInfo();
      loadKdbSaved();
    }
  }

  // Sidebar navigation
  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      activateTask(btn.dataset.task, { push: true });
    });
  });

  window.addEventListener("popstate", () => {
    const taskId = PATH_TO_TASK[window.location.pathname] || "tps";
    activateTask(taskId);
  });

  // Load dashboard if this page was opened/refreshed on that route
  if (PATH_TO_TASK[window.location.pathname] === "dashboard") {
    loadDashboard();
  }

  // Load KDB console metadata if this page was opened/refreshed on that route
  if (PATH_TO_TASK[window.location.pathname] === "kdb") {
    loadKdbInfo();
    loadKdbSaved();
  }

  dashboardRefresh?.addEventListener("click", () => loadDashboard());

  // Info popover toggle
  document.querySelectorAll(".info-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetId = btn.dataset.infoTarget;
      const popover = document.getElementById(targetId);
      if (!popover) return;

      const isOpen = !popover.classList.contains("hidden");
      document.querySelectorAll(".info-popover").forEach((p) => p.classList.add("hidden"));
      document.querySelectorAll(".info-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));

      if (!isOpen) {
        popover.classList.remove("hidden");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  document.addEventListener("click", () => {
    document.querySelectorAll(".info-popover").forEach((p) => p.classList.add("hidden"));
    document.querySelectorAll(".info-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));
  });

  function formatNumber(n, decimals = 0) {
    return Number(n).toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function showError(form, message) {
    let el = form.querySelector(".error-msg");
    if (!el) {
      el = document.createElement("p");
      el.className = "error-msg";
      form.appendChild(el);
    }
    el.textContent = message;
  }

  function clearError(form) {
    form.querySelector(".error-msg")?.remove();
  }

  async function postJson(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || res.statusText || "Request failed");
    }
    return data;
  }

  // ---------- KDB Console ----------
  const KDB_MAX_ROWS = 500;
  let kdbSaved = [];
  let kdbMsgTimer = null;

  function kdbFlash(message, isError = false) {
    if (!kdbSaveMsg) return;
    kdbSaveMsg.textContent = message;
    kdbSaveMsg.classList.toggle("kdb-msg-error", isError);
    kdbSaveMsg.classList.remove("hidden");
    clearTimeout(kdbMsgTimer);
    kdbMsgTimer = setTimeout(() => kdbSaveMsg.classList.add("hidden"), 5000);
  }

  function kdbShowError(message) {
    if (!kdbErrorEl) return;
    kdbErrorEl.textContent = message;
    kdbErrorEl.classList.remove("hidden");
  }

  function kdbHideError() {
    if (!kdbErrorEl) return;
    kdbErrorEl.textContent = "";
    kdbErrorEl.classList.add("hidden");
  }

  function formatBytes(bytes) {
    if (typeof bytes !== "number" || Number.isNaN(bytes)) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function kdbCellText(value) {
    let text;
    if (value === null || value === undefined) {
      text = "";
    } else if (typeof value === "object") {
      text = JSON.stringify(value);
    } else {
      text = String(value);
    }
    return text.length > 500 ? text.slice(0, 500) + "…" : text;
  }

  function renderKdbTable(rows) {
    const columns = [];
    const seen = new Set();
    rows.slice(0, KDB_MAX_ROWS).forEach((row) => {
      Object.keys(row).forEach((key) => {
        if (!seen.has(key)) {
          seen.add(key);
          columns.push(key);
        }
      });
    });

    if (!columns.length) {
      return { raw: JSON.stringify(rows, null, 2) };
    }

    const head = `<thead><tr>${columns
      .map((col) => `<th scope="col">${escapeHtml(col)}</th>`)
      .join("")}</tr></thead>`;

    const body = rows
      .slice(0, KDB_MAX_ROWS)
      .map((row) => {
        const cells = columns
          .map((col) => `<td>${escapeHtml(kdbCellText(row[col]))}</td>`)
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");

    const note =
      rows.length > KDB_MAX_ROWS
        ? `Showing the first ${KDB_MAX_ROWS.toLocaleString()} of ${rows.length.toLocaleString()} rows.`
        : "";

    return {
      html: `<table class="kdb-table">${head}<tbody>${body}</tbody></table>`,
      note,
    };
  }

  function renderKdbJson(data) {
    if (Array.isArray(data)) {
      if (!data.length) {
        return { html: '<p class="kdb-empty">0 rows</p>' };
      }
      if (data.every((row) => row && typeof row === "object" && !Array.isArray(row))) {
        return renderKdbTable(data);
      }
      return renderKdbTable(data.map((value) => ({ value })));
    }

    if (data && typeof data === "object") {
      const entries = Object.entries(data);
      if (!entries.length) {
        return { raw: JSON.stringify(data, null, 2) };
      }
      return renderKdbTable(entries.map(([key, value]) => ({ key, value })));
    }

    return { raw: JSON.stringify(data, null, 2) };
  }

  function renderKdbResult(payload) {
    if (!kdbResult) return;
    kdbHideError();

    let meta = `${payload.elapsed_ms} ms · ${payload.target}`;
    if (payload.bytes) meta += ` · ${formatBytes(payload.bytes)}`;
    kdbResultMeta.textContent = meta;

    const hasData =
      payload.mode === "json" &&
      Object.prototype.hasOwnProperty.call(payload, "data") &&
      payload.data !== null;

    if (hasData) {
      const rendered = renderKdbJson(payload.data);
      if (Object.prototype.hasOwnProperty.call(rendered, "raw")) {
        kdbTableWrap.innerHTML = "";
        kdbRaw.textContent = rendered.raw;
        kdbRaw.classList.remove("hidden");
      } else {
        kdbRaw.classList.add("hidden");
        kdbTableWrap.innerHTML = rendered.html;
      }
      const note = payload.json_error || rendered.note || "";
      kdbNote.textContent = note;
      kdbNote.classList.toggle("hidden", !note);
      return;
    }

    kdbTableWrap.innerHTML = "";
    kdbRaw.textContent = payload.text || "";
    kdbRaw.classList.remove("hidden");
    const note = payload.json_error || "";
    kdbNote.textContent = note;
    kdbNote.classList.toggle("hidden", !note);
  }

  async function runKdbQuery() {
    if (!kdbQuery || !kdbRun) return;
    const query = kdbQuery.value.trim();

    if (!query) {
      if (kdbResult) kdbResult.classList.remove("hidden");
      kdbResultMeta.textContent = "";
      kdbTableWrap.innerHTML = "";
      kdbRaw.classList.add("hidden");
      kdbShowError("Enter a q expression to run.");
      kdbQuery.focus();
      return;
    }

    kdbRun.disabled = true;
    kdbRun.textContent = "Running…";
    if (kdbResult) kdbResult.classList.remove("hidden");
    kdbResultMeta.textContent = "Running…";
    kdbTableWrap.innerHTML = "";
    kdbRaw.classList.add("hidden");
    kdbHideError();

    try {
      const payload = await postJson("/api/kdb/run", {
        query,
        json_result: kdbJson ? kdbJson.checked : true,
      });
      renderKdbResult(payload);
    } catch (err) {
      kdbResultMeta.textContent = "";
      kdbTableWrap.innerHTML = "";
      kdbRaw.classList.add("hidden");
      kdbShowError(err.message);
    } finally {
      kdbRun.disabled = false;
      kdbRun.textContent = "Run";
    }
  }

  function renderKdbSaved() {
    if (!kdbSavedList) return;
    if (!kdbSaved.length) {
      kdbSavedList.innerHTML = "";
      if (kdbSavedEmpty) {
        kdbSavedEmpty.textContent =
          "No saved queries yet — run one, name it, and hit Save.";
        kdbSavedEmpty.classList.remove("hidden");
      }
      return;
    }
    if (kdbSavedEmpty) kdbSavedEmpty.classList.add("hidden");

    kdbSavedList.innerHTML = kdbSaved
      .map((item) => {
        const preview = String(item.body || "")
          .replace(/\s+/g, " ")
          .slice(0, 90);
        return `<li class="kdb-saved-item">
          <button type="button" class="kdb-saved-load" data-kdb-load="${item.id}" title="Load ${escapeHtml(item.name)}">
            <span class="kdb-saved-name">${escapeHtml(item.name)}</span>
            <span class="kdb-saved-preview">${escapeHtml(preview)}</span>
          </button>
          <button type="button" class="kdb-saved-delete" data-kdb-delete="${item.id}" title="Delete" aria-label="Delete ${escapeHtml(item.name)}">×</button>
        </li>`;
      })
      .join("");
  }

  async function loadKdbSaved() {
    if (!kdbSavedList) return;
    try {
      const res = await fetch("/api/kdb/queries");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.detail || res.statusText || "Could not load saved queries"
        );
      }
      kdbSaved = Array.isArray(data.queries) ? data.queries : [];
      renderKdbSaved();
    } catch (err) {
      kdbSavedList.innerHTML = "";
      if (kdbSavedEmpty) {
        kdbSavedEmpty.textContent = err.message;
        kdbSavedEmpty.classList.remove("hidden");
      }
    }
  }

  async function loadKdbInfo() {
    if (!kdbTarget) return;
    try {
      const res = await fetch("/api/kdb/info");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || res.statusText || "Endpoint unavailable");
      }
      kdbTarget.textContent = data.configured
        ? data.target
        : `${data.target} · not configured`;
      kdbTarget.classList.toggle("kdb-target-warn", !data.configured);
      kdbTarget.title = data.configured
        ? `Configured in config/kdb.yaml · timeout ${data.timeout_seconds}s`
        : "Edit config/kdb.yaml or set KDB_HOST/KDB_PORT.";
    } catch (err) {
      kdbTarget.textContent = "endpoint unavailable";
      kdbTarget.classList.add("kdb-target-warn");
      kdbTarget.title = err.message;
    }
  }

  async function saveKdbQuery() {
    if (!kdbQuery || !kdbSaveName) return;
    const name = kdbSaveName.value.trim();
    const body = kdbQuery.value.trim();

    if (!name) {
      kdbFlash("Give the query a name first.", true);
      kdbSaveName.focus();
      return;
    }
    if (!body) {
      kdbFlash("There is no query to save.", true);
      kdbQuery.focus();
      return;
    }

    if (kdbSaveBtn) kdbSaveBtn.disabled = true;
    try {
      const res = await fetch("/api/kdb/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || res.statusText || "Could not save query");
      }
      kdbSaveName.value = "";
      kdbFlash(`Saved “${data.name}”.`);
      await loadKdbSaved();
    } catch (err) {
      kdbFlash(err.message, true);
    } finally {
      if (kdbSaveBtn) kdbSaveBtn.disabled = false;
    }
  }

  kdbRun?.addEventListener("click", runKdbQuery);
  kdbSaveBtn?.addEventListener("click", saveKdbQuery);

  kdbQuery?.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runKdbQuery();
    }
  });

  document.querySelectorAll(".kdb-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (!kdbQuery) return;
      kdbQuery.value = chip.dataset.query || "";
      kdbQuery.focus();
    });
  });

  kdbSavedList?.addEventListener("click", async (e) => {
    const loadBtn = e.target.closest("[data-kdb-load]");
    if (loadBtn) {
      const item = kdbSaved.find((q) => q.id === Number(loadBtn.dataset.kdbLoad));
      if (item && kdbQuery) {
        kdbQuery.value = item.body;
        kdbQuery.focus();
      }
      return;
    }

    const deleteBtn = e.target.closest("[data-kdb-delete]");
    if (!deleteBtn) return;

    const id = Number(deleteBtn.dataset.kdbDelete);
    const item = kdbSaved.find((q) => q.id === id);
    if (!window.confirm(`Delete saved query “${item ? item.name : ""}”?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/kdb/queries/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || res.statusText || "Delete failed");
      }
      await loadKdbSaved();
    } catch (err) {
      kdbFlash(err.message, true);
    }
  });

  // Sustain TPS form
  document.getElementById("form-sustain")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    clearError(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      const tps = parseFloat(form.tps.value);
      const minutes = parseFloat(form.minutes.value);
      const data = await postJson("/api/sustain", { tps, minutes });

      const card = document.getElementById("result-sustain");
      document.getElementById("result-sustain-value").textContent =
        formatNumber(data.transactions, 0) + " transactions";
      document.getElementById("info-sustain-formula").textContent = data.formula;
      document.getElementById("info-sustain-explanation").textContent = data.explanation;
      card.classList.remove("hidden");
    } catch (err) {
      showError(form, err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Duration form
  document.getElementById("form-duration")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    clearError(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      const transactions = parseFloat(form.transactions.value);
      const tps = parseFloat(form.tps.value);
      const data = await postJson("/api/duration", { transactions, tps });

      const card = document.getElementById("result-duration");
      document.getElementById("result-duration-value").textContent =
        formatNumber(data.seconds, 2) + " sec (" + formatNumber(data.minutes, 2) + " min)";
      document.getElementById("info-duration-formula").textContent = data.formula;
      document.getElementById("info-duration-explanation").textContent = data.explanation;
      card.classList.remove("hidden");
    } catch (err) {
      showError(form, err.message);
    } finally {
      btn.disabled = false;
    }
  });
})();
