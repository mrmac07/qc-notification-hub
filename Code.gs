/**
 * QC Notification Hub — Google Drive & Sheets Backend (Option C: Draft Sync + Permanent Archive)
 *
 * SETUP:
 * 1. Create a blank Google Sheet (e.g., "QC Notification Hub Database").
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any code in Code.gs and paste this entire file.
 * 4. Click Save, then select "setupWorkspace" in the toolbar dropdown and click Run (grant permissions).
 * 5. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 6. Copy the Web App URL and paste it into Top Settings -> Google Drive Sync in the QC Hub app.
 */

const ROOT_FOLDER_NAME = 'QC_Notification_Hub';
const DRAFT_PHOTOS_FOLDER = 'Active_Draft_Photos';
const SHEET_DRAFTS = 'Active_Drafts';
const SHEET_HISTORY = 'History_Log';
const SHEET_SETTINGS = 'Settings';

/**
 * Run once from Apps Script editor to authorize Drive & Sheets and create tabs/folders.
 */
function setupWorkspace() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_DRAFTS, [
    'DraftID', 'UpdatedAt', 'Template', 'WorkOrder', 'Product', 'Device', 'PhotoCount', 'PayloadJSON'
  ]);
  ensureSheet_(ss, SHEET_HISTORY, [
    'HistoryID', 'Timestamp', 'Template', 'WorkOrder', 'Product', 'Subject', 'Summary', 'PhotoCount', 'DriveFolderURL', 'PayloadJSON'
  ]);
  ensureSheet_(ss, SHEET_SETTINGS, [
    'Key', 'UpdatedAt', 'ValueJSON'
  ]);
  const root = getOrCreateRootFolder_();
  getOrCreateSubFolder_(root, DRAFT_PHOTOS_FOLDER);
  Logger.log('Workspace ready! Drive Folder: ' + root.getUrl());
  return { ok: true, folderUrl: root.getUrl(), sheetName: ss.getName() };
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = params.action || 'ping';

    if (action === 'ping') {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const root = getOrCreateRootFolder_();
      const draftsSheet = ensureSheet_(ss, SHEET_DRAFTS, ['DraftID', 'UpdatedAt', 'Template', 'WorkOrder', 'Product', 'Device', 'PhotoCount', 'PayloadJSON']);
      const histSheet = ensureSheet_(ss, SHEET_HISTORY, ['HistoryID', 'Timestamp', 'Template', 'WorkOrder', 'Product', 'Subject', 'Summary', 'PhotoCount', 'DriveFolderURL', 'PayloadJSON']);
      return jsonOut_({
        ok: true,
        sheetName: ss.getName(),
        folderUrl: root.getUrl(),
        draftCount: Math.max(0, draftsSheet.getLastRow() - 1),
        historyCount: Math.max(0, histSheet.getLastRow() - 1)
      });
    }

    if (action === 'bootstrap') {
      return jsonOut_(handleBootstrap_());
    }

    if (action === 'getPhoto') {
      const fileId = params.fileId;
      if (!fileId) return jsonOut_({ ok: false, error: 'Missing fileId' });
      const file = DriveApp.getFileById(fileId);
      const blob = file.getBlob();
      const base64 = Utilities.base64Encode(blob.getBytes());
      return jsonOut_({
        ok: true,
        fileId: fileId,
        name: file.getName(),
        mimeType: blob.getContentType() || 'image/jpeg',
        size: blob.getBytes().length,
        base64: base64
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);
    const action = data.action || '';

    if (action === 'uploadPhoto') {
      return jsonOut_(handleUploadPhoto_(data));
    }
    if (action === 'saveDraft') {
      return jsonOut_(handleSaveDraft_(data));
    }
    if (action === 'deleteDraft') {
      return jsonOut_(handleDeleteDraft_(data));
    }
    if (action === 'archiveHistory') {
      return jsonOut_(handleArchiveHistory_(data));
    }
    if (action === 'saveSettings') {
      return jsonOut_(handleSaveSettings_(data));
    }

    return jsonOut_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message || String(err) });
  }
}

