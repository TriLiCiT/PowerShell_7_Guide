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
  filtersPopulated: false
};

const els = {
  searchBox: document.getElementById('searchBox'),
  typeChips: document.getElementById('typeChips'),
  verbSelect: document.getElementById('verbSelect'),
  moduleSelect: document.getElementById('moduleSelect'),
  resultsBody: document.getElementById('resultsBody'),
  detailDrawer: document.getElementById('detailDrawer'),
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
  if (els.favCount) {
    els.favCount.textContent = state.saved.size;
  }
}

function populateSelect(selectEl, values, defaultLabel) {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.innerHTML =
    `<option value="ALL">${defaultLabel}</option>` +
    values.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
  if (values.includes(current)) {
    selectEl.value = current;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
      state.filtersPopulated = true;
    }

    let rows = data.results || [];
    if (state.onlySaved) {
      rows = rows.filter((r) => state.saved.has(r.id));
    }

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

    renderRows(rows.slice(0, 400));
  } catch (err) {
    console.error('Failed to fetch commands:', err);
    if (els.resultsBody) {
      els.resultsBody.innerHTML =
        `<tr><td colspan="5" style="text-align:center;padding:2rem;color:#f87171;">Could not load commands from server.</td></tr>`;
    }
  }
}

function renderRows(rows) {
  if (!els.resultsBody) return;

  if (!rows.length) {
    els.resultsBody.innerHTML =
      `<tr><td colspan="5" style="text-align:center;padding:2rem;color:#8fa1bf;">No matching commands.</td></tr>`;
    return;
  }

  els.resultsBody.innerHTML = rows
    .map((cmd) => {
      const isSaved = state.saved.has(cmd.id);
      const isSelected = state.selectedId === cmd.id;
      return `
        <tr class="${isSelected ? 'selected' : ''}" data-id="${escapeHtml(cmd.id)}" data-name="${escapeHtml(cmd.name)}">
          <td>
            <button type="button" class="star-btn ${isSaved ? 'saved' : ''}" data-star="${escapeHtml(cmd.id)}" title="Save command">
              ${isSaved ? '★' : '☆'}
            </button>
          </td>
          <td><span class="cmd-text">${escapeHtml(cmd.name)}</span></td>
          <td><span class="tag">${escapeHtml(cmd.commandType)}</span></td>
          <td>${escapeHtml(cmd.moduleName)}</td>
          <td><code>${escapeHtml(cmd.version)}</code></td>
        </tr>
      `;
    })
    .join('');
}

async function inspectCommand(name, id) {
  state.selectedId = id;
  document.querySelectorAll('#resultsBody tr').forEach((tr) => {
    tr.classList.toggle('selected', tr.dataset.id === id);
  });

  const res = await fetch(`/api/commands/${encodeURIComponent(name)}`);
  if (!res.ok || !els.detailDrawer) return;
  const info = await res.json();
  const cmd = info.command;

  els.detailDrawer.classList.remove('empty');
  els.detailDrawer.innerHTML = `
    <h2>${escapeHtml(cmd.name)}</h2>
    <ul class="meta-list">
      <li><strong>Type:</strong> ${escapeHtml(cmd.commandType)}</li>
      <li><strong>Verb / Noun:</strong> ${escapeHtml(cmd.verb)} / ${escapeHtml(cmd.noun)}</li>
      <li><strong>Module:</strong> ${escapeHtml(cmd.moduleName)}</li>
      <li><strong>Version:</strong> ${escapeHtml(cmd.version)}</li>
      <li><strong>Entries in list:</strong> ${info.variants.length}</li>
    </ul>

    <label style="font-size:0.8rem;color:#8fa1bf;">Quick Snippet</label>
    <div class="code-box" id="snippetBox">Get-Help ${escapeHtml(cmd.name)} -Full</div>
    <div style="display:flex;gap:0.5rem;margin-bottom:1rem;">
      <button type="button" class="btn btn-primary" id="copyCmdBtn">Copy Name</button>
      <button type="button" class="btn btn-ghost" id="copyHelpBtn">Copy Get-Help</button>
    </div>

    <div style="font-size:0.8rem;color:#8fa1bf;">More from <strong>${escapeHtml(cmd.moduleName)}</strong></div>
    <div class="related-list">
      ${info.relatedInModule
      .map(
        (rel) =>
          `<span class="related-pill" data-jump="${escapeHtml(rel.name)}" data-jump-id="${escapeHtml(rel.id)}">${escapeHtml(rel.name)}</span>`
      )
      .join('')}
    </div>
  `;

  document.getElementById('copyCmdBtn')?.addEventListener('click', () => {
    navigator.clipboard.writeText(cmd.name);
    notify(`Copied ${cmd.name}`);
  });

  document.getElementById('copyHelpBtn')?.addEventListener('click', () => {
    const snippet = `Get-Help ${cmd.name} -Full`;
    navigator.clipboard.writeText(snippet);
    notify('Copied Get-Help snippet');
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

els.verbSelect?.addEventListener('change', (e) => {
  state.verb = e.target.value;
  fetchCommands();
});

els.moduleSelect?.addEventListener('change', (e) => {
  state.module = e.target.value;
  fetchCommands();
});

els.resultsBody?.addEventListener('click', (e) => {
  const starBtn = e.target.closest('.star-btn');
  if (starBtn) {
    e.stopPropagation();
    const id = starBtn.dataset.star;
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    persistSaved();
    fetchCommands();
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
  fetchCommands();
});

persistSaved();
fetchCommands();