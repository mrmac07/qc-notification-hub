window.QCSync = (function () {
  function cleanUrl(url) {
    return String(url || '').trim();
  }

  async function getJson(url, params) {
    const base = cleanUrl(url);
    if (!base) throw new Error('Google Apps Script URL is not configured.');
    const u = new URL(base);
    Object.keys(params || {}).forEach((k) => u.searchParams.set(k, params[k]));
    const res = await fetch(u.toString(), { method: 'GET', redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}: Unable to reach Apps Script.`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Apps Script returned an error.');
    return json;
  }

  /**
   * POST using XMLHttpRequest so we get live byte-level upload percentage (0% - 100%)
   * Uses text/plain to bypass CORS preflight on Google Apps Script Web Apps.
   */
  function postJsonWithProgress(url, payload, onUploadFraction) {
    return new Promise((resolve, reject) => {
      const base = cleanUrl(url);
      if (!base) {
        reject(new Error('Google Apps Script URL is not configured.'));
        return;
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', base, true);
      xhr.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');

      xhr.upload.onprogress = (evt) => {
        if (typeof onUploadFraction === 'function') {
          if (evt.lengthComputable && evt.total > 0) {
            onUploadFraction(Math.min(0.95, evt.loaded / evt.total), evt.loaded, evt.total);
          }
        }
      };

      xhr.onload = () => {
        if (typeof onUploadFraction === 'function') onUploadFraction(1, 1, 1);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const json = JSON.parse(xhr.responseText);
            if (!json.ok) {
              reject(new Error(json.error || 'Apps Script returned an error.'));
            } else {
              resolve(json);
            }
          } catch (err) {
            reject(new Error('Invalid JSON response from Apps Script. Check deployment permissions ("Anyone").'));
          }
        } else {
          reject(new Error(`HTTP ${xhr.status} while contacting Google Drive backend.`));
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error while uploading to Google Drive. Check your internet connection & Web App URL.'));
      };

      xhr.send(JSON.stringify(payload));
    });
  }

  async function ping(url) {
    return getJson(url, { action: 'ping' });
  }

  async function bootstrap(url) {
    return getJson(url, { action: 'bootstrap' });
  }

  async function saveSettings(url, settings) {
    return postJsonWithProgress(url, { action: 'saveSettings', settings });
  }

  async function deleteDraft(url, id) {
    return postJsonWithProgress(url, { action: 'deleteDraft', id });
  }

  /**
   * Collect all photos across lots and upload any not yet in Drive (high quality original)
   * Reports live overall percentage (0 - 100) via onProgress({ percent, label, detail })
   */
  async function uploadPhotosSequentially(url, lots, folderType, subFolderName, onProgress) {
    const queue = [];
    (lots || []).forEach((lot, lotIdx) => {
      (lot.photos || []).forEach((p, pIdx) => {
        const needsUpload = (folderType === 'archive' && !p.archivedDriveId && !p.driveFileId && p.dataUrl)
          || (folderType === 'draft' && !p.driveFileId && p.dataUrl);
        if (needsUpload) {
          queue.push({ lotIdx, pIdx, photo: p });
        }
      });
    });

    if (!queue.length) {
      if (onProgress) onProgress({ percent: 90, label: 'All photos already synced', detail: 'Saving record metadata...' });
      return { uploadedCount: 0, folderUrl: '' };
    }

    let lastFolderUrl = '';
    const total = queue.length;

    for (let i = 0; i < total; i++) {
      const item = queue[i];
      const p = item.photo;
      const base64 = p.dataUrl.includes(',') ? p.dataUrl.split(',')[1] : p.dataUrl;
      const sizeMB = ((base64.length * 0.75) / (1024 * 1024)).toFixed(2);
      const niceName = `Lot${item.lotIdx + 1}_${i + 1}_${p.name || 'photo.jpg'}`;

      const uploadOne = () => postJsonWithProgress(
        url,
        {
          action: 'uploadPhoto',
          folderType,
          subFolderName,
          fileName: niceName,
          mimeType: p.mimeType || 'image/jpeg',
          base64
        },
        (frac) => {
          const overall = Math.round(((i + frac) / total) * 92); // reserve 92->100% for metadata save
          if (onProgress) {
            onProgress({
              percent: Math.min(92, Math.max(1, overall)),
              label: `Uploading high-quality photo ${i + 1} of ${total} (${Math.round(frac * 100)}%)`,
              detail: `${niceName} (${sizeMB} MB)`
            });
          }
        }
      );

      let res;
      try {
        res = await uploadOne();
      } catch (firstErr) {
        // Single automatic retry on mobile network hiccup
        res = await uploadOne();
      }

      p.driveFileId = res.fileId;
      p.driveFileUrl = res.fileUrl;
      if (folderType === 'archive') p.archivedDriveId = res.fileId;
      if (res.folderUrl) lastFolderUrl = res.folderUrl;
    }

    return { uploadedCount: total, folderUrl: lastFolderUrl };
  }

  /**
   * Strip heavy local dataUrls from payload before writing to Google Sheets cell (50k char limit!)
   */
  function stripDataUrlsForSheet(data) {
    const clone = JSON.parse(JSON.stringify(data));
    if (Array.isArray(clone.lots)) {
      clone.lots.forEach((lot) => {
        if (Array.isArray(lot.photos)) {
          lot.photos = lot.photos.map((p) => ({
            id: p.id,
            name: p.name,
            mimeType: p.mimeType,
            size: p.size,
            driveFileId: p.driveFileId || '',
            driveFileUrl: p.driveFileUrl || '',
            archivedDriveId: p.archivedDriveId || ''
          }));
        }
      });
    }
    if (Array.isArray(clone.attachments)) {
      clone.attachments = clone.attachments.map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        size: a.size,
        driveFileId: a.driveFileId || ''
      }));
    }
    return clone;
  }

  async function saveDraftToCloud(url, draftObj, onProgress) {
    const subName = `${draftObj.template}_${draftObj.workOrder || draftObj.id}`;
    if (draftObj.payload && Array.isArray(draftObj.payload.lots)) {
      await uploadPhotosSequentially(url, draftObj.payload.lots, 'draft', subName, onProgress);
    }

    if (onProgress) {
      onProgress({ percent: 96, label: 'Saving draft to Google Sheet...', detail: draftObj.workOrder || draftObj.template });
    }

    const photoCount = (draftObj.payload && Array.isArray(draftObj.payload.lots))
      ? draftObj.payload.lots.reduce((sum, l) => sum + ((l.photos || []).length), 0)
      : 0;

    const cleanPayload = stripDataUrlsForSheet(draftObj.payload || {});
    const res = await postJsonWithProgress(url, {
      action: 'saveDraft',
      id: draftObj.id,
      template: draftObj.template,
      workOrder: draftObj.workOrder,
      product: draftObj.product,
      device: draftObj.device,
      photoCount,
      payload: cleanPayload
    });

    if (onProgress) onProgress({ percent: 100, label: 'Draft synced to cloud!', detail: 'Ready to open on any device.' });
    return res;
  }

  async function archiveReportToCloud(url, recordObj, onProgress) {
    const today = new Date().toISOString().slice(0, 10);
    const archiveFolderName = `${today}_${recordObj.template}_${recordObj.workOrder || 'Report'}`;
    let folderUrl = '';

    // 1. Upload any photos that haven't been uploaded yet directly into the archive folder
    const copyFileIds = [];
    if (recordObj.payload && Array.isArray(recordObj.payload.lots)) {
      const up = await uploadPhotosSequentially(url, recordObj.payload.lots, 'archive', archiveFolderName, onProgress);
      folderUrl = up.folderUrl || '';

      // Collect any previously uploaded draft photo IDs so Drive copies them permanently into the archive folder
      recordObj.payload.lots.forEach((l) => {
        (l.photos || []).forEach((p) => {
          if (p.driveFileId && !p.archivedDriveId) {
            copyFileIds.push(p.driveFileId);
          }
        });
      });
    }

    // 2. Upload any optional file attachments to the archive folder too
    const atts = (recordObj.payload && Array.isArray(recordObj.payload.attachments)) ? recordObj.payload.attachments : [];
    for (let i = 0; i < atts.length; i++) {
      const a = atts[i];
      if (!a.driveFileId && a.base64) {
        if (onProgress) {
          onProgress({
            percent: 93,
            label: `Archiving attachment ${i + 1} of ${atts.length}...`,
            detail: a.name
          });
        }
        const upAtt = await postJsonWithProgress(url, {
          action: 'uploadPhoto',
          folderType: 'archive',
          subFolderName: archiveFolderName,
          fileName: a.name,
          mimeType: a.mimeType || 'application/octet-stream',
          base64: a.base64
        });
        a.driveFileId = upAtt.fileId;
        if (upAtt.folderUrl) folderUrl = upAtt.folderUrl;
      }
    }

    if (onProgress) {
      onProgress({ percent: 96, label: 'Logging to History Sheet & Drive Archive...', detail: archiveFolderName });
    }

    const photoCount = (recordObj.payload && Array.isArray(recordObj.payload.lots))
      ? recordObj.payload.lots.reduce((sum, l) => sum + ((l.photos || []).length), 0)
      : 0;

    const cleanPayload = stripDataUrlsForSheet(recordObj.payload || {});
    const res = await postJsonWithProgress(url, {
      action: 'archiveHistory',
      id: recordObj.id || ('HIST-' + Date.now()),
      template: recordObj.template,
      workOrder: recordObj.workOrder,
      product: recordObj.product,
      subject: recordObj.subject,
      summary: recordObj.summary,
      photoCount,
      archiveFolderName,
      driveFolderUrl: folderUrl,
      copyFileIds,
      clearDraftId: recordObj.clearDraftId || '',
      payload: cleanPayload
    });

    if (onProgress) onProgress({ percent: 100, label: 'Archived to Google Drive & History!', detail: 'Saved permanently.' });
    return res;
  }

  /**
   * Download high-quality photos from Drive when loading a Draft or History item onto another device
   */
  async function hydratePhotosFromCloud(url, payload, onProgress) {
    if (!payload || !Array.isArray(payload.lots)) return payload;
    const targets = [];
    payload.lots.forEach((lot) => {
      (lot.photos || []).forEach((p) => {
        if (p.driveFileId && !p.dataUrl) {
          targets.push(p);
        }
      });
    });

    if (!targets.length) return payload;
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      const pct = Math.round(((i) / targets.length) * 100);
      if (onProgress) {
        onProgress({
          percent: Math.max(5, pct),
          label: `Loading high-quality photo ${i + 1} of ${targets.length} (${pct}%)`,
          detail: p.name || 'Downloading from Google Drive...'
        });
      }
      const res = await getJson(url, { action: 'getPhoto', fileId: p.driveFileId });
      p.mimeType = res.mimeType || p.mimeType || 'image/jpeg';
      p.size = res.size || p.size || 0;
      p.dataUrl = `data:${p.mimeType};base64,${res.base64}`;
    }
    if (onProgress) onProgress({ percent: 100, label: 'All photos loaded!', detail: `${targets.length} photo(s) ready.` });
    return payload;
  }

  return {
    ping,
    bootstrap,
    saveSettings,
    deleteDraft,
    saveDraftToCloud,
    archiveReportToCloud,
    hydratePhotosFromCloud
  };
})();
