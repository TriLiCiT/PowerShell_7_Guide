function loadSavedIds() {
  try {
    const raw = localStorage.getItem('ps71_saved');
    const parsed = JSON.parse(raw || '[]');
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

const state = {
  q: '',
  type: 'ALL',
  verb: 'ALL',
  module: 'ALL',
  onlySaved: false,
  selectedId: null,
  saved: loadSavedIds(),
  filtersPopulated: false,
  allFilteredRows: [],
  visibleLimit: 150,
  builder: {
    flags: new Set(),
    pipe: ''
  }
};

const els = {
  searchBox: document.getElementById('searchBox'),
  typeChips: document.getElementById('typeChips'),
  quickVerbChips: document.getElementById('quickVerbChips'),
  verbSelect: document.getElementById('verbSelect'),
  moduleSelect: document.getElementById('moduleSelect'),
  moduleBanner: document.getElementById('moduleBanner'),
  resultsBody: document.getElementById('resultsBody'),
  loadMoreWrap: document.getElementById('loadMoreWrap'),
  loadMoreBtn: document.getElementById('loadMoreBtn'),
  detailDrawer: document.getElementById('detailDrawer'),
  randomCmdBtn: document.getElementById('randomCmdBtn'),
  favFilterBtn: document.getElementById('favFilterBtn'),
  favCount: document.getElementById('favCount'),
  resetBtn: document.getElementById('resetBtn'),
  countTotal: document.getElementById('countTotal'),
  countCmdlets: document.getElementById('countCmdlets'),
  countFunctions: document.getElementById('countFunctions'),
  countAliases: document.getElementById('countAliases'),
  toast: document.getElementById('toast')
};

function notify(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.classList.add('visible');
  setTimeout(() => els.toast.classList.remove('visible'), 1800);
}

function persistSaved() {
  try {
    localStorage.setItem('ps71_saved', JSON.stringify([...state.saved]));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  if (els.favCount) els.favCount.textContent = state.saved.size;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function populateSelect(selectEl, values, defaultLabel) {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.innerHTML =
    `<option value="ALL">${defaultLabel}</option>` +
    values.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
  if (values.includes(current)) selectEl.value = current;
}

function renderQuickVerbs(topVerbs) {
  if (!els.quickVerbChips) return;
  els.quickVerbChips.innerHTML = topVerbs
    .map(
      (v) => `
      <button type="button" class="chip ${state.verb === v.name ? 'active' : ''}" data-quick-verb="${escapeHtml(v.name)}">
        ${escapeHtml(v.name)} (${v.count})
      </button>
    `
    )
    .join('');
}

function syncQuickVerbHighlight() {
  els.quickVerbChips?.querySelectorAll('[data-quick-verb]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.quickVerb === state.verb);
  });
}

async function fetchCommands() {
  try {
    const params = new URLSearchParams({
      q: state.q,
      type: state.type,
      verb: state.verb,
      module: state.module
    });

    const res = await fetch(`/api/commands?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (!state.filtersPopulated && data.filters) {
      populateSelect(els.verbSelect, data.filters.verbs || [], 'All Verbs');
      populateSelect(els.moduleSelect, data.filters.modules || [], 'All Modules');
      renderQuickVerbs(data.filters.topVerbs || []);
      state.filtersPopulated = true;
    }

    if (els.moduleBanner) {
      if (data.moduleInfo && state.module !== 'ALL') {
        els.moduleBanner.innerHTML = `<strong>Module Focus (${escapeHtml(state.module)}):</strong> ${escapeHtml(data.moduleInfo)}`;
        els.moduleBanner.classList.remove('hidden');
      } else {
        els.moduleBanner.classList.add('hidden');
      }
    }

    let rows = data.results || [];
    if (state.onlySaved) {
      rows = rows.filter((r) => state.saved.has(r.id));
    }

    state.allFilteredRows = rows;
    state.visibleLimit = 150;

    if (els.countTotal) els.countTotal.textContent = rows.length.toLocaleString();
    if (els.countCmdlets) {
      els.countCmdlets.textContent = rows.filter((r) => r.commandType === 'Cmdlet').length.toLocaleString();
    }
    if (els.countFunctions) {
      els.countFunctions.textContent = rows.filter((r) => r.commandType === 'Function').length.toLocaleString();
    }
    if (els.countAliases) {
      els.countAliases.textContent = rows.filter((r) => r.commandType === 'Alias').length.toLocaleString();
    }

    renderRows();
  } catch (err) {
    console.error('Failed to fetch commands:', err);
    if (els.resultsBody) {
      els.resultsBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem;color:#f87171;">Could not load commands from server.</td></tr>`;
    }
  }
}

function renderRows() {
  if (!els.resultsBody) return;
  const rows = state.allFilteredRows.slice(0, state.visibleLimit);

  if (!rows.length) {
    els.resultsBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem;color:#8fa1bf;">No matching commands.</td></tr>`;
    els.loadMoreWrap?.classList.add('hidden');
    return;
  }

  els.resultsBody.innerHTML = rows
    .map((cmd) => {
      const isSaved = state.saved.has(cmd.id);
      const isSelected = state.selectedId === cmd.id;
      const summary = cmd.explanation?.plainEnglish || '';
      return `
        <tr class="${isSelected ? 'selected' : ''}" data-id="${escapeHtml(cmd.id)}" data-name="${escapeHtml(cmd.name)}">
          <td>
            <button type="button" class="star-btn ${isSaved ? 'saved' : ''}" data-star="${escapeHtml(cmd.id)}" title="Save command">
              ${isSaved ? '★' : '☆'}
            </button>
          </td>
          <td>
            <span class="cmd-text">${escapeHtml(cmd.name)}</span>
            <span class="cmd-sub">${escapeHtml(summary)}</span>
          </td>
          <td><span class="tag">${escapeHtml(cmd.commandType)}</span></td>
          <td>${escapeHtml(cmd.moduleName)}</td>
          <td><code>${escapeHtml(cmd.version)}</code></td>
        </tr>
      `;
    })
    .join('');

  if (els.loadMoreWrap && els.loadMoreBtn) {
    const remaining = state.allFilteredRows.length - rows.length;
    if (remaining > 0) {
      els.loadMoreBtn.textContent = `Load More (${remaining.toLocaleString()} remaining)`;
      els.loadMoreWrap.classList.remove('hidden');
    } else {
      els.loadMoreWrap.classList.add('hidden');
    }
  }
}

function buildSnippet(cmdName) {
  const flags = [...state.builder.flags].join(' ');
  const base = flags ? `${cmdName} ${flags}` : cmdName;
  return state.builder.pipe ? `${base} ${state.builder.pipe}` : base;
}

function getRiskClass(risk = '') {
  if (risk.includes('Safe')) return 'risk-safe';
  if (risk.includes('Destructive') || risk.includes('Disruptive')) return 'risk-danger';
  return 'risk-warn';
}

async function inspectCommand(name, id) {
  state.selectedId = id;
  state.builder.flags.clear();
  state.builder.pipe = '';

  document.querySelectorAll('#resultsBody tr').forEach((tr) => {
    const match = tr.dataset.id === id;
    tr.classList.toggle('selected', match);
    if (match) tr.scrollIntoView({ block: 'nearest' });
  });

  const res = await fetch(`/api/commands/${encodeURIComponent(name)}`);
  if (!res.ok || !els.detailDrawer) return;
  const info = await res.json();
  const cmd = info.command;
  const exp = cmd.explanation || {};

  const availableFlags = ['-Verbose', '-ErrorAction Stop'];
  if (exp.supportsShouldProcess) {
    availableFlags.unshift('-WhatIf', '-Confirm');
  }

  const pipeOptions = [
    { label: 'None', value: '' },
    { label: 'Format-Table', value: '| Format-Table -AutoSize' },
    { label: 'Select *', value: '| Select-Object *' },
    { label: 'GridView', value: '| Out-GridView' },
    { label: 'Export CSV', value: `| Export-Csv ".\\${cmd.name}.csv" -NoTypeInformation` }
  ];

  els.detailDrawer.classList.remove('empty');
  els.detailDrawer.innerHTML = `
    <div class="drawer-header">
      <div>
        <h2>${escapeHtml(cmd.name)}</h2>
        <span class="risk-badge ${getRiskClass(exp.risk)}">${escapeHtml(exp.risk || 'Standard')}</span>
      </div>
      <button type="button" class="btn btn-ghost" id="filterModuleBtn" title="Filter table to this module">Filter Module</button>
    </div>

    <div class="explain-card">
      <p>${escapeHtml(exp.plainEnglish || '')}</p>
      <p><strong>Module Role:</strong> ${escapeHtml(exp.moduleSummary || '')}</p>
    </div>

    <div class="anatomy-grid">
      <div class="anatomy-box">
        <span>Verb (${escapeHtml(exp.category || 'Action')})</span>
        <strong>${escapeHtml(cmd.verb)}</strong>
      </div>
      <div class="anatomy-box">
        <span>Target Noun</span>
        <strong>${escapeHtml(cmd.noun)}</strong>
      </div>
      <div class="anatomy-box">
        <span>Command Type</span>
        <strong>${escapeHtml(cmd.commandType)}</strong>
      </div>
      <div class="anatomy-box">
        <span>Module / Version</span>
        <strong>${escapeHtml(cmd.version)}</strong>
      </div>
    </div>

    <span class="section-title">Interactive Pipeline &amp; Safety Builder</span>
    <div class="builder-pills" id="flagPills">
      ${availableFlags
        .map((flag) => `<button type="button" class="toggle-pill" data-flag="${escapeHtml(flag)}">${escapeHtml(flag)}</button>`)
        .join('')}
    </div>
    <div class="builder-pills" id="pipePills">
      ${pipeOptions
        .map(
          (p, i) =>
            `<button type="button" class="toggle-pill ${i === 0 ? 'active' : ''}" data-pipe="${escapeHtml(p.value)}">${escapeHtml(p.label)}</button>`
        )
        .join('')}
    </div>

    <div class="code-box" id="snippetBox">${escapeHtml(cmd.name)}</div>
    <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
      <button type="button" class="btn btn-primary" id="copyBuiltBtn">Copy Command</button>
      <button type="button" class="btn btn-ghost" id="copyHelpBtn">Copy Get-Help -Full</button>
      <button type="button" class="btn btn-ghost" id="copyExamplesBtn">Copy -Examples</button>
    </div>

    ${
      info.relatedByNoun?.length
        ? `
      <span class="section-title">Other Actions on "${escapeHtml(cmd.noun)}"</span>
      <div class="related-list">
        ${info.relatedByNoun
          .map(
            (rel) =>
              `<span class="related-pill" data-jump="${escapeHtml(rel.name)}" data-jump-id="${escapeHtml(rel.id)}">${escapeHtml(rel.name)}</span>`
          )
          .join('')}
      </div>
    `
        : ''
    }

    <span class="section-title">More from ${escapeHtml(cmd.moduleName)}</span>
    <div class="related-list">
      ${info.relatedInModule
        .map(
          (rel) =>
            `<span class="related-pill" data-jump="${escapeHtml(rel.name)}" data-jump-id="${escapeHtml(rel.id)}">${escapeHtml(rel.name)}</span>`
        )
        .join('')}
    </div>
  `;

  const snippetBox = document.getElementById('snippetBox');

  document.getElementById('flagPills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-flag]');
    if (!pill) return;
    const flag = pill.dataset.flag;
    if (state.builder.flags.has(flag)) {
      state.builder.flags.delete(flag);
      pill.classList.remove('active');
    } else {
      state.builder.flags.add(flag);
      pill.classList.add('active');
    }
    if (snippetBox) snippetBox.textContent = buildSnippet(cmd.name);
  });

  document.getElementById('pipePills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-pipe]');
    if (!pill) return;
    document.querySelectorAll('#pipePills .toggle-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    state.builder.pipe = pill.dataset.pipe;
    if (snippetBox) snippetBox.textContent = buildSnippet(cmd.name);
  });

  document.getElementById('copyBuiltBtn')?.addEventListener('click', () => {
    const text = buildSnippet(cmd.name);
    navigator.clipboard.writeText(text);
    notify(`Copied: ${text}`);
  });

  document.getElementById('copyHelpBtn')?.addEventListener('click', () => {
    const snippet = `Get-Help ${cmd.name} -Full`;
    navigator.clipboard.writeText(snippet);
    notify(`Copied: ${snippet}`);
  });

  document.getElementById('copyExamplesBtn')?.addEventListener('click', () => {
    const snippet = `Get-Help ${cmd.name} -Examples`;
    navigator.clipboard.writeText(snippet);
    notify(`Copied: ${snippet}`);
  });

  document.getElementById('filterModuleBtn')?.addEventListener('click', () => {
    state.module = cmd.moduleName;
    if (els.moduleSelect) els.moduleSelect.value = cmd.moduleName;
    fetchCommands();
  });

  els.detailDrawer.querySelectorAll('.related-pill').forEach((pill) => {
    pill.addEventListener('click', () => inspectCommand(pill.dataset.jump, pill.dataset.jumpId));
  });
}