function handleBootstrap_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const draftsSheet = ensureSheet_(ss, SHEET_DRAFTS, ['DraftID', 'UpdatedAt', 'Template', 'WorkOrder', 'Product', 'Device', 'PhotoCount', 'PayloadJSON']);
  const histSheet = ensureSheet_(ss, SHEET_HISTORY, ['HistoryID', 'Timestamp', 'Template', 'WorkOrder', 'Product', 'Subject', 'Summary', 'PhotoCount', 'DriveFolderURL', 'PayloadJSON']);
  const setSheet = ensureSheet_(ss, SHEET_SETTINGS, ['Key', 'UpdatedAt', 'ValueJSON']);
  const root = getOrCreateRootFolder_();

  // Read Settings
  let settings = null;
  if (setSheet.getLastRow() >= 2) {
    const rows = setSheet.getRange(2, 1, setSheet.getLastRow() - 1, 3).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][0] === 'app_settings' && rows[i][2]) {
        try { settings = JSON.parse(rows[i][2]); } catch (e) {}
      }
    }
  }

  // Read Active Drafts
  const drafts = [];
  if (draftsSheet.getLastRow() >= 2) {
    const rows = draftsSheet.getRange(2, 1, draftsSheet.getLastRow() - 1, 8).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!rows[i][0]) continue;
      let payload = null;
      try { payload = JSON.parse(rows[i][7]); } catch (e) {}
      drafts.push({
        id: String(rows[i][0]),
        updatedAt: String(rows[i][1]),
        template: String(rows[i][2]),
        workOrder: String(rows[i][3]),
        product: String(rows[i][4]),
        device: String(rows[i][5]),
        photoCount: Number(rows[i][6]) || 0,
        payload: payload
      });
    }
  }

  // Read History (most recent 150)
  const history = [];
  if (histSheet.getLastRow() >= 2) {
    const lastRow = histSheet.getLastRow();
    const startRow = Math.max(2, lastRow - 149);
    const rows = histSheet.getRange(startRow, 1, lastRow - startRow + 1, 10).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!rows[i][0]) continue;
      let payload = null;
      try { payload = JSON.parse(rows[i][9]); } catch (e) {}
      history.push({
        id: String(rows[i][0]),
        timestamp: String(rows[i][1]),
        template: String(rows[i][2]),
        workOrder: String(rows[i][3]),
        product: String(rows[i][4]),
        subject: String(rows[i][5]),
        summary: String(rows[i][6]),
        photoCount: Number(rows[i][7]) || 0,
        driveFolderUrl: String(rows[i][8] || ''),
        payload: payload
      });
    }
  }

  return {
    ok: true,
    sheetName: ss.getName(),
    folderUrl: root.getUrl(),
    settings: settings,
    drafts: drafts,
    history: history
  };
}

function handleUploadPhoto_(data) {
  const root = getOrCreateRootFolder_();
  let targetFolder;

  if (data.folderType === 'archive') {
    const ym = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
    const monthFolder = getOrCreateSubFolder_(root, 'Archive_' + ym);
    const subName = safeFolderName_(data.subFolderName || ('Report_' + Date.now()));
    targetFolder = getOrCreateSubFolder_(monthFolder, subName);
  } else {
    const draftRoot = getOrCreateSubFolder_(root, DRAFT_PHOTOS_FOLDER);
    const subName = safeFolderName_(data.subFolderName || ('Draft_' + Date.now()));
    targetFolder = getOrCreateSubFolder_(draftRoot, subName);
  }

  const base64Clean = String(data.base64 || '').replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(base64Clean);
  const mimeType = data.mimeType || 'image/jpeg';
  const fileName = safeFileName_(data.fileName || ('photo_' + Date.now() + '.jpg'));
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = targetFolder.createFile(blob);

  return {
    ok: true,
    fileId: file.getId(),
    fileName: file.getName(),
    fileUrl: file.getUrl(),
    folderUrl: targetFolder.getUrl(),
    sizeBytes: bytes.length
  };
}

function handleSaveDraft_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheet_(ss, SHEET_DRAFTS, ['DraftID', 'UpdatedAt', 'Template', 'WorkOrder', 'Product', 'Device', 'PhotoCount', 'PayloadJSON']);
  const draftId = String(data.id || ('DRAFT-' + Date.now()));
  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  const rowData = [
    draftId,
    nowStr,
    String(data.template || ''),
    String(data.workOrder || ''),
    String(data.product || ''),
    String(data.device || ''),
    Number(data.photoCount) || 0,
    JSON.stringify(data.payload || {})
  ];

  // Update existing draft row if present
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === draftId) {
        sheet.getRange(i + 2, 1, 1, rowData.length).setValues([rowData]);
        return { ok: true, id: draftId, updatedAt: nowStr };
      }
    }
  }
  sheet.appendRow(rowData);
  return { ok: true, id: draftId, updatedAt: nowStr };
}

