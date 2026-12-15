(function () {
  const LS_SETTINGS = 'qc_hub_settings_v1';
  const LS_LOCAL_DRAFTS = 'qc_hub_local_drafts_v1';
  const LS_LOCAL_HISTORY = 'qc_hub_local_history_v1';

  const TEMPLATE_ICONS = {
    rm_info: '⚠️',
    rm_form: '📋',
    fg_form: '📦',
    pfo: '💧',
    pco: '🔄',
    balance: '⚖️'
  };

  let settings = loadSettings();
  let cloudDrafts = loadJson(LS_LOCAL_DRAFTS, []);
  let cloudHistory = loadJson(LS_LOCAL_HISTORY, []);
  let driveRootUrl = '';
  let syncState = 'local'; // 'local' | 'connected' | 'error'

  let currentTemplate = null;
  let currentDraftId = null;
  let formData = {};
  let activeLotIndexForPaste = 0;
  let activePreviewTab = 'email'; // 'email' | 'whatsapp'
  let deferredInstallPrompt = null;

  /* ---------- Utility Helpers ---------- */
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // ignore storage quota errors
    }
  }

  function deepMerge(defaults, saved) {
    const out = JSON.parse(JSON.stringify(defaults));
    if (!saved || typeof saved !== 'object') return out;
    Object.keys(saved).forEach((k) => {
      if (saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k]) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
        out[k] = deepMerge(out[k], saved[k]);
      } else if (saved[k] !== undefined) {
        out[k] = saved[k];
      }
    });
    return out;
  }

  function loadSettings() {
    const saved = loadJson(LS_SETTINGS, null);
    const merged = deepMerge(window.QC_DEFAULT_SETTINGS, saved);
    if (!merged.deviceLabel) {
      const isMob = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      merged.deviceLabel = isMob ? 'Mobile' : 'Laptop';
    }
    return merged;
  }

  function persistSettings() {
    saveJson(LS_SETTINGS, settings);
  }

  function esc(str) {
    return window.QCEml.escHtml(str);
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(msg, type = 'info') {
    const wrap = document.getElementById('toastWrap');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function showProgress(percent, label, detail) {
    const modal = document.getElementById('progressModal');
    modal.classList.remove('hidden');
    const pct = Math.max(0, Math.min(100, Math.round(percent || 0)));
    document.getElementById('progressPercent').textContent = `${pct}%`;
    document.getElementById('progressFill').style.width = `${pct}%`;
    if (label != null) document.getElementById('progressLabel').textContent = label;
    if (detail != null) document.getElementById('progressDetail').textContent = detail;
  }

  function hideProgress() {
    document.getElementById('progressModal').classList.add('hidden');
  }

  function getTemplateMeta(id) {
    return window.QC_TEMPLATES.find((t) => t.id === id) || window.QC_TEMPLATES[0];
  }

  function totalPhotoCount() {
    if (!formData || !Array.isArray(formData.lots)) return 0;
    return formData.lots.reduce((sum, l) => sum + ((l.photos || []).length), 0);
  }

  function createEmptyFormData(templateId) {
    const woP = settings.prefixes.wo || 'PRD26-0';
    const regP = settings.prefixes.reg || 'REG118';
    const bagW = Number(settings.defaults.bagWeight) || 25;
    const loc = settings.defaults.location || '5 PIONEER';

    if (templateId === 'pfo') {
      return {
        records: ['', ''],
        bodyIntro: 'Please find Enclosed Flush Out Record for {RECORDS}.',
        remarks: (settings.remarks.pfo && settings.remarks.pfo[0]) || 'Others, keep in 5 Pioneer (Reserved for Micro Test).',
        attachments: [],
        toOverride: '',
        ccOverride: ''
      };
    }
    if (templateId === 'pco') {
      return {
        records: ['', ''],
        bodyIntro: 'Please find attached changeover record for {RECORDS}.',
        remarks: (settings.remarks.pco && settings.remarks.pco[0]) || 'Others, keep in 5 Pioneer (Reserved for Next flush out).',
        attachments: [],
        toOverride: '',
        ccOverride: ''
      };
    }
    if (templateId === 'balance') {
      return {
        workOrder: woP,
        product: '',
        bodyIntro: 'Please find the attached production balance record for Work Order {WO} {PRODUCT}.',
        remarks: (settings.remarks.balance && settings.remarks.balance[0]) || 'Keep in 5 Pioneer.',
        attachments: [],
        toOverride: '',
        ccOverride: ''
      };
    }
    if (templateId === 'rm_form') {
      return {
        workOrder: woP,
        regBatch: '',
        product: '',
        bodyIntro: 'Please find Enclosed Rejected Raw material record for W/O: {WO}.',
        remarks: (settings.remarks.rm_form && settings.remarks.rm_form[0]) || 'Unfit, sell to third party.',
        attachments: [],
        toOverride: '',
        ccOverride: ''
      };
    }
    if (templateId === 'fg_form') {
      return {
        workOrder: woP,
        regBatch: '',
        product: '',
        bodyIntro: 'Please find Enclosed Rejected Finished Product record for W/O: {WO}.',
        remarks: (settings.remarks.fg_form && settings.remarks.fg_form[0]) || 'Unfit, Sell to third party.',
        attachments: [],
        toOverride: '',
        ccOverride: ''
      };
    }
    // rm_info (default 2 lots ready to fill!)
    const nowHour = new Date().getHours();
    const defaultShift = (nowHour >= 7 && nowHour < 19) ? 'DAY SHIFT' : 'NIGHT SHIFT';
    return {
      shift: defaultShift,
      date: todayIso(),
      workOrder: woP,
      regBatch: regP ? (regP + '...') : '',
      product: '',
      lots: [
        { lotNo: '', rawMaterial: '', bags: '', bagWeight: bagW, photos: [] },
        { lotNo: '', rawMaterial: '', bags: '', bagWeight: bagW, photos: [] }
      ],
      timing: (settings.timings && settings.timings[0]) || 'ASAP',
      status: (settings.statuses && settings.statuses[0]) || 'UNFIT',
      location: loc,
      reason: '',
      waAction: (settings.waActions && settings.waActions[0]) || 'Unfit, to be disposed and email will be sent.',
      accountsClaim: {
        enabled: false,
        lotNo: '',
        bags: 1,
        note: 'damaged during handling by warehouse'
      },
      toOverride: '',
      ccOverride: ''
    };
  }

  /* ---------- Sync Status & Cloud Bootstrap ---------- */
  function updateSyncUI() {
    const pill = document.getElementById('syncStatusBtn');
    const txt = document.getElementById('syncStatusText');
    pill.classList.remove('connected', 'error');
    if (syncState === 'connected') {
      pill.classList.add('connected');
      txt.textContent = 'Drive Synced';
    } else if (syncState === 'error') {
      pill.classList.add('error');
      txt.textContent = 'Sync Error';
    } else {
      txt.textContent = settings.scriptUrl ? 'Connecting...' : 'Local Only';
    }
    document.getElementById('draftsBadge').textContent = String(cloudDrafts.length);
    document.getElementById('historyBadge').textContent = String(cloudHistory.length);
    renderHomeDraftsStrip();

    const rootBtn = document.getElementById('openDriveRootLink');
    if (driveRootUrl) {
      rootBtn.href = driveRootUrl;
      rootBtn.classList.remove('hidden');
    } else {
      rootBtn.classList.add('hidden');
    }
  }

  async function syncFromCloud(silent = false) {
    if (!settings.scriptUrl) {
      syncState = 'local';
      updateSyncUI();
      if (!silent) showToast('Add your Google Apps Script URL in Settings to enable Cloud Sync.', 'info');
      return;
    }
    try {
      if (!silent) showToast('Syncing with Google Drive...', 'info');
      const res = await window.QCSync.bootstrap(settings.scriptUrl);
      syncState = 'connected';
      driveRootUrl = res.folderUrl || '';

      if (res.settings && typeof res.settings === 'object') {
        // Keep local scriptUrl & deviceLabel, merge synced editable settings
        const localUrl = settings.scriptUrl;
        const localDev = settings.deviceLabel;
        settings = deepMerge(window.QC_DEFAULT_SETTINGS, res.settings);
        settings.scriptUrl = localUrl;
        settings.deviceLabel = localDev;
        persistSettings();
      }
      cloudDrafts = Array.isArray(res.drafts) ? res.drafts : [];
      cloudHistory = Array.isArray(res.history) ? res.history : [];
      saveJson(LS_LOCAL_DRAFTS, cloudDrafts);
      saveJson(LS_LOCAL_HISTORY, cloudHistory);
      updateSyncUI();
      renderTemplateCards();
      if (!silent) showToast(`Synced! ${cloudDrafts.length} draft(s), ${cloudHistory.length} history record(s).`, 'success');
    } catch (err) {
      syncState = 'error';
      updateSyncUI();
      if (!silent) showToast(err.message || 'Cloud sync failed.', 'error');
    }
  }

  /* ---------- Homepage Rendering ---------- */
  function renderTemplateCards() {
    const grid = document.getElementById('templateGrid');
    grid.innerHTML = window.QC_TEMPLATES.map((t) => {
      const rec = (settings.recipients && settings.recipients[t.id]) || { to: '', cc: '' };
      const toCount = rec.to ? rec.to.split(',').filter((x) => x.trim()).length : 0;
      const ccCount = rec.cc ? rec.cc.split(',').filter((x) => x.trim()).length : 0;
      return `
        <div class="template-card" style="--card-accent:${t.color};" data-open-tpl="${t.id}">
          <div class="card-top">
            <div class="card-icon">${TEMPLATE_ICONS[t.id] || '📧'}</div>
            <span class="card-badge">${esc(t.badge)}</span>
          </div>
          <h3>${esc(t.title)}</h3>
          <p>${esc(t.description)}</p>
          <div class="card-footer">
            <span>To: ${toCount} • CC: ${ccCount}</span>
            <span class="card-open-cta">Open →</span>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-open-tpl]').forEach((card) => {
      card.addEventListener('click', () => openTemplate(card.dataset.openTpl));
    });
  }

  function renderHomeDraftsStrip() {
    const strip = document.getElementById('homeDraftsStrip');
    const grid = document.getElementById('homeDraftsGrid');
    if (!cloudDrafts.length) {
      strip.classList.add('hidden');
      return;
    }
    strip.classList.remove('hidden');
    grid.innerHTML = cloudDrafts.slice(0, 4).map((d) => {
      const tpl = getTemplateMeta(d.template);
      return `
        <div class="draft-mini-card">
          <div class="draft-mini-meta">
            <div class="draft-mini-title">${esc(tpl.shortTitle)} — ${esc(d.workOrder || 'Untitled')}</div>
            <div class="draft-mini-sub">${esc(d.product || '')}${d.photoCount ? ` • 📷 ${d.photoCount} photo(s)` : ''} • ${esc(d.device || '')}</div>
          </div>
          <button class="btn btn-teal btn-sm" data-resume-draft="${esc(d.id)}">Continue</button>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-resume-draft]').forEach((btn) => {
      btn.addEventListener('click', () => loadDraftById(btn.dataset.resumeDraft));
    });
  }

  /* ---------- Workspace Navigation ---------- */
  function showHome() {
    currentTemplate = null;
    document.getElementById('homeView').classList.remove('hidden');
    document.getElementById('workspaceView').classList.add('hidden');
    renderHomeDraftsStrip();
  }

  function openTemplate(templateId, existingData = null, draftId = null) {
    currentTemplate = templateId;
    currentDraftId = draftId || null;
    formData = existingData ? JSON.parse(JSON.stringify(existingData)) : createEmptyFormData(templateId);
    activePreviewTab = 'email';

    const meta = getTemplateMeta(templateId);
    document.getElementById('wsTitle').textContent = meta.title;
    document.getElementById('wsBadge').textContent = meta.badge;
    document.getElementById('draftIndicator').textContent = currentDraftId ? `Loaded Draft (${currentDraftId})` : 'New draft';
    document.getElementById('autoArchiveCheck').checked = !!settings.autoArchiveOnEml;

    const isRmInfo = templateId === 'rm_info';
    document.getElementById('tabWaPreview').classList.toggle('hidden', !isRmInfo);
    document.getElementById('mobileWaTabBtn').classList.toggle('hidden', !isRmInfo);

    document.getElementById('homeView').classList.add('hidden');
    document.getElementById('workspaceView').classList.remove('hidden');

    switchMobileTab('form');
    switchPreviewTab('email');
    renderForm();
    updatePreview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function switchPreviewTab(tab) {
    activePreviewTab = tab;
    const isWa = tab === 'whatsapp' && currentTemplate === 'rm_info';
    document.getElementById('tabEmailPreview').classList.toggle('active', !isWa);
    document.getElementById('tabWaPreview').classList.toggle('active', isWa);
    document.getElementById('emailPreviewPane').classList.toggle('hidden', isWa);
    document.getElementById('waPreviewPane').classList.toggle('hidden', !isWa);
  }

  function switchMobileTab(mtab) {
    document.querySelectorAll('#mobileTabs .mobile-tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mtab === mtab);
    });
    const formPanel = document.getElementById('formPanel');
    const prevPanel = document.getElementById('previewPanel');
    if (mtab === 'form') {
      formPanel.classList.remove('mobile-hide');
      prevPanel.classList.add('mobile-hide');
    } else if (mtab === 'email') {
      formPanel.classList.add('mobile-hide');
      prevPanel.classList.remove('mobile-hide');
      switchPreviewTab('email');
    } else if (mtab === 'whatsapp') {
      formPanel.classList.add('mobile-hide');
      prevPanel.classList.remove('mobile-hide');
      switchPreviewTab('whatsapp');
    }
  }

  /* ---------- Form Rendering ---------- */
  function renderRecipientsOverrideHtml() {
    const rec = (settings.recipients && settings.recipients[currentTemplate]) || { to: '', cc: '' };
    const toVal = formData.toOverride || rec.to;
    const ccVal = formData.ccOverride || rec.cc;
    const toCnt = toVal ? toVal.split(',').filter((x) => x.trim()).length : 0;
    const ccCnt = ccVal ? ccVal.split(',').filter((x) => x.trim()).length : 0;

    return `
      <details class="rec-override">
        <summary>Recipients for this email (To: ${toCnt} • CC: ${ccCnt}) — tap to edit</summary>
        <div style="margin-top:10px;">
          <div class="field-group">
            <label class="field-label">To (comma separated)</label>
            <textarea id="inpToOverride" rows="2">${esc(toVal)}</textarea>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label">CC (comma separated)</label>
            <textarea id="inpCcOverride" rows="3">${esc(ccVal)}</textarea>
          </div>
        </div>
      </details>
    `;
  }

  function renderOptionalAttachmentHtml() {
    const atts = formData.attachments || [];
    const chips = atts.map((a, idx) => `
      <span class="att-chip">
        <span>📎 ${esc(a.name)} (${((a.size || 0) / 1024).toFixed(0)} KB)</span>
        <button type="button" data-del-att="${idx}" title="Remove">×</button>
      </span>
    `).join('');

    return `
      <div class="field-group">
        <label class="field-label">
          <span>Optional File Attachments (PDF / .msg / Excel)</span>
          <span class="field-hint">Optional — or drag directly in Outlook Classic</span>
        </label>
        <div class="photo-dropzone" id="attDropzone">
          <div class="photo-dropzone-text">📎 Click or drag &amp; drop files here (optional)</div>
          <div class="photo-dropzone-sub">Leave blank if you prefer dragging PDFs &amp; emails directly inside Outlook</div>
          <input type="file" id="attFileInput" multiple class="hidden">
        </div>
        ${chips ? `<div class="att-list">${chips}</div>` : ''}
      </div>
    `;
  }

  function renderForm() {
    const container = document.getElementById('formContainer');
    const tpl = currentTemplate;

    if (tpl === 'pfo' || tpl === 'pco') {
      const prefix = tpl === 'pfo' ? settings.prefixes.pfo : settings.prefixes.pco;
      const remarksPresets = (settings.remarks && settings.remarks[tpl]) || [];
      const records = formData.records && formData.records.length ? formData.records : [''];

      container.innerHTML = `
        <div class="field-group">
          <label class="field-label">
            <span>${tpl.toUpperCase()} Record Numbers</span>
            <span class="field-hint">Prefix "${esc(prefix)}" auto-applied</span>
          </label>
          <div id="recordsContainer">
            ${records.map((r, i) => `
              <div class="record-row">
                <input type="text" data-rec-idx="${i}" value="${esc(r)}" placeholder="e.g. ${tpl === 'pfo' ? '2836' : '1529'} (or ${esc(prefix)}${tpl === 'pfo' ? '2836' : '1529'})">
                ${records.length > 1 ? `<button type="button" class="btn btn-danger-outline btn-sm" data-del-rec="${i}">×</button>` : ''}
              </div>
            `).join('')}
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="addRecordBtn">+ Add Another ${tpl.toUpperCase()}</button>
        </div>

        <div class="field-group">
          <label class="field-label">Remarks <span class="field-hint">Tap a preset or edit</span></label>
          <input type="text" id="inpRemarks" value="${esc(formData.remarks || '')}">
          <div class="chip-list">
            ${remarksPresets.map((p) => `<button type="button" class="chip ${formData.remarks === p ? 'active' : ''}" data-set-remarks="${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">Email Body Sentence <span class="field-hint">Use {RECORDS} for auto numbers</span></label>
          <textarea id="inpBodyIntro" rows="2">${esc(formData.bodyIntro || '')}</textarea>
        </div>

        ${renderOptionalAttachmentHtml()}
        ${renderRecipientsOverrideHtml()}
      `;
      bindCommonFormEvents();
      bindRecordEvents();
      return;
    }

    if (tpl === 'balance') {
      const remarksPresets = (settings.remarks && settings.remarks.balance) || [];
      container.innerHTML = `
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">
              <span>Work Order</span>
              <button type="button" class="chip chip-prefix" id="fillWoPrefixBtn">${esc(settings.prefixes.wo)}</button>
            </label>
            <input type="text" id="inpWorkOrder" value="${esc(formData.workOrder || '')}" placeholder="e.g. PRD26-0590">
          </div>
          <div class="field-group">
            <label class="field-label">Finished Product</label>
            <input type="text" id="inpProduct" value="${esc(formData.product || '')}" placeholder="e.g. GOLDLEAF SMP - ZEN">
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">Remarks <span class="field-hint">Tap a preset or edit</span></label>
          <input type="text" id="inpRemarks" value="${esc(formData.remarks || '')}">
          <div class="chip-list">
            ${remarksPresets.map((p) => `<button type="button" class="chip ${formData.remarks === p ? 'active' : ''}" data-set-remarks="${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">Email Body Sentence <span class="field-hint">{WO} and {PRODUCT} auto-filled</span></label>
          <textarea id="inpBodyIntro" rows="2">${esc(formData.bodyIntro || '')}</textarea>
        </div>

        ${renderOptionalAttachmentHtml()}
        ${renderRecipientsOverrideHtml()}
      `;
      bindCommonFormEvents();
      return;
    }

    if (tpl === 'rm_form' || tpl === 'fg_form') {
      const remarksPresets = (settings.remarks && settings.remarks[tpl]) || [];
      container.innerHTML = `
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">
              <span>Work Order</span>
              <button type="button" class="chip chip-prefix" id="fillWoPrefixBtn">${esc(settings.prefixes.wo)}</button>
            </label>
            <input type="text" id="inpWorkOrder" value="${esc(formData.workOrder || '')}" placeholder="e.g. PRD26-0641">
          </div>
          <div class="field-group">
            <label class="field-label">
              <span>REG / Batch No.</span>
              <button type="button" class="chip chip-prefix" id="fillRegPrefixBtn">${esc(settings.prefixes.reg)}</button>
            </label>
            <input type="text" id="inpRegBatch" value="${esc(formData.regBatch || '')}" placeholder="e.g. REG11899B...">
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">Product Name</label>
          <input type="text" id="inpProduct" value="${esc(formData.product || '')}" placeholder="${tpl === 'fg_form' ? 'e.g. GOLDLEAF MPF 20/20' : 'e.g. GOLDLEAF STOCKFOOD'}">
        </div>

        <div class="field-group">
          <label class="field-label">Remarks <span class="field-hint">Tap a preset or edit</span></label>
          <input type="text" id="inpRemarks" value="${esc(formData.remarks || '')}">
          <div class="chip-list">
            ${remarksPresets.map((p) => `<button type="button" class="chip ${formData.remarks === p ? 'active' : ''}" data-set-remarks="${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">Email Body Sentence <span class="field-hint">Editable — {WO} auto-filled</span></label>
          <textarea id="inpBodyIntro" rows="2">${esc(formData.bodyIntro || '')}</textarea>
        </div>

        ${renderOptionalAttachmentHtml()}
        ${renderRecipientsOverrideHtml()}
      `;
      bindCommonFormEvents();
      return;
    }

    // rm_info
    const maxP = Number(settings.maxPhotos) || 12;
    const usedP = totalPhotoCount();
    const lots = formData.lots || [];

    container.innerHTML = `
      <div class="field-row">
        <div class="field-group">
          <label class="field-label">Shift</label>
          <div class="chip-list" style="margin-top:0;">
            <button type="button" class="chip ${formData.shift === 'DAY SHIFT' ? 'active' : ''}" data-set-shift="DAY SHIFT">☀️ DAY SHIFT</button>
            <button type="button" class="chip ${formData.shift === 'NIGHT SHIFT' ? 'active' : ''}" data-set-shift="NIGHT SHIFT">🌙 NIGHT SHIFT</button>
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Date</label>
          <input type="date" id="inpDate" value="${esc(formData.date || todayIso())}">
        </div>
      </div>

      <div class="field-row">
        <div class="field-group">
          <label class="field-label">
            <span>Work Order</span>
            <button type="button" class="chip chip-prefix" id="fillWoPrefixBtn">${esc(settings.prefixes.wo)}</button>
          </label>
          <input type="text" id="inpWorkOrder" value="${esc(formData.workOrder || '')}" placeholder="e.g. PRD26-0598">
        </div>
        <div class="field-group">
          <label class="field-label">
            <span>REG / Batch Suffix</span>
            <button type="button" class="chip chip-prefix" id="fillRegPrefixBtn">${esc(settings.prefixes.reg)}</button>
          </label>
          <input type="text" id="inpRegBatch" value="${esc(formData.regBatch || '')}" placeholder="e.g. REG11857B...">
        </div>
      </div>

      <div class="field-group">
        <label class="field-label">Product Name</label>
        <input type="text" id="inpProduct" value="${esc(formData.product || '')}" placeholder="e.g. GOLDLEAF WPC">
      </div>

      <!-- Multi-Lot + Embedded Photo Table Section -->
      <div class="lots-header">
        <div>
          <strong style="color:var(--navy); font-size:0.92rem;">Rejected Lots &amp; Embedded Reference Photos</strong>
          <div class="field-hint">Empty Lot 2 is auto-skipped. Photos embed inline in a Lot table (no extra attachments).</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="photo-quota-pill ${usedP >= maxP ? 'full' : ''}" id="photoQuotaPill">📷 ${usedP} / ${maxP} photos</span>
          <button type="button" class="btn btn-outline btn-sm" id="addLotBtn">+ Add Lot</button>
        </div>
      </div>

      <div id="lotsContainer">
        ${lots.map((lot, idx) => renderLotCardHtml(lot, idx, lots.length)).join('')}
      </div>

      <div class="field-group">
        <label class="field-label">Rejected Reason <span class="field-hint">Tap quick reason or type custom</span></label>
        <input type="text" id="inpReason" value="${esc(formData.reason || '')}" placeholder="e.g. Beetle pupa stage with water contamination.">
        <div class="chip-list">
          ${(settings.commonReasons || []).map((r) => `<button type="button" class="chip" data-add-reason="${esc(r)}">${esc(r)}</button>`).join('')}
        </div>
      </div>

      <div class="field-row-3">
        <div class="field-group">
          <label class="field-label">Replacement Timing</label>
          <input type="text" id="inpTiming" value="${esc(formData.timing || '')}">
          <div class="chip-list">
            ${(settings.timings || []).map((t) => `<button type="button" class="chip ${formData.timing === t ? 'active' : ''}" data-set-timing="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Status</label>
          <input type="text" id="inpStatus" value="${esc(formData.status || '')}">
          <div class="chip-list">
            ${(settings.statuses || []).map((s) => `<button type="button" class="chip ${formData.status === s ? 'active' : ''}" data-set-status="${esc(s)}">${esc(s)}</button>`).join('')}
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Location</label>
          <input type="text" id="inpLocation" value="${esc(formData.location || '')}">
        </div>
      </div>

      <!-- Accounts Claim Toggle -->
      <div class="toggle-box">
        <label class="toggle-header">
          <div>
            <div class="toggle-title">💼 Warehouse Handling Damage — Accounts Claim</div>
            <div class="field-hint">Inserts "Dear Accounts team, Kindly claim from warehouse team..." block</div>
          </div>
          <span class="switch">
            <input type="checkbox" id="chkAccountsClaim" ${formData.accountsClaim && formData.accountsClaim.enabled ? 'checked' : ''}>
            <span class="slider"></span>
          </span>
        </label>
        <div id="accountsClaimFields" class="${formData.accountsClaim && formData.accountsClaim.enabled ? '' : 'hidden'}" style="margin-top:10px; padding-top:10px; border-top:1px solid #fde68a;">
          <div class="field-row">
            <div class="field-group" style="margin-bottom:8px;">
              <label class="field-label">Claim Lot No.</label>
              <input type="text" id="inpClaimLot" value="${esc((formData.accountsClaim && formData.accountsClaim.lotNo) || '')}" placeholder="Defaults to Lot 1 if blank">
            </div>
            <div class="field-group" style="margin-bottom:8px;">
              <label class="field-label">Damaged Bag Qty</label>
              <input type="number" min="1" id="inpClaimBags" value="${esc((formData.accountsClaim && formData.accountsClaim.bags) || 1)}">
            </div>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label">Claim Description</label>
            <input type="text" id="inpClaimNote" value="${esc((formData.accountsClaim && formData.accountsClaim.note) || 'damaged during handling by warehouse')}">
          </div>
        </div>
      </div>

      <!-- WhatsApp Action -->
      <div class="field-group">
        <label class="field-label">WhatsApp Action <span class="field-hint">Editable presets in Top Settings</span></label>
        <input type="text" id="inpWaAction" value="${esc(formData.waAction || '')}">
        <div class="chip-list">
          ${(settings.waActions || []).map((a) => `<button type="button" class="chip ${formData.waAction === a ? 'active' : ''}" data-set-wa-action="${esc(a)}">${esc(a)}</button>`).join('')}
        </div>
      </div>

      ${renderRecipientsOverrideHtml()}
    `;

    bindCommonFormEvents();
    bindRmInfoEvents();
  }

  function renderLotCardHtml(lot, idx, totalLots) {
    const photos = lot.photos || [];
    return `
      <div class="lot-card" data-lot-card="${idx}">
        <div class="lot-card-head">
          <span class="lot-tag">Lot ${idx + 1}</span>
          ${totalLots > 1 ? `<button type="button" class="btn btn-danger-outline btn-sm" data-del-lot="${idx}">Remove Lot</button>` : ''}
        </div>
        <div class="field-row">
          <div class="field-group" style="margin-bottom:8px;">
            <label class="field-label">Lot No.</label>
            <input type="text" data-lot-field="lotNo" data-lot-idx="${idx}" value="${esc(lot.lotNo || '')}" placeholder="e.g. Group 4: A8497D">
          </div>
          <div class="field-group" style="margin-bottom:8px;">
            <label class="field-label">Raw Material</label>
            <input type="text" data-lot-field="rawMaterial" data-lot-idx="${idx}" value="${esc(lot.rawMaterial || '')}" placeholder="e.g. MIHAN SKIMMED MILK POWDER">
          </div>
        </div>
        <div class="field-row">
          <div class="field-group" style="margin-bottom:4px;">
            <label class="field-label">Rejected Bags Qty</label>
            <input type="number" min="0" data-lot-field="bags" data-lot-idx="${idx}" value="${esc(lot.bags)}" placeholder="e.g. 2">
          </div>
          <div class="field-group" style="margin-bottom:4px;">
            <label class="field-label">Weight per Bag (Kgs)</label>
            <input type="number" min="1" data-lot-field="bagWeight" data-lot-idx="${idx}" value="${esc(lot.bagWeight || settings.defaults.bagWeight || 25)}">
          </div>
        </div>

        <div class="photo-dropzone" data-lot-drop="${idx}">
          <div class="photo-dropzone-text">📷 Add High-Quality Photos for Lot ${idx + 1}</div>
          <div class="photo-dropzone-sub">Tap to pick from Gallery/Camera, Drag &amp; Drop, or Ctrl+V paste</div>
          <input type="file" accept="image/*" multiple class="hidden" data-lot-file="${idx}">
        </div>

        ${photos.length ? `
          <div class="photo-grid">
            ${photos.map((p, pIdx) => `
              <div class="photo-thumb">
                <img src="${p.dataUrl || ''}" alt="${esc(p.name)}" data-zoom-img="${idx}:${pIdx}">
                <button type="button" class="photo-del-btn" data-del-photo="${idx}:${pIdx}" title="Remove photo">×</button>
                ${p.driveFileId ? `<span class="photo-cloud-badge">☁️ Synced</span>` : ''}
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  /* ---------- Event Binding ---------- */
  function bindCommonFormEvents() {
    const bindVal = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        formData[key] = el.value;
        updatePreview();
      });
    };

    bindVal('inpWorkOrder', 'workOrder');
    bindVal('inpRegBatch', 'regBatch');
    bindVal('inpProduct', 'product');
    bindVal('inpRemarks', 'remarks');
    bindVal('inpBodyIntro', 'bodyIntro');
    bindVal('inpToOverride', 'toOverride');
    bindVal('inpCcOverride', 'ccOverride');

    const woBtn = document.getElementById('fillWoPrefixBtn');
    if (woBtn) {
      woBtn.addEventListener('click', () => {
        const inp = document.getElementById('inpWorkOrder');
        inp.value = settings.prefixes.wo;
        formData.workOrder = inp.value;
        inp.focus();
        updatePreview();
      });
    }
    const regBtn = document.getElementById('fillRegPrefixBtn');
    if (regBtn) {
      regBtn.addEventListener('click', () => {
        const inp = document.getElementById('inpRegBatch');
        inp.value = settings.prefixes.reg;
        formData.regBatch = inp.value;
        inp.focus();
        updatePreview();
      });
    }

    document.querySelectorAll('[data-set-remarks]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.remarks = btn.dataset.setRemarks;
        const inp = document.getElementById('inpRemarks');
        if (inp) inp.value = formData.remarks;
        document.querySelectorAll('[data-set-remarks]').forEach((b) => b.classList.toggle('active', b === btn));
        updatePreview();
      });
    });

    // Optional file attachments
    const attDrop = document.getElementById('attDropzone');
    const attInp = document.getElementById('attFileInput');
    if (attDrop && attInp) {
      attDrop.addEventListener('click', () => attInp.click());
      attDrop.addEventListener('dragover', (e) => { e.preventDefault(); attDrop.classList.add('dragover'); });
      attDrop.addEventListener('dragleave', () => attDrop.classList.remove('dragover'));
      attDrop.addEventListener('drop', (e) => {
        e.preventDefault();
        attDrop.classList.remove('dragover');
        handleAttachmentFiles(e.dataTransfer.files);
      });
      attInp.addEventListener('change', () => {
        handleAttachmentFiles(attInp.files);
        attInp.value = '';
      });
    }

    document.querySelectorAll('[data-del-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delAtt);
        formData.attachments.splice(idx, 1);
        renderForm();
        updatePreview();
      });
    });
  }

  function bindRecordEvents() {
    document.querySelectorAll('[data-rec-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        formData.records[Number(inp.dataset.recIdx)] = inp.value;
        updatePreview();
      });
    });
    document.querySelectorAll('[data-del-rec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.records.splice(Number(btn.dataset.delRec), 1);
        renderForm();
        updatePreview();
      });
    });
    const addBtn = document.getElementById('addRecordBtn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        formData.records.push('');
        renderForm();
        updatePreview();
      });
    }
  }

  function bindRmInfoEvents() {
    document.querySelectorAll('[data-set-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.shift = btn.dataset.setShift;
        document.querySelectorAll('[data-set-shift]').forEach((b) => b.classList.toggle('active', b === btn));
        updatePreview();
      });
    });

    const dateInp = document.getElementById('inpDate');
    if (dateInp) dateInp.addEventListener('input', () => { formData.date = dateInp.value; updatePreview(); });

    ['inpReason:reason', 'inpTiming:timing', 'inpStatus:status', 'inpLocation:location', 'inpWaAction:waAction'].forEach((pair) => {
      const [id, key] = pair.split(':');
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', () => { formData[key] = el.value; updatePreview(); });
    });

    document.querySelectorAll('[data-set-timing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.timing = btn.dataset.setTiming;
        document.getElementById('inpTiming').value = formData.timing;
        document.querySelectorAll('[data-set-timing]').forEach((b) => b.classList.toggle('active', b === btn));
        updatePreview();
      });
    });

    document.querySelectorAll('[data-set-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.status = btn.dataset.setStatus;
        document.getElementById('inpStatus').value = formData.status;
        document.querySelectorAll('[data-set-status]').forEach((b) => b.classList.toggle('active', b === btn));
        updatePreview();
      });
    });

    document.querySelectorAll('[data-add-reason]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.addReason;
        const cur = String(formData.reason || '').trim();
        formData.reason = cur ? `${cur}, ${val.toLowerCase()}` : val;
        document.getElementById('inpReason').value = formData.reason;
        updatePreview();
      });
    });

    document.querySelectorAll('[data-set-wa-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.waAction = btn.dataset.setWaAction;
        document.getElementById('inpWaAction').value = formData.waAction;
        document.querySelectorAll('[data-set-wa-action]').forEach((b) => b.classList.toggle('active', b === btn));
        updatePreview();
      });
    });

    // Accounts Claim toggle
    const chk = document.getElementById('chkAccountsClaim');
    if (chk) {
      chk.addEventListener('change', () => {
        formData.accountsClaim.enabled = chk.checked;
        document.getElementById('accountsClaimFields').classList.toggle('hidden', !chk.checked);
        updatePreview();
      });
    }
    const cLot = document.getElementById('inpClaimLot');
    const cBags = document.getElementById('inpClaimBags');
    const cNote = document.getElementById('inpClaimNote');
    if (cLot) cLot.addEventListener('input', () => { formData.accountsClaim.lotNo = cLot.value; updatePreview(); });
    if (cBags) cBags.addEventListener('input', () => { formData.accountsClaim.bags = cBags.value; updatePreview(); });
    if (cNote) cNote.addEventListener('input', () => { formData.accountsClaim.note = cNote.value; updatePreview(); });

    // Lots fields
    document.querySelectorAll('[data-lot-field]').forEach((el) => {
      el.addEventListener('focus', () => { activeLotIndexForPaste = Number(el.dataset.lotIdx); });
      el.addEventListener('input', () => {
        const idx = Number(el.dataset.lotIdx);
        formData.lots[idx][el.dataset.lotField] = el.value;
        updatePreview();
      });
    });

    const addLotBtn = document.getElementById('addLotBtn');
    if (addLotBtn) {
      addLotBtn.addEventListener('click', () => {
        formData.lots.push({
          lotNo: '',
          rawMaterial: '',
          bags: '',
          bagWeight: Number(settings.defaults.bagWeight) || 25,
          photos: []
        });
        renderForm();
        updatePreview();
      });
    }

    document.querySelectorAll('[data-del-lot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        formData.lots.splice(Number(btn.dataset.delLot), 1);
        renderForm();
        updatePreview();
      });
    });

    // Lot photo dropzones
    document.querySelectorAll('[data-lot-drop]').forEach((zone) => {
      const idx = Number(zone.dataset.lotDrop);
      const inp = zone.querySelector(`[data-lot-file="${idx}"]`);
      zone.addEventListener('click', () => {
        activeLotIndexForPaste = idx;
        inp.click();
      });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dragover'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('dragover');
        activeLotIndexForPaste = idx;
        handleLotPhotos(idx, e.dataTransfer.files);
      });
      inp.addEventListener('change', () => {
        handleLotPhotos(idx, inp.files);
        inp.value = '';
      });
    });

    // Delete & zoom photos
    document.querySelectorAll('[data-del-photo]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const [li, pi] = btn.dataset.delPhoto.split(':').map(Number);
        formData.lots[li].photos.splice(pi, 1);
        renderForm();
        updatePreview();
      });
    });

    document.querySelectorAll('[data-zoom-img]').forEach((img) => {
      img.addEventListener('click', () => {
        const [li, pi] = img.dataset.zoomImg.split(':').map(Number);
        const p = formData.lots[li].photos[pi];
        if (p && p.dataUrl) {
          document.getElementById('lightboxImg').src = p.dataUrl;
          document.getElementById('lightboxModal').classList.remove('hidden');
        }
      });
    });
  }

  /* ---------- File & High-Quality Photo Handling ---------- */
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  async function handleLotPhotos(lotIdx, fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    const maxP = Number(settings.maxPhotos) || 12;
    const remaining = maxP - totalPhotoCount();
    if (remaining <= 0) {
      showToast(`Maximum ${maxP} photos reached. Remove a photo to add more.`, 'error');
      return;
    }

    const toAdd = files.slice(0, remaining);
    if (files.length > remaining) {
      showToast(`Only ${remaining} more photo(s) added (max ${maxP} total).`, 'info');
    }

    for (const f of toAdd) {
      try {
        const dataUrl = await readFileAsDataUrl(f);
        formData.lots[lotIdx].photos.push({
          id: 'ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: f.name || `photo_${Date.now()}.jpg`,
          mimeType: f.type || 'image/jpeg',
          size: f.size || 0,
          dataUrl,
          driveFileId: '',
          driveFileUrl: ''
        });
      } catch (err) {
        showToast(`Could not load ${f.name}`, 'error');
      }
    }
    renderForm();
    updatePreview();
  }

  async function handleAttachmentFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (!Array.isArray(formData.attachments)) formData.attachments = [];
    for (const f of files) {
      try {
        const dataUrl = await readFileAsDataUrl(f);
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
        formData.attachments.push({
          name: f.name,
          mimeType: f.type || 'application/octet-stream',
          size: f.size || 0,
          base64,
          driveFileId: ''
        });
      } catch (err) {
        showToast(`Could not attach ${f.name}`, 'error');
      }
    }
    renderForm();
    updatePreview();
  }

  // Global Ctrl+V screenshot/photo paste into active lot for RM Info
  window.addEventListener('paste', (e) => {
    if (currentTemplate !== 'rm_info') return;
    const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
    const imgFiles = items.filter((it) => it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
    if (imgFiles.length) {
      const targetIdx = Math.min(activeLotIndexForPaste, (formData.lots || []).length - 1);
      handleLotPhotos(Math.max(0, targetIdx), imgFiles);
      showToast(`Pasted ${imgFiles.length} image(s) into Lot ${targetIdx + 1}`, 'success');
    }
  });

  /* ---------- Live Email & WhatsApp Preview ---------- */
  function formatWhatsAppHtml(rawText) {
    return esc(rawText)
      .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  function updatePreview() {
    if (!currentTemplate) return;
    const composed = window.QCEml.composeEmail(currentTemplate, formData, settings);
    document.getElementById('prevTo').textContent = composed.to || '(None)';
    document.getElementById('prevCc').textContent = composed.cc || '(None)';
    document.getElementById('prevSubject').textContent = composed.subject || '(No Subject)';
    document.getElementById('prevBody').innerHTML = composed.previewBodyHtml;

    const atts = formData.attachments || [];
    const attRow = document.getElementById('prevAttRow');
    if (atts.length) {
      attRow.classList.remove('hidden');
      document.getElementById('prevAtts').textContent = atts.map((a) => `📎 ${a.name}`).join('   ');
    } else {
      attRow.classList.add('hidden');
    }

    if (currentTemplate === 'rm_info') {
      const waText = window.QCEml.buildWhatsAppText(formData, settings);
      document.getElementById('waRenderedText').innerHTML = formatWhatsAppHtml(waText);
      const now = new Date();
      document.getElementById('waTimeNow').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      document.getElementById('openWaLinkBtn').href = `https://wa.me/?text=${encodeURIComponent(waText)}`;
    }
  }

  /* ---------- Actions: Save Draft, Archive History, Download .eml ---------- */
  async function handleSaveDraft() {
    const composed = window.QCEml.composeEmail(currentTemplate, formData, settings);
    const draftId = currentDraftId || ('DRAFT-' + Date.now());
    const draftObj = {
      id: draftId,
      updatedAt: new Date().toLocaleString(),
      template: currentTemplate,
      workOrder: composed.workOrder,
      product: composed.product,
      device: settings.deviceLabel || 'Device',
      photoCount: totalPhotoCount(),
      payload: formData
    };

    if (settings.scriptUrl) {
      try {
        showProgress(2, 'Connecting to Google Drive...', 'Preparing high-quality upload');
        await window.QCSync.saveDraftToCloud(settings.scriptUrl, draftObj, (p) => {
          showProgress(p.percent, p.label, p.detail);
        });
        currentDraftId = draftId;
        document.getElementById('draftIndicator').textContent = `Synced Draft (${draftId})`;
        renderForm(); // show cloud-synced badges on thumbnails
        await syncFromCloud(true);
        setTimeout(hideProgress, 450);
        showToast('Draft & high-quality photos synced to Google Drive!', 'success');
      } catch (err) {
        hideProgress();
        showToast(err.message || 'Failed to sync draft.', 'error');
      }
    } else {
      // Local fallback draft (without raw base64 if too big)
      const lightDraft = Object.assign({}, draftObj, { payload: JSON.parse(JSON.stringify(formData)) });
      const idx = cloudDrafts.findIndex((d) => d.id === draftId);
      if (idx >= 0) cloudDrafts[idx] = lightDraft;
      else cloudDrafts.unshift(lightDraft);
      saveJson(LS_LOCAL_DRAFTS, cloudDrafts);
      currentDraftId = draftId;
      updateSyncUI();
      showToast('Draft saved locally (connect Google Drive in Settings for phone ↔ laptop sync).', 'info');
    }
  }

  async function handleArchive(silentIfLocal = false) {
    const composed = window.QCEml.composeEmail(currentTemplate, formData, settings);
    const histId = 'HIST-' + Date.now();
    const recordObj = {
      id: histId,
      timestamp: new Date().toLocaleString(),
      template: currentTemplate,
      workOrder: composed.workOrder,
      product: composed.product,
      subject: composed.subject,
      summary: composed.summary,
      photoCount: totalPhotoCount(),
      clearDraftId: currentDraftId || '',
      payload: formData
    };

    if (settings.scriptUrl) {
      try {
        showProgress(3, 'Archiving high-quality photos & log...', composed.subject);
        const res = await window.QCSync.archiveReportToCloud(settings.scriptUrl, recordObj, (p) => {
          showProgress(p.percent, p.label, p.detail);
        });
        currentDraftId = null;
        document.getElementById('draftIndicator').textContent = 'Archived to Drive';
        await syncFromCloud(true);
        setTimeout(hideProgress, 450);
        showToast('Archived to History Sheet & Google Drive!', 'success');
        return res;
      } catch (err) {
        hideProgress();
        showToast('Cloud archive error: ' + (err.message || err), 'error');
        return null;
      }
    } else {
      const localRec = Object.assign({}, recordObj, {
        driveFolderUrl: '',
        payload: stripLargeLocalImages(formData)
      });
      cloudHistory.unshift(localRec);
      cloudHistory = cloudHistory.slice(0, 100);
      saveJson(LS_LOCAL_HISTORY, cloudHistory);
      updateSyncUI();
      if (!silentIfLocal) {
        showToast('Logged to local History (connect Google Drive in Settings for permanent Drive archive).', 'info');
      }
      return localRec;
    }
  }

  function stripLargeLocalImages(data) {
    const clone = JSON.parse(JSON.stringify(data));
    if (Array.isArray(clone.lots)) {
      clone.lots.forEach((l) => {
        if (Array.isArray(l.photos)) {
          l.photos = l.photos.map((p) => ({ name: p.name, size: p.size, driveFileId: p.driveFileId || '' }));
        }
      });
    }
    if (Array.isArray(clone.attachments)) {
      clone.attachments = clone.attachments.map((a) => ({ name: a.name, size: a.size }));
    }
    return clone;
  }

  async function handleDownloadEml() {
    const btn = document.getElementById('downloadEmlBtn');
    btn.disabled = true;
    try {
      showProgress(15, 'Building Outlook Classic (.eml)...', 'Embedding tables & inline reference photos');
      const { blob, filename } = await window.QCEml.buildEmlBlob(currentTemplate, formData, settings);
      showProgress(100, 'Ready for Outlook Classic!', filename);

      // Trigger immediate .eml download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      hideProgress();
      showToast(`Downloaded "${filename}" — click to open in Outlook Classic!`, 'success');

      // Option C: Auto-archive to History + Google Drive if checked
      const autoArch = document.getElementById('autoArchiveCheck').checked;
      if (autoArch) {
        await handleArchive(true);
      }
    } catch (err) {
      hideProgress();
      showToast('Failed to generate .eml: ' + (err.message || err), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------- Load Draft / History Item ---------- */
  async function loadDraftById(id) {
    const draft = cloudDrafts.find((d) => d.id === id);
    if (!draft) return;
    closeModal('draftsModal');
    let payload = draft.payload ? JSON.parse(JSON.stringify(draft.payload)) : createEmptyFormData(draft.template);

    if (settings.scriptUrl && payload.lots && payload.lots.some((l) => (l.photos || []).some((p) => p.driveFileId && !p.dataUrl))) {
      try {
        showProgress(5, 'Downloading high-quality photos from Google Drive...', draft.workOrder || draft.id);
        payload = await window.QCSync.hydratePhotosFromCloud(settings.scriptUrl, payload, (p) => {
          showProgress(p.percent, p.label, p.detail);
        });
        setTimeout(hideProgress, 350);
      } catch (err) {
        hideProgress();
        showToast('Loaded draft text, but photo download failed: ' + err.message, 'error');
      }
    }
    openTemplate(draft.template, payload, draft.id);
    showToast('Draft loaded! Ready to review or open in Outlook Classic.', 'success');
  }

  async function deleteDraftById(id) {
    if (!confirm('Delete this active draft?')) return;
    if (settings.scriptUrl) {
      try {
        await window.QCSync.deleteDraft(settings.scriptUrl, id);
        await syncFromCloud(true);
        renderDraftsDrawer();
        showToast('Draft removed from cloud.', 'success');
      } catch (err) {
        showToast('Could not delete draft: ' + err.message, 'error');
      }
    } else {
      cloudDrafts = cloudDrafts.filter((d) => d.id !== id);
      saveJson(LS_LOCAL_DRAFTS, cloudDrafts);
      updateSyncUI();
      renderDraftsDrawer();
    }
  }

  async function loadHistoryById(id) {
    const rec = cloudHistory.find((h) => h.id === id);
    if (!rec) return;
    closeModal('historyModal');
    let payload = rec.payload ? JSON.parse(JSON.stringify(rec.payload)) : createEmptyFormData(rec.template);

    if (settings.scriptUrl && payload.lots && payload.lots.some((l) => (l.photos || []).some((p) => p.driveFileId && !p.dataUrl))) {
      try {
        showProgress(5, 'Loading archived photos from Google Drive...', rec.workOrder || rec.id);
        payload = await window.QCSync.hydratePhotosFromCloud(settings.scriptUrl, payload, (p) => {
          showProgress(p.percent, p.label, p.detail);
        });
        setTimeout(hideProgress, 350);
      } catch (err) {
        hideProgress();
        showToast('Loaded record text, photo load failed: ' + err.message, 'error');
      }
    }
    openTemplate(rec.template, payload, null);
    showToast('Loaded from History! You can edit or re-export .eml.', 'success');
  }

  /* ---------- Drawers: Drafts, History, Top Settings ---------- */
  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }
  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function renderDraftsDrawer() {
    const body = document.getElementById('draftsBody');
    if (!cloudDrafts.length) {
      body.innerHTML = `<div style="text-align:center; padding:36px 12px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:8px;">📝</div>
        <strong>No active drafts yet.</strong>
        <p style="font-size:0.84rem;">Start filling a form on your phone and tap <b>Save Draft</b> to continue it here on your laptop.</p>
      </div>`;
      return;
    }

    body.innerHTML = cloudDrafts.map((d) => {
      const meta = getTemplateMeta(d.template);
      return `
        <div class="list-card">
          <div class="list-card-top">
            <div>
              <div class="list-card-title">${esc(meta.title)}</div>
              <div class="list-card-meta">
                <strong>${esc(d.workOrder || 'No W/O')}</strong> ${d.product ? '• ' + esc(d.product) : ''}<br>
                Updated: ${esc(d.updatedAt || '')} • Device: ${esc(d.device || 'Unknown')} ${d.photoCount ? `• 📷 ${d.photoCount} photo(s)` : ''}
              </div>
            </div>
          </div>
          <div class="list-card-actions">
            <button class="btn btn-teal btn-sm" data-load-draft="${esc(d.id)}">Load &amp; Open</button>
            <button class="btn btn-danger-outline btn-sm" data-remove-draft="${esc(d.id)}">Delete</button>
          </div>
        </div>
      `;
    }).join('');

    body.querySelectorAll('[data-load-draft]').forEach((b) => b.addEventListener('click', () => loadDraftById(b.dataset.loadDraft)));
    body.querySelectorAll('[data-remove-draft]').forEach((b) => b.addEventListener('click', () => deleteDraftById(b.dataset.removeDraft)));
  }

  function renderHistoryDrawer() {
    const q = (document.getElementById('historySearch').value || '').toLowerCase().trim();
    const filter = document.getElementById('historyFilter').value;
    const list = document.getElementById('historyList');

    const filtered = cloudHistory.filter((h) => {
      if (filter !== 'all' && h.template !== filter) return false;
      if (!q) return true;
      const hay = `${h.workOrder} ${h.product} ${h.subject} ${h.summary} ${h.timestamp}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      list.innerHTML = `<div style="text-align:center; padding:36px 12px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:8px;">🗂️</div>
        <strong>No matching history records.</strong>
      </div>`;
      return;
    }

    list.innerHTML = filtered.map((h) => {
      const meta = getTemplateMeta(h.template);
      return `
        <div class="list-card">
          <div class="list-card-top">
            <div>
              <div class="list-card-title">${esc(h.subject || meta.title)}</div>
              <div class="list-card-meta">
                <span class="card-badge" style="font-size:0.7rem; padding:2px 7px;">${esc(meta.shortTitle)}</span>
                ${esc(h.timestamp || '')} ${h.photoCount ? `• 📷 ${h.photoCount} photo(s)` : ''}
                ${h.summary ? `<div style="margin-top:4px; color:#334155;">${esc(h.summary)}</div>` : ''}
              </div>
            </div>
          </div>
          <div class="list-card-actions">
            <button class="btn btn-outline btn-sm" data-load-hist="${esc(h.id)}">↺ Re-open / Clone</button>
            ${h.driveFolderUrl ? `<a class="btn btn-teal btn-sm" href="${esc(h.driveFolderUrl)}" target="_blank" rel="noopener">📁 Open Drive Photos</a>` : ''}
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-load-hist]').forEach((b) => b.addEventListener('click', () => loadHistoryById(b.dataset.loadHist)));
  }

  /* ---------- Top Settings Drawer ---------- */
  function renderPresetListEditor(listKey, title, items) {
    return `
      <div class="settings-section" data-preset-section="${listKey}">
        <h3>
          <span>${esc(title)}</span>
          <button type="button" class="btn btn-outline btn-sm" data-add-preset="${listKey}">+ Add</button>
        </h3>
        <div data-preset-items="${listKey}">
          ${(items || []).map((val, idx) => `
            <div class="preset-item">
              <input type="text" data-preset-input="${listKey}" value="${esc(val)}">
              <button type="button" class="btn btn-danger-outline btn-sm" data-del-preset="${listKey}:${idx}">×</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderSettingsDrawer() {
    const body = document.getElementById('settingsBody');
    body.innerHTML = `
      <!-- 1. Google Drive Sync -->
      <div class="settings-section">
        <h3>☁️ Google Drive &amp; Sheets Sync (Option C)</h3>
        <div class="field-group">
          <label class="field-label">Google Apps Script Web App URL</label>
          <input type="url" id="setScriptUrl" value="${esc(settings.scriptUrl || '')}" placeholder="https://script.google.com/macros/s/.../exec">
        </div>
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">This Device Name</label>
            <input type="text" id="setDeviceLabel" value="${esc(settings.deviceLabel || '')}" placeholder="e.g. Work Laptop / My Phone">
          </div>
          <div class="field-group">
            <label class="field-label">Max Photos per Rejection</label>
            <input type="number" min="1" max="20" id="setMaxPhotos" value="${esc(settings.maxPhotos || 12)}">
          </div>
        </div>
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">Outlook (.eml) Inline Photo Quality</label>
            <select id="setPhotoQuality">
              <option value="high" ${settings.emailPhotoQuality !== 'original' ? 'selected' : ''}>High Quality (1920px, 92% JPEG — Safe for Outlook)</option>
              <option value="original" ${settings.emailPhotoQuality === 'original' ? 'selected' : ''}>Original Full Resolution (Uncompressed)</option>
            </select>
            <div class="field-hint" style="margin-top:3px;">Google Drive archive ALWAYS uploads original high quality.</div>
          </div>
          <div class="field-group" style="display:flex; align-items:center; padding-top:16px;">
            <label style="display:flex; align-items:center; gap:8px; font-size:0.84rem; font-weight:600; cursor:pointer;">
              <input type="checkbox" id="setAutoArchive" ${settings.autoArchiveOnEml ? 'checked' : ''}>
              Auto-archive to History &amp; Drive on .eml download
            </label>
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="testConnBtn">🔌 Test Connection</button>
          <button type="button" class="btn btn-outline btn-sm" id="pullCloudBtn">⬇️ Pull Settings &amp; Data from Cloud</button>
        </div>
      </div>

      <!-- 2. Editable Prefixes & Defaults -->
      <div class="settings-section">
        <h3>🏷️ Editable Prefixes &amp; Floor Defaults</h3>
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">Work Order Prefix</label>
            <input type="text" id="setPrefWo" value="${esc(settings.prefixes.wo)}">
          </div>
          <div class="field-group">
            <label class="field-label">REG / Batch Prefix</label>
            <input type="text" id="setPrefReg" value="${esc(settings.prefixes.reg)}">
          </div>
        </div>
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">PFO Prefix</label>
            <input type="text" id="setPrefPfo" value="${esc(settings.prefixes.pfo)}">
          </div>
          <div class="field-group">
            <label class="field-label">PCO Prefix</label>
            <input type="text" id="setPrefPco" value="${esc(settings.prefixes.pco)}">
          </div>
        </div>
        <div class="field-row">
          <div class="field-group">
            <label class="field-label">Default Location</label>
            <input type="text" id="setDefLoc" value="${esc(settings.defaults.location)}">
          </div>
          <div class="field-group">
            <label class="field-label">Default Bag Weight (Kgs)</label>
            <input type="number" id="setDefWeight" value="${esc(settings.defaults.bagWeight)}">
          </div>
        </div>
      </div>

      <!-- 3. Editable Action & Reason Presets -->
      ${renderPresetListEditor('waActions', '💬 WhatsApp Action Presets (Raw Material Rejection)', settings.waActions)}
      ${renderPresetListEditor('commonReasons', '⚠️ Quick Rejection Reason Chips', settings.commonReasons)}
      ${renderPresetListEditor('timings', '⏱️ Replacement Timing Options', settings.timings)}
      ${renderPresetListEditor('statuses', '📌 Status Options', settings.statuses)}
      ${renderPresetListEditor('remarks_pfo', '💧 PFO Remarks Presets', settings.remarks.pfo)}
      ${renderPresetListEditor('remarks_pco', '🔄 PCO Remarks Presets', settings.remarks.pco)}
      ${renderPresetListEditor('remarks_balance', '⚖️ Production Balance Remarks Presets', settings.remarks.balance)}
      ${renderPresetListEditor('remarks_rm_form', '📋 RM Rejection Form Remarks Presets', settings.remarks.rm_form)}
      ${renderPresetListEditor('remarks_fg_form', '📦 FG Rejection Form Remarks Presets', settings.remarks.fg_form)}

      <!-- 4. Recipients Manager -->
      <div class="settings-section">
        <h3>✉️ Mandatory Recipients Manager (To &amp; CC)</h3>
        ${window.QC_TEMPLATES.map((t) => {
          const r = (settings.recipients && settings.recipients[t.id]) || { to: '', cc: '' };
          return `
            <div style="border-top:1px solid var(--border); padding-top:10px; margin-top:10px;">
              <strong style="font-size:0.86rem; color:var(--navy);">${esc(t.title)}</strong>
              <div class="field-group" style="margin-top:6px;">
                <label class="field-label">To</label>
                <textarea rows="2" data-rec-to="${t.id}">${esc(r.to)}</textarea>
              </div>
              <div class="field-group">
                <label class="field-label">CC</label>
                <textarea rows="3" data-rec-cc="${t.id}">${esc(r.cc)}</textarea>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- 5. Mobile App Install Tip -->
      <div class="settings-section" style="background:#f8fafc;">
        <h3>📲 Install as Mobile App (Android &amp; iPhone)</h3>
        <p style="font-size:0.82rem; color:#475569; margin:0; line-height:1.5;">
          <strong>Android (Chrome/Edge):</strong> Tap the green <b>Install</b> button in the top bar (or browser menu ⋮ → <i>Install app / Add to Home screen</i>).<br>
          <strong>iPhone (Safari):</strong> Tap the <b>Share</b> button (⬆️) at the bottom → <i>Add to Home Screen</i>.
        </p>
      </div>
    `;

    // Bind add/delete preset buttons
    body.querySelectorAll('[data-add-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.addPreset;
        const container = body.querySelector(`[data-preset-items="${key}"]`);
        const row = document.createElement('div');
        row.className = 'preset-item';
        row.innerHTML = `<input type="text" data-preset-input="${key}" value="" placeholder="Type new option...">
          <button type="button" class="btn btn-danger-outline btn-sm">×</button>`;
        row.querySelector('button').addEventListener('click', () => row.remove());
        container.appendChild(row);
        row.querySelector('input').focus();
      });
    });

    body.querySelectorAll('[data-del-preset]').forEach((btn) => {
      btn.addEventListener('click', () => btn.closest('.preset-item').remove());
    });

    document.getElementById('testConnBtn').addEventListener('click', async () => {
      const url = document.getElementById('setScriptUrl').value.trim();
      if (!url) return showToast('Please paste your Google Apps Script Web App URL first.', 'error');
      try {
        showToast('Testing connection...', 'info');
        const res = await window.QCSync.ping(url);
        showToast(`Connected! Sheet: "${res.sheetName}" (${res.draftCount} drafts, ${res.historyCount} history)`, 'success');
      } catch (err) {
        showToast('Connection failed: ' + err.message, 'error');
      }
    });

    document.getElementById('pullCloudBtn').addEventListener('click', async () => {
      settings.scriptUrl = document.getElementById('setScriptUrl').value.trim();
      persistSettings();
      await syncFromCloud(false);
      renderSettingsDrawer();
    });
  }

  function collectSettingsFromDrawer() {
    const body = document.getElementById('settingsBody');
    const getList = (key) => Array.from(body.querySelectorAll(`[data-preset-input="${key}"]`))
      .map((i) => i.value.trim())
      .filter(Boolean);

    settings.scriptUrl = document.getElementById('setScriptUrl').value.trim();
    settings.deviceLabel = document.getElementById('setDeviceLabel').value.trim() || 'Device';
    settings.maxPhotos = Math.max(1, Math.min(20, Number(document.getElementById('setMaxPhotos').value) || 12));
    settings.emailPhotoQuality = document.getElementById('setPhotoQuality').value;
    settings.autoArchiveOnEml = document.getElementById('setAutoArchive').checked;

    settings.prefixes = {
      wo: document.getElementById('setPrefWo').value.trim(),
      reg: document.getElementById('setPrefReg').value.trim(),
      pfo: document.getElementById('setPrefPfo').value.trim(),
      pco: document.getElementById('setPrefPco').value.trim()
    };
    settings.defaults = {
      location: document.getElementById('setDefLoc').value.trim() || '5 PIONEER',
      bagWeight: Number(document.getElementById('setDefWeight').value) || 25
    };

    settings.waActions = getList('waActions');
    settings.commonReasons = getList('commonReasons');
    settings.timings = getList('timings');
    settings.statuses = getList('statuses');
    settings.remarks = {
      pfo: getList('remarks_pfo'),
      pco: getList('remarks_pco'),
      balance: getList('remarks_balance'),
      rm_form: getList('remarks_rm_form'),
      fg_form: getList('remarks_fg_form')
    };

    window.QC_TEMPLATES.forEach((t) => {
      const toEl = body.querySelector(`[data-rec-to="${t.id}"]`);
      const ccEl = body.querySelector(`[data-rec-cc="${t.id}"]`);
      settings.recipients[t.id] = {
        to: toEl ? toEl.value.trim() : '',
        cc: ccEl ? ccEl.value.trim() : ''
      };
    });
  }

  /* ---------- Global Button Listeners & PWA ---------- */
  function initListeners() {
    document.getElementById('brandHomeBtn').addEventListener('click', showHome);
    document.getElementById('backHomeBtn').addEventListener('click', showHome);

    document.getElementById('resetFormBtn').addEventListener('click', () => {
      if (!confirm('Clear all fields in this form?')) return;
      currentDraftId = null;
      formData = createEmptyFormData(currentTemplate);
      document.getElementById('draftIndicator').textContent = 'New draft';
      renderForm();
      updatePreview();
    });

    document.getElementById('tabEmailPreview').addEventListener('click', () => switchPreviewTab('email'));
    document.getElementById('tabWaPreview').addEventListener('click', () => switchPreviewTab('whatsapp'));

    document.querySelectorAll('#mobileTabs .mobile-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchMobileTab(btn.dataset.mtab));
    });

    document.getElementById('saveDraftBtn').addEventListener('click', handleSaveDraft);
    document.getElementById('archiveOnlyBtn').addEventListener('click', () => handleArchive(false));
    document.getElementById('downloadEmlBtn').addEventListener('click', handleDownloadEml);

    document.getElementById('copyWaBtn').addEventListener('click', async () => {
      const text = window.QCEml.buildWhatsAppText(formData, settings);
      try {
        await navigator.clipboard.writeText(text);
        showToast('WhatsApp message copied! Paste directly into WhatsApp.', 'success');
      } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('WhatsApp message copied!', 'success');
      }
    });

    // Top Nav & Drawers
    const openSettings = () => { renderSettingsDrawer(); openModal('settingsModal'); };
    document.getElementById('openSettingsBtn').addEventListener('click', openSettings);
    document.getElementById('homeSettingsBtn').addEventListener('click', openSettings);

    const openDrafts = () => { renderDraftsDrawer(); openModal('draftsModal'); };
    document.getElementById('openDraftsBtn').addEventListener('click', openDrafts);
    document.getElementById('viewAllDraftsBtn').addEventListener('click', openDrafts);

    document.getElementById('openHistoryBtn').addEventListener('click', () => {
      renderHistoryDrawer();
      openModal('historyModal');
    });

    document.getElementById('syncStatusBtn').addEventListener('click', () => {
      if (!settings.scriptUrl) openSettings();
      else syncFromCloud(false);
    });
    document.getElementById('homeSyncBtn').addEventListener('click', () => {
      if (!settings.scriptUrl) openSettings();
      else syncFromCloud(false);
    });

    document.getElementById('refreshDraftsBtn').addEventListener('click', async () => {
      await syncFromCloud(false);
      renderDraftsDrawer();
    });
    document.getElementById('refreshHistoryBtn').addEventListener('click', async () => {
      await syncFromCloud(false);
      renderHistoryDrawer();
    });

    document.getElementById('historySearch').addEventListener('input', renderHistoryDrawer);
    document.getElementById('historyFilter').addEventListener('change', renderHistoryDrawer);

    // Save Settings
    document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
      collectSettingsFromDrawer();
      persistSettings();
      renderTemplateCards();
      if (currentTemplate) {
        renderForm();
        updatePreview();
      }
      if (settings.scriptUrl) {
        try {
          // Do not overwrite scriptUrl/deviceLabel inside shared cloud settings
          const shared = JSON.parse(JSON.stringify(settings));
          delete shared.scriptUrl;
          delete shared.deviceLabel;
          await window.QCSync.saveSettings(settings.scriptUrl, shared);
          showToast('Settings saved & synced to Google Sheet!', 'success');
          await syncFromCloud(true);
        } catch (err) {
          showToast('Saved locally, but cloud sync failed: ' + err.message, 'error');
        }
      } else {
        showToast('Settings saved locally!', 'success');
      }
      closeModal('settingsModal');
    });

    document.getElementById('resetDefaultsBtn').addEventListener('click', () => {
      if (!confirm('Reset all prefixes, presets, and recipients back to original defaults? (Keeps your Sync URL)')) return;
      const keepUrl = settings.scriptUrl;
      const keepDev = settings.deviceLabel;
      settings = JSON.parse(JSON.stringify(window.QC_DEFAULT_SETTINGS));
      settings.scriptUrl = keepUrl;
      settings.deviceLabel = keepDev;
      persistSettings();
      renderSettingsDrawer();
      renderTemplateCards();
      showToast('Defaults restored! Click Save & Sync to push to cloud.', 'info');
    });

    document.getElementById('exportSettingsBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qc-hub-settings.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('importSettingsBtn').addEventListener('click', () => {
      document.getElementById('importSettingsFile').click();
    });
    document.getElementById('importSettingsFile').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const txt = await f.text();
        const parsed = JSON.parse(txt);
        settings = deepMerge(window.QC_DEFAULT_SETTINGS, parsed);
        persistSettings();
        renderSettingsDrawer();
        renderTemplateCards();
        showToast('Settings imported!', 'success');
      } catch (err) {
        showToast('Invalid JSON file.', 'error');
      }
      e.target.value = '';
    });

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    ['settingsModal', 'draftsModal', 'historyModal', 'lightboxModal'].forEach((id) => {
      document.getElementById(id).addEventListener('click', (e) => {
        if (e.target.id === id) closeModal(id);
      });
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      document.getElementById('installPwaBtn').classList.remove('hidden');
    });

    document.getElementById('installPwaBtn').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        document.getElementById('installPwaBtn').classList.add('hidden');
        showToast('QC Hub installed on your device!', 'success');
      }
      deferredInstallPrompt = null;
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  /* ---------- Boot ---------- */
  renderTemplateCards();
  updateSyncUI();
  initListeners();
  if (settings.scriptUrl) {
    syncFromCloud(true);
  }
})();
