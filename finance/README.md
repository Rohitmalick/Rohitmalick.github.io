# My Finance PWA — Android-friendly Google Sheets tracker

This is a separate installable Progressive Web App at `/finance/`. It does **not** replace the original tracker at the root of the GitHub Pages site.

## Before opening the PWA: authorize Google Sheets

The PWA reads and writes the existing spreadsheet directly through the Google Sheets API. It therefore needs a browser OAuth Client ID. The Client ID is public; **do not enter or publish a client secret**.

### Recommended setup for one-person use

Google now offers a **Personal mode** for apps intended only for the Google Account that creates them. It avoids the External-app test-user and app-verification process. This mode is restricted to the creator's account. See Google's current guidance: https://support.google.com/cloud/answer/15544987

1. Open Google Cloud Console: https://console.cloud.google.com/
2. Create or select a Google Cloud project for My Finance.
3. Open **APIs & Services → Library**, search for **Google Sheets API**, and click **Enable**.
4. Open **Google Auth Platform**. If the new project offers **Personal mode / Quick setup for personal use**, choose that because this tracker is only for your own account. Finish the personal setup.
5. Open **Google Auth Platform → Clients** and create an OAuth 2.0 Client ID:
   - Application type: **Web application**
   - Name: **My Finance PWA**
   - Authorized JavaScript origins: `https://rohitmalick.github.io`
   - Do not add `/finance/` to the origin. Origins contain only scheme + hostname.
6. Copy the OAuth Client ID. It ends with `.apps.googleusercontent.com`. Keep the Client ID for the PWA settings. No client secret is used by this browser app.
7. If Personal mode is not offered, use **External → Testing**, then add the exact Google Account that owns the spreadsheet under **Test users**. Do not publish the app to production for personal use. Google documents this flow here: https://developers.google.com/workspace/guides/configure-oauth-consent

Google's web OAuth setup instructions: https://developers.google.com/workspace/sheets/api/quickstart/js

## Connect the app

1. Open `https://rohitmalick.github.io/finance/`.
2. Under **Connect your Google Spreadsheet**, enter the OAuth Client ID you created.
3. Paste the URL (or ID) of your existing **My Personal Finance Tracker** spreadsheet.
4. Tap **Save settings**.
5. Tap **Connect Google** and choose the Google account that owns the spreadsheet.
6. Review the permission request and allow spreadsheet access.
7. When connected, the sync status changes to **Synced with Google Sheets**.

The Client ID and spreadsheet ID are stored in this browser's local storage. The short-lived access token is stored only in session storage and expires; tap **Connect Google** again when asked to reconnect. The app never asks for your Google password and does not require a client secret.

## Spreadsheet tabs and columns

Expected tabs:
- Dashboard
- Income
- Expenses
- Savings
- Fast Add
- Credit Cards (created automatically by the PWA)
- Card Bills (created automatically by the PWA)

Income and Savings use:
`id, source, category, date, day, month, amount, currentValue, notes, updatedAt, deleted, origin`

Expenses keeps those original columns and adds:
`Payment Method, Credit Card ID, Installment No.`

Fast Add uses:
`id, name, category, amount, enabled, updatedAt`

Credit Cards stores card purchases and EMI plans. Card Bills stores statement-cycle totals and bill-payment records. The PWA creates these two tabs and their headings on first sync. It also adds the three credit-card link columns at the end of Expenses without replacing existing records.

### Credit card statement rule
- Statement cycle: 17th of the previous month through the 16th of the statement month.
- Statement is treated as generated on the 16th (within the 15th–16th window).
- Payment window: 1st–4th of the following month.
- Example: purchases dated 17 March–16 April belong to the April statement, generated around 16 April, and due for payment between 1–4 May.
- One-time card purchases are linked to Expenses on the purchase date. EMI charges are linked to Expenses on their scheduled monthly EMI date when the user posts them.
- Recording the statement amount and bill payment in Card Bills is a settlement record only; it does not create another expense, preventing double-counting.

The Savings area combines bank savings and investments (SIP, mutual funds, stocks, FD/RD, gold, crypto, goals). There is no separate Investments tab.

## Synchronization

- App changes are written to the correct tab immediately.
- The app reads the spreadsheet every 30 seconds while it is visible, so edits in Google Sheets appear in the app on the next refresh.
- Keep the existing Apps Script `handleTrackerSheetEdit` trigger enabled. It adds IDs and update timestamps when users edit ledger rows directly in Sheets.
- App deletes are soft deletes (`deleted = TRUE`) so records remain auditable.
- IDs help avoid duplicate rows. If the same transaction was changed in Sheets after it was loaded in the app, the PWA warns before overwriting the newer spreadsheet edit.

## Android installation

1. Open `https://rohitmalick.github.io/finance/` in Chrome on Android.
2. Connect Google and verify the dashboard loads and shows **Synced with Google Sheets**.
3. Use Chrome's **Install app** option when available. If Chrome only offers **Add to Home screen**, choose that.
4. Open the new My Finance icon.

The PWA shell is cached for offline loading; live transaction viewing and edits still require an internet connection and a valid Google access token.

## Privacy and security

- Your financial data remains in the Google spreadsheet in your Google account.
- The browser app stores a public OAuth Client ID and spreadsheet ID locally; access tokens are short-lived.
- Do not share your spreadsheet URL or OAuth access tokens publicly.
- The app is a personal tracker, not a financial institution or investment service.

## Bank statement import formats

The Import Bank Statement control accepts:
- CSV (`.csv`)
- Excel (`.xlsx`, `.xls`)
- Text-based/searchable PDF (`.pdf`)

The selected file is read locally in the browser. Excel files are parsed with SheetJS Community Edition and PDFs with Mozilla PDF.js. Image-only/scanned PDFs without selectable text are not OCR-processed; export those statements as CSV/Excel or convert them to searchable PDFs before importing. The import preview asks for confirmation before appending rows to Income / Expenses. Statements should contain recognizable date and description/narration plus debit/credit or amount columns.