function handleDeleteDraft_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheet_(ss, SHEET_DRAFTS, ['DraftID', 'UpdatedAt', 'Template', 'WorkOrder', 'Product', 'Device', 'PhotoCount', 'PayloadJSON']);
  const draftId = String(data.id || '');
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2 && draftId) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === draftId) {
        sheet.deleteRow(i + 2);
      }
    }
  }
  return { ok: true, deletedId: draftId };
}

function handleArchiveHistory_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheet_(ss, SHEET_HISTORY, ['HistoryID', 'Timestamp', 'Template', 'WorkOrder', 'Product', 'Subject', 'Summary', 'PhotoCount', 'DriveFolderURL', 'PayloadJSON']);
  const root = getOrCreateRootFolder_();
  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  const histId = String(data.id || ('HIST-' + Date.now()));

  // Create permanent Archive folder & copy any existing Drive draft photos into it
  const ym = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  const monthFolder = getOrCreateSubFolder_(root, 'Archive_' + ym);
  const subName = safeFolderName_(data.archiveFolderName || (nowStr.slice(0, 10) + '_' + (data.template || 'QC') + '_' + (data.workOrder || histId)));
  const archiveFolder = getOrCreateSubFolder_(monthFolder, subName);

  // If draft photos already exist on Drive, copy them cleanly into the archive folder so they stay permanently even if draft is cleared
  const copyFileIds = Array.isArray(data.copyFileIds) ? data.copyFileIds : [];
  const copiedMap = {};
  for (let i = 0; i < copyFileIds.length; i++) {
    const fid = copyFileIds[i];
    if (!fid) continue;
    try {
      const f = DriveApp.getFileById(fid);
      // Avoid duplicating if already inside archiveFolder
      let alreadyInside = false;
      const parents = f.getParents();
      while (parents.hasNext()) {
        if (parents.next().getId() === archiveFolder.getId()) {
          alreadyInside = true;
          break;
        }
      }
      if (alreadyInside) {
        copiedMap[fid] = fid;
      } else {
        const copy = f.makeCopy(f.getName(), archiveFolder);
        copiedMap[fid] = copy.getId();
      }
    } catch (e) {
      // ignore missing file
    }
  }

  // Update payload photo references with permanent archive IDs if copied
  const payload = data.payload || {};
  if (payload.lots && Array.isArray(payload.lots)) {
    payload.lots.forEach(function(lot) {
      if (lot.photos && Array.isArray(lot.photos)) {
        lot.photos.forEach(function(p) {
          if (p.driveFileId && copiedMap[p.driveFileId]) {
            p.driveFileId = copiedMap[p.driveFileId];
          }
        });
      }
    });
  }

  const folderUrl = data.driveFolderUrl || archiveFolder.getUrl();
  sheet.appendRow([
    histId,
    nowStr,
    String(data.template || ''),
    String(data.workOrder || ''),
    String(data.product || ''),
    String(data.subject || ''),
    String(data.summary || ''),
    Number(data.photoCount) || 0,
    folderUrl,
    JSON.stringify(payload)
  ]);

  // If archiving from an active draft and user requested clearing draft, remove from Active_Drafts
  if (data.clearDraftId) {
    handleDeleteDraft_({ id: data.clearDraftId });
  }

  return {
    ok: true,
    id: histId,
    timestamp: nowStr,
    driveFolderUrl: folderUrl
  };
}

function handleSaveSettings_(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureSheet_(ss, SHEET_SETTINGS, ['Key', 'UpdatedAt', 'ValueJSON']);
  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  const val = JSON.stringify(data.settings || {});

  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === 'app_settings') {
        sheet.getRange(i + 2, 1, 1, 3).setValues([['app_settings', nowStr, val]]);
        return { ok: true, updatedAt: nowStr };
      }
    }
  }
  sheet.appendRow(['app_settings', nowStr, val]);
  return { ok: true, updatedAt: nowStr };
}

/* ---------- Helper Functions ---------- */

function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0b1e36')
      .setFontColor('#ffffff');
  }
  return sheet;
}

function getOrCreateRootFolder_() {
  const it = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(ROOT_FOLDER_NAME);
}

function getOrCreateSubFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function safeFolderName_(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Folder';
}

function safeFileName_(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 120) || 'file.jpg';
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
