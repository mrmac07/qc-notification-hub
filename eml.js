window.QCEml = (function () {
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function nl2br(str) {
    return escHtml(str).replace(/\r?\n/g, '<br>');
  }

  function toUtf8Base64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function wrapBase64(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const lines = [];
    for (let i = 0; i < clean.length; i += 76) {
      lines.push(clean.slice(i, i + 76));
    }
    return lines.join('\r\n');
  }

  function encodeHeader(str) {
    const clean = String(str || '').replace(/[\r\n]+/g, ' ').trim();
    if (/^[\x20-\x7E]*$/.test(clean)) return clean;
    return '=?UTF-8?B?' + toUtf8Base64(clean) + '?=';
  }

  function formatDateDDMMYYYY(isoDate) {
    if (!isoDate) {
      const d = new Date();
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}.${mm}.${d.getFullYear()}`;
    }
    const parts = String(isoDate).split('-');
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    return isoDate;
  }

  function formatRecordList(items, prefix) {
    const list = (items || []).map((s) => String(s || '').trim()).filter(Boolean);
    if (!list.length) return prefix ? (prefix + 'XXXX') : '';
    const formatted = list.map((item) => {
      if (prefix && !item.toUpperCase().startsWith(prefix.toUpperCase())) {
        return prefix + item;
      }
      return item;
    });
    if (formatted.length === 1) return formatted[0];
    if (formatted.length === 2) return `${formatted[0]} & ${formatted[1]}`;
    return `${formatted.slice(0, -1).join(', ')} & ${formatted[formatted.length - 1]}`;
  }

  function getActiveLots(data) {
    const lots = (data.lots || []).filter((l) =>
      (l.lotNo && l.lotNo.trim()) ||
      (l.rawMaterial && l.rawMaterial.trim()) ||
      (Number(l.bags) > 0) ||
      (l.photos && l.photos.length > 0)
    );
    return lots.length ? lots : (data.lots || []).slice(0, 1);
  }

  function buildWorkOrderFull(wo, reg) {
    const a = String(wo || '').trim();
    const b = String(reg || '').trim();
    return [a, b].filter(Boolean).join(' ');
  }

  /**
   * Prepare photo for .eml embedding (high-quality 1920px JPEG or raw original)
   */
  function preparePhotoForEml(photo, qualityMode) {
    return new Promise((resolve) => {
      const dataUrl = photo.dataUrl || '';
      if (!dataUrl || qualityMode === 'original') {
        const mime = photo.mimeType || 'image/jpeg';
        const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        resolve({ base64: b64, mimeType: mime, name: photo.name || 'photo.jpg' });
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1920;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w <= maxDim && h <= maxDim && (photo.size || 0) < 1600000) {
            const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            resolve({ base64: b64, mimeType: photo.mimeType || 'image/jpeg', name: photo.name || 'photo.jpg' });
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const cw = Math.round(w * scale);
          const ch = Math.round(h * scale);
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          const outUrl = canvas.toDataURL('image/jpeg', 0.92);
          const outB64 = outUrl.split(',')[1];
          const safeBase = (photo.name || 'photo').replace(/\.[^.]+$/, '');
          resolve({ base64: outB64, mimeType: 'image/jpeg', name: safeBase + '.jpg' });
        } catch (err) {
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          resolve({ base64: b64, mimeType: photo.mimeType || 'image/jpeg', name: photo.name || 'photo.jpg' });
        }
      };
      img.onerror = () => {
        const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        resolve({ base64: b64, mimeType: photo.mimeType || 'image/jpeg', name: photo.name || 'photo.jpg' });
      };
      img.src = dataUrl;
    });
  }

  /**
   * Build subject, preview HTML, EML HTML (with cid: refs), inline photo descriptors, and summary
   */
  function composeEmail(templateId, data, settings) {
    const rec = (settings.recipients && settings.recipients[templateId]) || { to: '', cc: '' };
    const to = (data.toOverride != null && data.toOverride !== '') ? data.toOverride : rec.to;
    const cc = (data.ccOverride != null && data.ccOverride !== '') ? data.ccOverride : rec.cc;

    let subject = '';
    let previewBodyHtml = '';
    let emlBodyHtml = '';
    let summary = '';
    let woLabel = '';
    let productLabel = '';
    const inlinePhotos = []; // { cid, photo }

    const fontWrap = (inner) =>
      `<div style="font-family:Calibri, Arial, sans-serif; font-size:11pt; color:#111827; line-height:1.5;">${inner}</div>`;

    if (templateId === 'pfo') {
      const recStr = formatRecordList(data.records, settings.prefixes.pfo);
      subject = recStr;
      woLabel = recStr;
      productLabel = 'Flush Out Record';
      const intro = (data.bodyIntro || `Please find Enclosed Flush Out Record for ${recStr}.`).replace(/\{RECORDS\}/g, recStr);
      const remarks = String(data.remarks || '').trim();
      summary = remarks || intro;

      const inner = `
        <p style="margin:0 0 14px 0;">Dear Warehouse Team,</p>
        <p style="margin:0 0 14px 0;">${nl2br(intro)}</p>
        ${remarks ? `<p style="margin:0 0 14px 0;"><strong>Remarks:</strong> ${nl2br(remarks)}</p>` : ''}
        <p style="margin:18px 0 0 0;">Thank you,</p>
      `;
      previewBodyHtml = fontWrap(inner);
      emlBodyHtml = previewBodyHtml;
    } else if (templateId === 'pco') {
      const recStr = formatRecordList(data.records, settings.prefixes.pco);
      subject = recStr;
      woLabel = recStr;
      productLabel = 'Change Over Record';
      const intro = (data.bodyIntro || `Please find attached changeover record for ${recStr}.`).replace(/\{RECORDS\}/g, recStr);
      const remarks = String(data.remarks || '').trim();
      summary = remarks || intro;

      const inner = `
        <p style="margin:0 0 14px 0;">Dear Warehouse Team,</p>
        <p style="margin:0 0 14px 0;">${nl2br(intro)}</p>
        ${remarks ? `<p style="margin:0 0 14px 0;"><strong>Remarks:</strong> ${nl2br(remarks)}</p>` : ''}
        <p style="margin:18px 0 0 0;">Thank You,</p>
      `;
      previewBodyHtml = fontWrap(inner);
      emlBodyHtml = previewBodyHtml;
    } else if (templateId === 'balance') {
      const wo = String(data.workOrder || '').trim();
      const prod = String(data.product || '').trim();
      subject = `Production Balance Record  Work Order: ${wo} Finished Product: ${prod}`.trim();
      woLabel = wo;
      productLabel = prod;
      const remarks = String(data.remarks || '').trim();
      const intro = (data.bodyIntro || `Please find the attached production balance record for Work Order ${wo} ${prod}.`)
        .replace(/\{WO\}/g, wo)
        .replace(/\{PRODUCT\}/g, prod);
      summary = remarks || prod;

      const inner = `
        <p style="margin:0 0 14px 0;">Dear Warehouse team,</p>
        <p style="margin:0 0 14px 0;">${nl2br(intro)}</p>
        ${remarks ? `<p style="margin:0 0 14px 0;"><strong>Remarks:</strong> ${nl2br(remarks)}</p>` : ''}
        <p style="margin:18px 0 0 0;">Thank You,</p>
      `;
      previewBodyHtml = fontWrap(inner);
      emlBodyHtml = previewBodyHtml;
    } else if (templateId === 'rm_form') {
      const wo = String(data.workOrder || '').trim();
      const reg = String(data.regBatch || '').trim();
      const woFull = buildWorkOrderFull(wo, reg);
      const prod = String(data.product || '').trim();
      subject = `Raw Material Rejection Record ${woFull} ${prod}`.replace(/\s+/g, ' ').trim();
      woLabel = woFull;
      productLabel = prod;
      const remarks = String(data.remarks || '').trim();
      const intro = (data.bodyIntro || `Please find Enclosed Rejected Raw material record for W/O: ${wo}.`)
        .replace(/\{WO\}/g, wo)
        .replace(/\{WO_FULL\}/g, woFull)
        .replace(/\{PRODUCT\}/g, prod);
      summary = remarks || prod;

      const inner = `
        <p style="margin:0 0 14px 0;">Dear Warehouse Team,</p>
        <p style="margin:0 0 14px 0;">${nl2br(intro)}</p>
        ${remarks ? `<p style="margin:0 0 14px 0;"><strong>Remarks:</strong> ${nl2br(remarks)}</p>` : ''}
        <p style="margin:18px 0 0 0;">Thank You,</p>
      `;
      previewBodyHtml = fontWrap(inner);
      emlBodyHtml = previewBodyHtml;
    } else if (templateId === 'fg_form') {
      const wo = String(data.workOrder || '').trim();
      const reg = String(data.regBatch || '').trim();
      const woFull = buildWorkOrderFull(wo, reg);
      const prod = String(data.product || '').trim();
      subject = `FINISHED GOODS REJECTION RECORD: ${woFull} ${prod}`.replace(/\s+/g, ' ').trim();
      woLabel = woFull;
      productLabel = prod;
      const remarks = String(data.remarks || '').trim();
      const intro = (data.bodyIntro || `Please find Enclosed Rejected Finished Product record for W/O: ${wo}.`)
        .replace(/\{WO\}/g, wo)
        .replace(/\{WO_FULL\}/g, woFull)
        .replace(/\{PRODUCT\}/g, prod);
      summary = remarks || prod;

      const inner = `
        <p style="margin:0 0 14px 0;">Dear Warehouse Team,</p>
        <p style="margin:0 0 14px 0;">${nl2br(intro)}</p>
        ${remarks ? `<p style="margin:0 0 14px 0;"><strong>Remarks:</strong> ${nl2br(remarks)}</p>` : ''}
        <p style="margin:18px 0 0 0;">Thank You,</p>
      `;
      previewBodyHtml = fontWrap(inner);
      emlBodyHtml = previewBodyHtml;
    } else if (templateId === 'rm_info') {
      const wo = String(data.workOrder || '').trim();
      const reg = String(data.regBatch || '').trim();
      const woFull = buildWorkOrderFull(wo, reg);
      const prod = String(data.product || '').trim();
      const shift = data.shift || 'DAY SHIFT';
      const dateStr = formatDateDDMMYYYY(data.date);
      subject = `Raw material Rejection ${woFull} (${shift} - ${dateStr})`.replace(/\s+/g, ' ').trim();
      woLabel = woFull;
      productLabel = prod;

      const activeLots = getActiveLots(data);
      const totalBags = activeLots.reduce((acc, l) => acc + (Number(l.bags) || 0), 0);
      const bagLabel = totalBags === 1 ? '1 bag was' : `${totalBags || 0} bags were`;
      const reason = String(data.reason || '').trim();
      const timing = String(data.timing || '').trim();
      const status = String(data.status || 'UNFIT').trim();
      const location = String(data.location || settings.defaults.location || '5 PIONEER').trim();

      summary = `${totalBags} bag(s) - ${reason || 'Rejection notice'}`;

      // Raw Material & Lot number lines
      const lotTextLines = activeLots.map((l, idx) => {
        const prefix = activeLots.length > 1 ? `Lot ${idx + 1}: ` : '';
        const lotPart = String(l.lotNo || '').trim();
        const rmPart = String(l.rawMaterial || '').trim();
        const combined = [lotPart, rmPart].filter(Boolean).join(' – ');
        return escHtml(prefix + (combined || '-'));
      }).join('<br>');

      // Weight lines
      const weightLines = activeLots.map((l) => {
        const b = Number(l.bags) || 0;
        const w = Number(l.bagWeight) || Number(settings.defaults.bagWeight) || 25;
        return `${b} x ${w} KGS`;
      });
      const weightDisplay = activeLots.length > 1
        ? `${weightLines.join(' + ')} (Total: ${totalBags} bags)`
        : (weightLines[0] || '0 x 25 KGS');

      // Accounts Claim block
      let claimHtml = '';
      if (data.accountsClaim && data.accountsClaim.enabled) {
        const claimLot = String(data.accountsClaim.lotNo || (activeLots[0] && activeLots[0].lotNo) || '').trim();
        const claimBags = Number(data.accountsClaim.bags) || 1;
        const claimBagWord = claimBags === 1 ? '1 Bag' : `${claimBags} Bags`;
        const claimNote = String(data.accountsClaim.note || 'damaged during handling by warehouse').trim();
        claimHtml = `
          <p style="margin:14px 0 6px 0;"><strong>Dear Accounts team,</strong></p>
          <p style="margin:0 0 6px 0;">Kindly claim from warehouse team for the damaged bag during handling:</p>
          <ul style="margin:0 0 14px 20px; padding:0;">
            <li><strong>Lot No.:</strong> ${escHtml(claimLot)} &ndash; ${escHtml(claimBagWord)} (${escHtml(claimNote)})</li>
          </ul>
        `;
      }

      // Details table (Outlook Classic safe HTML)
      const tdLabel = 'style="border:1px solid #94a3b8; padding:7px 10px; background:#f1f5f9; font-weight:bold; width:240px; vertical-align:top;"';
      const tdVal = 'style="border:1px solid #94a3b8; padding:7px 10px; background:#ffffff; vertical-align:top;"';

      const detailsTable = `
        <table border="1" cellpadding="7" cellspacing="0" width="100%" style="border-collapse:collapse; max-width:740px; font-family:Calibri, Arial, sans-serif; font-size:11pt; margin:10px 0 18px 0;">
          <tr><td ${tdLabel}>W/O</td><td ${tdVal}>${escHtml(woFull || '-')}</td></tr>
          <tr><td ${tdLabel}>Product Name</td><td ${tdVal}>${escHtml(prod || '-')}</td></tr>
          <tr><td ${tdLabel}>Raw Material &amp; Lot number</td><td ${tdVal}>${lotTextLines}</td></tr>
          <tr><td ${tdLabel}>Weight</td><td ${tdVal}>${escHtml(weightDisplay)}</td></tr>
          <tr><td ${tdLabel}>Replacement Expected Timing<br><span style="font-weight:normal; font-size:9.5pt;">(As Per Production Team)</span></td><td ${tdVal}>${escHtml(timing || '-')}</td></tr>
          <tr><td ${tdLabel}>STATUS</td><td ${tdVal}><strong>${escHtml(status)}</strong></td></tr>
          <tr><td ${tdLabel}>LOCATION</td><td ${tdVal}>${escHtml(location)}</td></tr>
          <tr><td ${tdLabel}>Rejected Reason</td><td ${tdVal}>${escHtml((reason || '-').toUpperCase())}</td></tr>
        </table>
      `;

      // Photos table per lot (for Preview using dataUrl, for EML using cid:)
      let photoCounter = 0;
      const buildPhotoTable = (useCid) => {
        const lotsWithPhotos = activeLots.filter((l) => (l.photos && l.photos.length > 0) || (l.lotNo && l.lotNo.trim()));
        const totalPhotoCount = activeLots.reduce((acc, l) => acc + ((l.photos || []).length), 0);
        if (!totalPhotoCount) return '';

        const rows = lotsWithPhotos.map((lot, idx) => {
          const photos = lot.photos || [];
          const b = Number(lot.bags) || 0;
          const w = Number(lot.bagWeight) || Number(settings.defaults.bagWeight) || 25;
          const lotInfoHtml = `
            <div style="font-weight:bold; color:#0b1e36; margin-bottom:4px;">Lot ${idx + 1}: ${escHtml(lot.lotNo || 'N/A')}</div>
            <div style="font-size:10pt; color:#334155; margin-bottom:4px;">${escHtml(lot.rawMaterial || '')}</div>
            <div style="font-size:9.5pt; color:#475569;"><strong>Qty:</strong> ${b} x ${w} Kgs</div>
            <div style="font-size:9pt; color:#64748b; margin-top:4px;">(${photos.length} photo${photos.length === 1 ? '' : 's'})</div>
          `;

          if (!photos.length) {
            return `
              <tr>
                <td style="border:1px solid #94a3b8; padding:10px; width:210px; vertical-align:top; background:#f8fafc;">${lotInfoHtml}</td>
                <td style="border:1px solid #94a3b8; padding:10px; vertical-align:top; color:#64748b; font-style:italic;">No photos attached for this lot.</td>
              </tr>
            `;
          }

          // Arrange 2 photos per row in nested borderless table for bulletproof Outlook Classic rendering
          const imgRows = [];
          for (let i = 0; i < photos.length; i += 2) {
            const pair = photos.slice(i, i + 2);
            const cells = pair.map((p) => {
              let src = p.dataUrl || '';
              if (useCid) {
                photoCounter += 1;
                const cid = `lot${idx + 1}_img${photoCounter}@qchub`;
                inlinePhotos.push({ cid, photo: p });
                src = `cid:${cid}`;
              }
              return `<td style="padding:4px; vertical-align:top; border:none;">
                <img src="${src}" width="230" alt="${escHtml(p.name || 'Rejection Photo')}" style="width:230px; max-width:230px; height:auto; display:block; border:1px solid #cbd5e1;">
              </td>`;
            }).join('');
            imgRows.push(`<tr>${cells}${pair.length === 1 ? '<td style="border:none;"></td>' : ''}</tr>`);
          }

          return `
            <tr>
              <td style="border:1px solid #94a3b8; padding:10px; width:210px; vertical-align:top; background:#f8fafc;">${lotInfoHtml}</td>
              <td style="border:1px solid #94a3b8; padding:6px; vertical-align:top; background:#ffffff;">
                <table border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                  ${imgRows.join('')}
                </table>
              </td>
            </tr>
          `;
        }).join('');

        return `
          <p style="margin:16px 0 8px 0; font-weight:bold; text-decoration:underline;">PHOTOS FOR REFERENCE:</p>
          <table border="1" cellpadding="6" cellspacing="0" width="100%" style="border-collapse:collapse; max-width:740px; font-family:Calibri, Arial, sans-serif; font-size:10.5pt;">
            <tr>
              <th style="border:1px solid #94a3b8; padding:8px 10px; background:#0b1e36; color:#ffffff; text-align:left; width:210px;">Lot Details</th>
              <th style="border:1px solid #94a3b8; padding:8px 10px; background:#0b1e36; color:#ffffff; text-align:left;">Reference Photos</th>
            </tr>
            ${rows}
          </table>
        `;
      };

      const topBlock = `
        <p style="margin:0 0 12px 0;">Dear Sirs and Ms Priya,</p>
        <p style="margin:0 0 12px 0;">Please be informed that, ${escHtml(bagLabel)} rejected due to ${escHtml(reason || '[reason]')}.</p>
        ${claimHtml}
        <p style="margin:12px 0 8px 0;">The details and photos are below for your reference.</p>
        ${detailsTable}
      `;
      const endBlock = `<p style="margin:18px 0 0 0;">Thank You,</p>`;

      previewBodyHtml = fontWrap(topBlock + buildPhotoTable(false) + endBlock);
      emlBodyHtml = fontWrap(topBlock + buildPhotoTable(true) + endBlock);
    }

    return {
      to,
      cc,
      subject,
      previewBodyHtml,
      emlBodyHtml,
      inlinePhotos,
      summary,
      workOrder: woLabel,
      product: productLabel
    };
  }

  /**
   * Build exact WhatsApp text for Raw Material Rejection Info (Option 1 multi-lot layout)
   */
  function buildWhatsAppText(data, settings) {
    const woFull = buildWorkOrderFull(data.workOrder, data.regBatch);
    const activeLots = getActiveLots(data);

    const lotNos = activeLots.map((l) => String(l.lotNo || '').trim()).filter(Boolean);
    const rawMats = [];
    activeLots.forEach((l) => {
      const rm = String(l.rawMaterial || '').trim();
      if (rm && !rawMats.includes(rm)) rawMats.push(rm);
    });
    const qtys = activeLots
      .filter((l) => Number(l.bags) > 0 || activeLots.length === 1)
      .map((l) => `${Number(l.bags) || 0} x ${Number(l.bagWeight) || Number(settings.defaults.bagWeight) || 25} Kgs`);

    const lines = [
      '*Dear Sirs & Ms. Priya,*',
      '',
      '*REJECTION INFORMATION*',
      '',
      `*Product:* ${String(data.product || '').trim()}`,
      `*W/O:* ${woFull}`,
      `*Lot No.:* ${lotNos.join(' / ')}`,
      `*Raw Material:* ${rawMats.join(' / ')}`,
      `*Quantity:* ${qtys.join(' + ')}`,
      `*Reason:* ${String(data.reason || '').trim()}`,
      `*Action:* ${String(data.waAction || '').trim()}`
    ];

    if (data.accountsClaim && data.accountsClaim.enabled) {
      const claimLot = String(data.accountsClaim.lotNo || lotNos[0] || '').trim();
      const claimBags = Number(data.accountsClaim.bags) || 1;
      const claimNote = String(data.accountsClaim.note || 'damaged during handling by warehouse').trim();
      lines.push(`*Warehouse Claim:* Lot ${claimLot} – ${claimBags} Bag${claimBags === 1 ? '' : 's'} (${claimNote})`);
    }

    return lines.join('\n');
  }

  /**
   * Build downloadable RFC 2822 .eml string with X-Unsent: 1 for Outlook Classic
   */
  async function buildEmlBlob(templateId, data, settings) {
    const composed = composeEmail(templateId, data, settings);
    const attachments = Array.isArray(data.attachments) ? data.attachments : [];
    const hasInline = composed.inlinePhotos.length > 0;
    const hasAttach = attachments.length > 0;

    const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0; padding:12px;">${composed.emlBodyHtml}</body></html>`;
    const htmlBase64 = wrapBase64(toUtf8Base64(fullHtml));

    const headers = [
      'X-Unsent: 1',
      'MIME-Version: 1.0',
      `Date: ${new Date().toUTCString()}`,
      `To: ${String(composed.to || '').replace(/[\r\n]+/g, ' ').trim()}`,
      composed.cc ? `Cc: ${String(composed.cc || '').replace(/[\r\n]+/g, ' ').trim()}` : null,
      `Subject: ${encodeHeader(composed.subject)}`
    ].filter(Boolean);

    const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const mixBoundary = `----=_QC_MIX_${rand}`;
    const relBoundary = `----=_QC_REL_${rand}`;

    const buildRelatedParts = async () => {
      const parts = [];
      parts.push([
        `--${relBoundary}`,
        'Content-Type: text/html; charset="utf-8"',
        'Content-Transfer-Encoding: base64',
        '',
        htmlBase64
      ].join('\r\n'));

      for (const item of composed.inlinePhotos) {
        const prepared = await preparePhotoForEml(item.photo, settings.emailPhotoQuality || 'high');
        const safeName = String(prepared.name || 'photo.jpg').replace(/["\r\n]/g, '');
        parts.push([
          `--${relBoundary}`,
          `Content-Type: ${prepared.mimeType}; name="${safeName}"`,
          'Content-Transfer-Encoding: base64',
          `Content-ID: <${item.cid}>`,
          `Content-Disposition: inline; filename="${safeName}"`,
          '',
          wrapBase64(prepared.base64)
        ].join('\r\n'));
      }
      parts.push(`--${relBoundary}--`);
      return parts.join('\r\n');
    };

    let bodyStr = '';
    if (!hasInline && !hasAttach) {
      headers.push('Content-Type: text/html; charset="utf-8"');
      headers.push('Content-Transfer-Encoding: base64');
      bodyStr = htmlBase64;
    } else if (hasInline && !hasAttach) {
      headers.push(`Content-Type: multipart/related; boundary="${relBoundary}"`);
      bodyStr = await buildRelatedParts();
    } else {
      headers.push(`Content-Type: multipart/mixed; boundary="${mixBoundary}"`);
      const mixParts = [];
      if (hasInline) {
        mixParts.push([
          `--${mixBoundary}`,
          `Content-Type: multipart/related; boundary="${relBoundary}"`,
          '',
          await buildRelatedParts()
        ].join('\r\n'));
      } else {
        mixParts.push([
          `--${mixBoundary}`,
          'Content-Type: text/html; charset="utf-8"',
          'Content-Transfer-Encoding: base64',
          '',
          htmlBase64
        ].join('\r\n'));
      }

      for (const att of attachments) {
        const safeName = String(att.name || 'attachment.bin').replace(/["\r\n]/g, '');
        const b64 = att.base64 || (att.dataUrl && att.dataUrl.includes(',') ? att.dataUrl.split(',')[1] : '');
        mixParts.push([
          `--${mixBoundary}`,
          `Content-Type: ${att.mimeType || 'application/octet-stream'}; name="${safeName}"`,
          'Content-Transfer-Encoding: base64',
          `Content-Disposition: attachment; filename="${safeName}"`,
          '',
          wrapBase64(b64)
        ].join('\r\n'));
      }
      mixParts.push(`--${mixBoundary}--`);
      bodyStr = mixParts.join('\r\n');
    }

    const emlText = headers.join('\r\n') + '\r\n\r\n' + bodyStr + '\r\n';
    const blob = new Blob([emlText], { type: 'message/rfc822' });
    const safeFilename = (composed.subject || templateId)
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) + '.eml';

    return { blob, filename: safeFilename, composed };
  }

  return {
    escHtml,
    formatDateDDMMYYYY,
    formatRecordList,
    composeEmail,
    buildWhatsAppText,
    buildEmlBlob
  };
})();
