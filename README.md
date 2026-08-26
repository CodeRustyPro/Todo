# ◐ Semester — a calmer todo

A quiet, single-page todo app built for college life. No accounts, no server, no tracking — everything lives in your browser. Static files only, so it drops straight onto GitHub Pages.

## Features
- **Due date & time** with smart, human labels (`Today 5:00 PM`, `Tomorrow`, `Friday`, overdue in red).
- **Notes** on every task.
- **File attachments** — stored locally in IndexedDB, open or download anytime.
- **Links** — attach as many URLs as you want (readings, Canvas, Google Docs…).
- **Courses** — colored tags to group work by class.
- **Priority** — Low / Medium / High.
- **Quick-add with natural language:**
  `Essay draft #ENGL101 !high tomorrow 5pm` → title, course, priority, and due date, parsed automatically.
- **Smart filters:** All · Today · Upcoming · Overdue · Done, plus search and sorting.
- **Progress bar** so you can watch the semester get done.
- **Dark mode.**
- **Export / Import backup** — your data is per-browser, so download a `.json` backup (files included) to move between devices or keep it safe.
- Keyboard: `/` to search, `n` to add, `Esc` to close.

## Run locally
Just open `index.html`, or serve the folder:
```bash
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Deploy to GitHub Pages
```bash
git init
git add .
git commit -m "Semester todo app"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
Then on GitHub: **Settings → Pages → Source: `main` / root**. Your app goes live at
`https://<you>.github.io/<repo>/`.

## Notes on your data
Tasks and files are saved in your browser's IndexedDB on the device you use. Clearing site data
will erase them — use **Export** regularly to keep a backup. Nothing is ever uploaded anywhere.
