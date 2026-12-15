# QC Notification Hub — Setup Guide

Everything you need is inside this folder:
- **Frontend Web App (PWA):** `index.html`, `manifest.json`, `sw.js`, `css/`, `js/`, `icons/`
- **Google Drive & Sheets Backend:** `google-apps-script/Code.gs`

---

## Step 1: Set Up Google Sheets + Google Drive Backend (5 Minutes)

1. Go to [Google Sheets](https://sheets.google.com) and create a **Blank Spreadsheet**.
   - Name it: `QC Notification Hub Database`.
2. In the top menu, click **Extensions → Apps Script**.
3. Delete any default code in `Code.gs`, then open `google-apps-script/Code.gs` from this ZIP, copy all of it, and paste it into the Apps Script editor.
4. Click the **Save** icon (💾) and name the project `QC Notification Hub Backend`.
5. In the toolbar dropdown next to **Run**, select **`setupWorkspace`** and click **Run**:
   - Click **Review permissions** → choose your Google account → click **Advanced** → click **Go to QC Notification Hub Backend (unsafe)** → click **Allow**.
   - This automatically creates the `Active_Drafts`, `History_Log`, and `Settings` tabs in your Sheet, plus the `QC_Notification_Hub` folder in your Google Drive.
6. Now click **Deploy → New deployment**:
   - Click the gear icon next to *Select type* → choose **Web app**.
   - Description: `v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Click **Deploy**, then **Copy the Web App URL** (ends with `/exec`).

---

## Step 2: Host on GitHub Pages (Free, Syncs Across All Devices)

1. Go to [GitHub](https://github.com) and sign in (or create a free account).
2. Click **+ → New repository**:
   - Name: `qc-notification-hub`
   - Visibility: **Public** (required for free GitHub Pages).
   - Click **Create repository**.
3. On the repository page, click **uploading an existing file**.
4. Unzip `qc-notification-hub.zip` on your computer, open the `qc-notification-hub` folder, and drag **all files and folders inside it** (`index.html`, `manifest.json`, `sw.js`, `css`, `js`, `icons`, `google-apps-script`, `SETUP-GUIDE.md`) into the GitHub upload box.
   - Make sure `index.html` is at the **root** of the repository (not inside an extra subfolder!).
   - Click **Commit changes**.
5. Go to **Settings → Pages** (left sidebar):
   - Under *Build and deployment → Branch*, select **`main`** and folder **`/ (root)`**, then click **Save**.
6. Wait ~1–2 minutes and refresh. GitHub will show your live URL:
   `https://<your-username>.github.io/qc-notification-hub/`

---

## Step 3: Connect the App to Google Drive

1. Open your GitHub Pages URL on your **laptop** (Edge/Chrome) and on your **phone**.
2. Click **⚙️ Settings** in the top bar.
3. Paste your Google Apps Script **Web App URL** (from Step 1) into **Google Apps Script Web App URL**.
4. Click **🔌 Test Connection** → confirm it shows your Sheet name.
5. Click **💾 Save & Sync Settings**.
6. Repeat Steps 2–3 once on your phone (paste the same Web App URL and click **⬇️ Pull Settings & Data from Cloud** so all your edited prefixes, actions, remarks, and recipients sync immediately!).

---

## Step 4: Install as a Mobile App

- **Android (Chrome or Edge):** Open your GitHub Pages URL → tap the green **📲 Install** button in the top bar (or browser menu `⋮` → **Install app**).
- **iPhone (Safari):** Open your GitHub Pages URL → tap the **Share** icon (`⬆️`) → **Add to Home Screen** → **Add**.

---

## Daily Workflow Tip (Phone → Laptop → Outlook Classic)

1. **On the production floor (Mobile App):** Open **Raw Material Rejection (Info)**, enter Work Order, Lot 1 & Lot 2 details, attach up to 12 high-quality photos, copy the **WhatsApp** message and send it immediately, then tap **☁️ Save Draft** (watch the `0%–100%` upload bar complete).
2. **At your desk (Work Laptop in Edge):** Open QC Hub → click **Continue** on the active draft banner → review the live Email Preview → click **📧 Open in Outlook (.eml)** → click the downloaded `.eml` file → Outlook Classic opens in Compose mode with all `To`, `CC`, `Subject`, Details Table, and inline Lot-wise Photo Table ready → insert your signature and click **Send**! (It also automatically archives the high-quality photos & log entry to Google Drive + `History_Log`!)