// Event bindings
els.searchBox?.addEventListener('input', (e) => {
  state.q = e.target.value;
  fetchCommands();
});

els.typeChips?.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  els.typeChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  state.type = chip.dataset.type;
  fetchCommands();
});

els.quickVerbChips?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-quick-verb]');
  if (!chip) return;
  const chosen = chip.dataset.quickVerb;
  state.verb = state.verb === chosen ? 'ALL' : chosen;
  if (els.verbSelect) els.verbSelect.value = state.verb;
  syncQuickVerbHighlight();
  fetchCommands();
});

els.verbSelect?.addEventListener('change', (e) => {
  state.verb = e.target.value;
  syncQuickVerbHighlight();
  fetchCommands();
});

els.moduleSelect?.addEventListener('change', (e) => {
  state.module = e.target.value;
  fetchCommands();
});

els.loadMoreBtn?.addEventListener('click', () => {
  state.visibleLimit += 200;
  renderRows();
});

els.randomCmdBtn?.addEventListener('click', () => {
  if (!state.allFilteredRows.length) return;
  const pick = state.allFilteredRows[Math.floor(Math.random() * state.allFilteredRows.length)];
  inspectCommand(pick.name, pick.id);
});

els.resultsBody?.addEventListener('click', (e) => {
  const starBtn = e.target.closest('.star-btn');
  if (starBtn) {
    e.stopPropagation();
    const id = starBtn.dataset.star;
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    persistSaved();
    renderRows();
    return;
  }

  const tr = e.target.closest('tr[data-name]');
  if (tr) {
    inspectCommand(tr.dataset.name, tr.dataset.id);
  }
});

