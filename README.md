# todo — a little room to think

A blank writing space for GitHub Pages, with extracted tasks on the right and a collapsed coursework drawer in the bottom-right corner. Enter sends a thought to Gemini; Shift+Enter adds a line. Shift+Tab switches between writing and small inspirations without losing your draft. Canvas and PrairieLearn provide coursework automatically through the companion. PDFs live on a reference shelf and can be attached to assignments. There are no browser models or model downloads in the current app.

## Run the website

Run `python3 -m http.server 8765` and visit `http://localhost:8765`. The static files also work on GitHub Pages, including a project subpath. Open over HTTP(S), not `file://` (ES modules need a server).

Everything is stored on this browser/device in IndexedDB. Completing an item is local; it never submits work or modifies your LMS. Importing again updates assignments while preserving local completion and deadline corrections. Imported items absent from a later collection are retained. Settings can export coursework and notes as JSON; **PDF binaries are not included**. Clearing browser storage removes local data. The old app is still available at `classic.html`. Existing living-note content is copied into the notebook on first launch; original note records and classic tasks remain in the database.

## Canvas and PrairieLearn companion

The `extension/` folder is a Manifest V3 Chrome/Brave extension. A downloadable copy is included in `coursework-companion.zip`.

1. Visit `chrome://extensions` or `brave://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/` (unzip first if downloaded).
2. Keep your usual Canvas and PrairieLearn sessions signed in. The extension discovers enrolled PrairieLearn courses and fetches their assessments automatically.
3. Open todo. Coursework appears in the bottom-right drawer without a Collect, Send, or import step. If you installed the earlier companion, replace it with this version and reload the website.

The companion checks on installation, browser startup, opening todo, and every 30 minutes while the browser is running. Ordinary refreshes are debounced for five minutes. Visiting a supported LMS triggers a faster retry. Expired campus sessions still require your normal sign-in; the drawer shows which source needs it. Failed sources keep their last saved assignments.

Permissions are limited to storage, scheduled alarms, an offscreen HTML parser, the listed campus hosts, and a bridge on this project's GitHub Pages URL/local development pages. Session cookies stay inside the browser's normal requests: no passwords, cookies, or LMS access tokens are copied to todo or Gemini. The bridge delivers assignment data automatically to `https://coderustypro.github.io/Todo/` (also lowercase `/todo/`) and marked local preview pages. Update the manifest and `sync.mjs` if moving the website to another host.

### Coverage and limitations

- **Canvas:** Reads the signed-in user's paginated `/api/v1/planner/items` endpoint, from 30 days ago to 180 days ahead. Assignments, quizzes, discussions, and sub-assignments are included. Uses `due_at` rather than planner display dates. Undated items and content outside that window may be missing. Supports `canvas.illinois.edu` and `illinois.instructure.com`.
- **PrairieLearn:** Discovers courses from the signed-in student home page, then reads each course's assessment table and its embedded access-details popovers. A single 100%-credit window with an explicit CST/CDT/UTC/GMT end date supplies a full-credit deadline. Other schedules retain their original credit/deadline wording and stay undated for review. No guessed year, timezone, or completion from a score. Click an assignment's date to correct it after checking the source. Courses with unusual credit rules require review. Supports `us.prairielearn.com` and `us.prairielearn.org`. The adapter follows current public source markup; changes to that markup can require updates.
- Real signed-in campus imports need validation with your account. No campus credentials were available during development. Browser fixture checks cover the current source-derived markup and API pagination.

Research references:

- [Canvas Planner API](https://documentation.instructure.com/doc/api/planner.html)
- [PrairieLearn instructor API](https://docs.prairielearn.com/en/latest/api/)
- [PrairieLearn student assessment page source](https://github.com/PrairieLearn/PrairieLearn/blob/master/apps/prairielearn/src/pages/studentAssessments/studentAssessments.html.tsx)
- [PrairieLearn access details source](https://github.com/PrairieLearn/PrairieLearn/blob/master/apps/prairielearn/src/components/StudentAccessPopovers.tsx)
- [Chrome extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)

## Public Gemini backend

The frontend is published at https://shahdev.me/Todo/ (GitHub Pages), with HTTPS enforced. The backend is https://todo-gemini-jade.vercel.app and is preset in the app. No account, shared passphrase, or user API key is required.

Gemini uses `gemini-3.5-flash-lite`. Only explicitly submitted thoughts and requested PDF summaries are sent to Google through the backend. Automatic coursework sync remains in the browser. Gemini's applicable data terms depend on the API project's billing tier; consult Google's terms before submitting sensitive material.

Production safeguards:

- Vercel firewall rule **AI request limit**: POST `/api/organize`, 10 requests per 60-second fixed window per IP. This lives in Vercel, not process memory. Users on the same campus network may share this allowance.
- Required, exact allowed origins and JSON content type; input validation, 4,000-character notes, 2 MB PDFs, 2,048 output tokens, 45-second upstream timeout, and strict output validation (maximum 20 tasks).
- No automatic retries. Rate limits preserve the thought and impose a 60-second client cooldown before manual retry. Existing notes, tasks, and coursework continue working.
- Server-only `GEMINI_API_KEY`; `PUBLIC_AI_ENABLED=true` enables AI. Set it to `false` and redeploy to pause AI. `ALLOWED_ORIGINS` lists exact frontend origins.

CORS is a browser restriction, not authentication: non-browser clients can forge Origin. The firewall limits requests by IP; it is not a global spending cap and can be circumvented using multiple IPs. Vercel rejected a second hourly rule on the current plan, so no hourly or daily global limit is claimed. Keep provider quota/spend controls enabled, particularly before enabling paid Gemini usage.

For redeployment use `npx vercel deploy --prod --yes` from the linked project. Automatic GitHub-to-Vercel deployments are not connected. GitHub Pages deploys `main` at the repository root. Before enabling public AI in a new Vercel project, recreate and publish its firewall rule; `.env.example` defaults the public switch to false.

PDF binaries remain in IndexedDB and are not included in JSON backups. Browser storage is device-local; this is not account-based synchronization.

## Checks

`node --test tests/*.test.* parser.test.js`

Tests cover date validation, safe source URLs, duplicate imports, completion preservation, origin checks and validation, request validation, and Gemini response handling. Browser checks exercise Enter submission with a mocked AI response, mode switching, draft preservation, automatic coursework delivery, deduplication, persistence, mobile layout, and PrairieLearn HTML parsing. Live Gemini extraction is verified separately during deployment. Campus sync still needs validation with a signed-in student account.
