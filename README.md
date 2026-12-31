# Myles CRM

A personal calendar, contact directory and checklist. Each active note is one task with optional details, due date, time and daily reset. Today and Calendar use Australia/Adelaide. Completing a daily item records a date. The following day it appears open without overwriting the stored completion.

## Development

Use Node 22 and run `npm ci`, `npm run lint`, `npm test` and `npm run build`. Serve the generated public directory and api handlers through Vercel. The build bundles the pinned browser SDK and checks the public key. Never put a server key in a public variable.

- `src/model.js` contains calendar and checklist rules. `src/data.js` pages through owner-scoped records and checks each write against the loaded revision.
- `src/app.js` connects screens, dialogs and the signed-in session. Views, editors, iCal processing and opt-in legacy import have separate modules.
- `scripts/test-database.mjs` runs a local PostgreSQL fixture with two accounts. The suite never needs live credentials.
- `api/` contains the Vercel routes. Obsolete Netlify handlers and the browser admin passcode editor have been retired. Legacy admin clients can POST a bearer-authenticated JSON object with type and data to /api/admin. The server assigns the owner.

## Database upgrade

`supabase/event-reminders.sql` is a **one-time upgrade** for this CRM's existing notes, contacts, events and inbox schema. It is not a new-project bootstrap. Apply once, transactionally, before deploying the new UI. Do not rerun it on an upgraded project. The original checklist snapshots remain in notes with legacy_snapshot set. The most recent snapshot of each list becomes individual active rows. The service-only CRM binding is derived from the single original owner. A multi-owner database needs a deliberate inbox binding before migration.

Return to Today on the original device and open Account to review any older browser-only imports. Only import records that belong to you. Original device records are retained. New records require an online save. Refresh before editing from another device. If a conflict is reported, copy any unsaved changes before refreshing. Calendar subscriptions contain private links and should be treated as sensitive.

## Configuration and operations

- Build with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Keep the allowed Supabase hostname in vercel.json consistent with the build. Set the production origin in the Supabase Auth redirect allowlist.
- Server handlers use SUPABASE_URL and SUPABASE_SERVICE_KEY. Optional integrations require CRM_ADMIN_TOKEN, BUDDY_INBOX_ACTION_TOKEN, BUDDY_INBOX_ALLOWED_TO, RESEND_API_KEY and the Resend signing secret RESEND_WEBHOOK_SECRET. The webhook rejects requests without signature verification. Keep service keys and integration secrets server-side.
- In-app alerts are displayed in Today. The optional email worker requires a protected scheduler, CRON_SECRET, Resend configuration and a verified sender. It is not enabled by this release. The queue covers the original event start only. Review pending jobs before enabling delivery. No browser receives a service token.
- In Supabase Auth, restrict registration for this personal workspace, use a unique password and enable leaked password protection if available. Keep backups and test restores in isolation.
- To roll back the interface, redeploy the prior Vercel build. Preserve the database and reconcile newer items before returning to old checklist writes. Old clients use a different checklist format.