els.favFilterBtn?.addEventListener('click', () => {
  state.onlySaved = !state.onlySaved;
  els.favFilterBtn.classList.toggle('active', state.onlySaved);
  fetchCommands();
});

els.resetBtn?.addEventListener('click', () => {
  state.q = '';
  state.type = 'ALL';
  state.verb = 'ALL';
  state.module = 'ALL';
  state.onlySaved = false;
  if (els.searchBox) els.searchBox.value = '';
  if (els.verbSelect) els.verbSelect.value = 'ALL';
  if (els.moduleSelect) els.moduleSelect.value = 'ALL';
  els.favFilterBtn?.classList.remove('active');
  els.typeChips?.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.type === 'ALL'));
  syncQuickVerbHighlight();
  fetchCommands();
});

// Keyboard shortcuts: '/' focuses search, ArrowUp/ArrowDown steps through visible commands
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== els.searchBox) {
    e.preventDefault();
    els.searchBox?.focus();
    return;
  }

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const visible = state.allFilteredRows.slice(0, state.visibleLimit);
    if (!visible.length) return;
    const idx = visible.findIndex((r) => r.id === state.selectedId);
    const nextIdx =
      e.key === 'ArrowDown'
        ? Math.min(visible.length - 1, idx + 1)
        : Math.max(0, idx <= 0 ? 0 : idx - 1);
    const next = visible[nextIdx];
    if (next && next.id !== state.selectedId) {
      e.preventDefault();
      inspectCommand(next.name, next.id);
    }
  }
});

persistSaved();
fetchCommands();