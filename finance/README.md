# My Finance PWA — GitHub Pages front end

This is a mobile-installable PWA front end for the existing Personal Finance Tracker Google spreadsheet. It adds the interface under `/finance/` without replacing the existing site at `/`.

## Google setup required before first use

1. In Google Cloud Console, select or create a project.
2. Enable **Google Sheets API**.
3. Configure Google Auth Platform / OAuth consent screen. For personal testing, add the Google account that owns the spreadsheet as a test user if the consent screen is in Testing.
4. Create an OAuth 2.0 Client ID with application type **Web application**.
5. Add this exact Authorized JavaScript origin: `https://rohitmalick.github.io` (origins do not include `/finance/` paths).
6. Copy the OAuth Client ID. Do not create or share a client secret for this browser app.
7. In the PWA Settings, enter the OAuth Client ID and the URL or ID of the existing `My Personal Finance Tracker` spreadsheet, then tap Connect Google and authorize the spreadsheet scope.

The app calls Google Sheets API directly from the browser using Google Identity Services. It stores only the public OAuth client ID and spreadsheet ID in local browser storage. Access tokens are kept in session storage and expire; use **Connect Google** again when Google asks you to reconnect. The OAuth client ID is not a secret. Never place a client secret, password, or service-account key in this repository.

## Sheets expected

- Dashboard
- Income
- Expenses
- Savings
- Fast Add

The Income, Expenses and Savings tabs use the headers created by the existing Apps Script initializer:
`id, source, category, date, day, month, amount, currentValue, notes, updatedAt, deleted, origin`

Fast Add uses:
`id, name, category, amount, enabled, updatedAt`

The PWA refreshes data every 30 seconds while visible. It can add, edit, and soft-delete rows; direct spreadsheet edits are read on the next refresh. Keep the existing Apps Script edit trigger enabled so manually added rows get an ID and update timestamp.

## Publish

Commit the `finance/` folder contents to the `main` branch of `Rohitmalick/Rohitmalick.github.io`. GitHub Pages will serve it at:
`https://rohitmalick.github.io/finance/`

Open the URL in Chrome on Android, connect Google, then use Chrome's install option. The manifest and service worker make this a PWA, unlike the Apps Script `/exec` endpoint itself.