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
  activeTab: 'overview',
  currentDetail: null,
  saved: loadSavedIds(),
  filtersPopulated: false,
  allFilteredRows: [],
  visibleLimit: 150,
  builder: {
    customArgs: '',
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
  const parts = [cmdName];
  if (state.builder.customArgs.trim()) {
    parts.push(state.builder.customArgs.trim());
  }
  if (state.builder.flags.size) {
    parts.push([...state.builder.flags].join(' '));
  }
  if (state.builder.pipe) {
    parts.push(state.builder.pipe);
  }
  return parts.join(' ');
}

function getRiskClass(risk = '') {
  if (risk.includes('Safe')) return 'risk-safe';
  if (risk.includes('Destructive') || risk.includes('Disruptive')) return 'risk-danger';
  return 'risk-warn';
}

function renderDrawer() {
  if (!els.detailDrawer || !state.currentDetail) return;
  const info = state.currentDetail;
  const cmd = info.command;
  const exp = cmd.explanation || {};
  const isSaved = state.saved.has(cmd.id);

  const availableFlags = ['-Verbose', '-ErrorAction Stop'];
  if (exp.supportsShouldProcess) {
    availableFlags.unshift('-WhatIf', '-Confirm');
  }

  const pipeOptions = [
    { label: 'None', value: '' },
    { label: 'Format-Table', value: '| Format-Table -AutoSize' },
    { label: 'Where-Object', value: '| Where-Object { $_ }' },
    { label: 'Select *', value: '| Select-Object *' },
    { label: 'GridView', value: '| Out-GridView' },
    { label: 'Export CSV', value: `| Export-Csv ".\\${cmd.name}.csv" -NoTypeInformation` }
  ];

  let tabBodyHtml = '';

  if (state.activeTab === 'overview') {
    tabBodyHtml = `
      <div class="explain-card">
        <p><strong>What it does:</strong> ${escapeHtml(exp.plainEnglish || '')}</p>
        <p><strong>Pipeline behavior:</strong> ${escapeHtml(exp.pipelineRole || '')}</p>
        <p><strong>Module (${escapeHtml(cmd.moduleName)}):</strong> ${escapeHtml(exp.moduleSummary || '')}</p>
        <p><strong>Privileges:</strong> ${escapeHtml(exp.elevationNote || '')}</p>
      </div>

      <div class="anatomy-grid">
        <div class="anatomy-box">
          <span>Verb (${escapeHtml(exp.category || 'Action')})</span>
          <strong>${escapeHtml(cmd.verb)}</strong>
        </div>
        <div class="anatomy-box">
          <span>Noun (${escapeHtml(exp.humanNoun || cmd.noun)})</span>
          <strong>${escapeHtml(cmd.noun)}</strong>
        </div>
        <div class="anatomy-box">
          <span>Command Type</span>
          <strong>${escapeHtml(cmd.commandType)}</strong>
        </div>
        <div class="anatomy-box">
          <span>Version</span>
          <strong>${escapeHtml(cmd.version)}</strong>
        </div>
      </div>

      <span class="section-title">Entries in PowerShell 7.1 Dataset (${info.variants.length})</span>
      <div class="variant-list">
        ${info.variants
          .map(
            (v) => `
          <div class="variant-item">
            <div>
              <code>${escapeHtml(v.name)}</code> · <span>${escapeHtml(v.moduleName)}</span>
            </div>
            <span class="tag">v${escapeHtml(v.version)}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  } else if (state.activeTab === 'examples') {
    tabBodyHtml = `
      <span class="section-title">Interactive Command &amp; Pipeline Builder</span>
      <input
        type="text"
        id="customArgsInput"
        class="custom-arg-input"
        value="${escapeHtml(state.builder.customArgs)}"
        placeholder="Optional arguments, e.g. -Name *Net* or -Path C:\\Temp"
      />

      <div class="builder-pills" id="flagPills">
        ${availableFlags
          .map((flag) => {
            const active = state.builder.flags.has(flag) ? 'active' : '';
            return `<button type="button" class="toggle-pill ${active}" data-flag="${escapeHtml(flag)}">${escapeHtml(flag)}</button>`;
          })
          .join('')}
      </div>

      <div class="builder-pills" id="pipePills">
        ${pipeOptions
          .map((p) => {
            const active = state.builder.pipe === p.value ? 'active' : '';
            return `<button type="button" class="toggle-pill ${active}" data-pipe="${escapeHtml(p.value)}">${escapeHtml(p.label)}</button>`;
          })
          .join('')}
      </div>

      <div class="code-box" id="snippetBox">${escapeHtml(buildSnippet(cmd.name))}</div>
      <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.8rem;">
        <button type="button" class="btn btn-primary btn-sm" id="copyBuiltBtn">Copy Built Command</button>
        <button type="button" class="btn btn-ghost btn-sm" id="copyHelpBtn">Get-Help -Full</button>
        <button type="button" class="btn btn-ghost btn-sm" id="copyExamplesBtn">Get-Help -Examples</button>
      </div>

      <span class="section-title">Practical Usage Patterns</span>
      ${(exp.examples || [])
        .map(
          (ex, idx) => `
        <div class="example-card">
          <div class="example-top">
            <span>${escapeHtml(ex.title)}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-copy-ex="${idx}">Copy</button>
          </div>
          <code>${escapeHtml(ex.code)}</code>
        </div>
      `
        )
        .join('')}
    `;
  } else {
    tabBodyHtml = `
      ${
        info.relatedByNoun?.length
          ? `
        <span class="section-title">Other Commands with Noun "${escapeHtml(cmd.noun)}"</span>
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

      ${
        info.relatedSameVerbInModule?.length
          ? `
        <span class="section-title">Same Verb (${escapeHtml(cmd.verb)}) in ${escapeHtml(cmd.moduleName)}</span>
        <div class="related-list">
          ${info.relatedSameVerbInModule
            .map(
              (rel) =>
                `<span class="related-pill" data-jump="${escapeHtml(rel.name)}" data-jump-id="${escapeHtml(rel.id)}">${escapeHtml(rel.name)}</span>`
            )
            .join('')}
        </div>
      `
          : ''
      }

      <span class="section-title">More Commands in ${escapeHtml(cmd.moduleName)}</span>
      <div class="related-list">
        ${info.relatedInModule
          .map(
            (rel) =>
              `<span class="related-pill" data-jump="${escapeHtml(rel.name)}" data-jump-id="${escapeHtml(rel.id)}">${escapeHtml(rel.name)}</span>`
          )
          .join('')}
      </div>
    `;
  }

  els.detailDrawer.classList.remove('empty');
  els.detailDrawer.innerHTML = `
    <div class="drawer-header">
      <div>
        <h2>${escapeHtml(cmd.name)}</h2>
        <div class="badge-row">
          <span class="risk-badge ${getRiskClass(exp.risk)}">${escapeHtml(exp.risk || 'Standard')}</span>
          ${exp.likelyNeedsAdmin ? '<span class="admin-badge">Admin Recommended</span>' : ''}
        </div>
      </div>
      <div style="display:flex;gap:0.35rem;">
        <button type="button" class="btn btn-ghost btn-sm" id="drawerStarBtn">${isSaved ? '★ Saved' : '☆ Save'}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="filterModuleBtn" title="Filter table to this module">Module</button>
      </div>
    </div>

    <div class="tabs" id="inspectorTabs">
      <button type="button" class="tab-btn ${state.activeTab === 'overview' ? 'active' : ''}" data-tab="overview">Overview</button>
      <button type="button" class="tab-btn ${state.activeTab === 'examples' ? 'active' : ''}" data-tab="examples">Examples &amp; Builder</button>
      <button type="button" class="tab-btn ${state.activeTab === 'related' ? 'active' : ''}" data-tab="related">Related</button>
    </div>

    ${tabBodyHtml}
  `;

  document.getElementById('inspectorTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    state.activeTab = btn.dataset.tab;
    renderDrawer();
  });

  document.getElementById('drawerStarBtn')?.addEventListener('click', () => {
    if (state.saved.has(cmd.id)) state.saved.delete(cmd.id);
    else state.saved.add(cmd.id);
    persistSaved();
    renderRows();
    renderDrawer();
  });

  document.getElementById('filterModuleBtn')?.addEventListener('click', () => {
    state.module = cmd.moduleName;
    if (els.moduleSelect) els.moduleSelect.value = cmd.moduleName;
    fetchCommands();
  });

  const snippetBox = document.getElementById('snippetBox');
  document.getElementById('customArgsInput')?.addEventListener('input', (e) => {
    state.builder.customArgs = e.target.value;
    if (snippetBox) snippetBox.textContent = buildSnippet(cmd.name);
  });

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

  els.detailDrawer.querySelectorAll('[data-copy-ex]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.copyEx);
      const ex = exp.examples?.[idx];
      if (!ex) return;
      navigator.clipboard.writeText(ex.code);
      notify(`Copied example: ${ex.code}`);
    });
  });

  els.detailDrawer.querySelectorAll('.related-pill').forEach((pill) => {
    pill.addEventListener('click', () => inspectCommand(pill.dataset.jump, pill.dataset.jumpId));
  });
}

async function inspectCommand(name, id) {
  state.selectedId = id;
  state.builder.flags.clear();
  state.builder.pipe = '';
  state.builder.customArgs = '';

  document.querySelectorAll('#resultsBody tr').forEach((tr) => {
    const match = tr.dataset.id === id;
    tr.classList.toggle('selected', match);
    if (match) tr.scrollIntoView({ block: 'nearest' });
  });

  const res = await fetch(`/api/commands/${encodeURIComponent(name)}`);
  if (!res.ok || !els.detailDrawer) return;
  state.currentDetail = await res.json();
  renderDrawer();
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