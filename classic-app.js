/* ============================================================
   Semester — a calm todo for college.
   Pure client-side. Data lives in IndexedDB (works on GitHub Pages,
   handles file blobs, and never leaves the browser).
   ============================================================ */

/* ---------- Tiny IndexedDB wrapper ---------- */
const DB = (() => {
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('semester', 4);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const name of ['notes', 'workspace', 'references']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        if (!db.objectStoreNames.contains('tasks')) db.createObjectStore('tasks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta'))  db.createObjectStore('meta',  { keyPath: 'key' });
      };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  const all    = (store)      => tx(store, 'readonly',  s => s.getAll());
  const get    = (store, id)  => tx(store, 'readonly',  s => s.get(id));
  const put    = (store, val) => tx(store, 'readwrite', s => s.put(val));
  const del    = (store, id)  => tx(store, 'readwrite', s => s.delete(id));
  return { all, get, put, del };
})();

/* ---------- State ---------- */
let tasks = [];
let courses = [];
let view = { filter: 'all', course: null, search: '', sort: 'due' };
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const COURSE_COLORS = ['#b5654a','#7c8c6d','#c98a2b','#5b7c99','#9a6b9c','#4f9d8b','#c05b73','#7a7a52'];

/* ---------- Boot ---------- */
init();
async function init() {
  const t = await DB.get('meta', 'theme');
  if (t && t.value === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  courses = (await DB.get('meta', 'courses'))?.value || [];
  tasks = (await DB.all('tasks')) || [];
  paintGreeting();
  renderCourses();
  render();
  wire();
}

/* ---------- Persistence helpers ---------- */
const saveTask = (t) => DB.put('tasks', t);
const saveCourses = () => DB.put('meta', { key: 'courses', value: courses });

/* ============================================================
   Natural-language quick add:  "Essay #ENGL101 !high tomorrow 5pm"
   ============================================================ */
function parseQuick(raw) {
  let text = raw.trim();
  const res = { title: '', course: '', priority: 0, due: null };

  // #course
  const cm = text.match(/#([\w-]+)/);
  if (cm) { res.course = cm[1]; text = text.replace(cm[0], ' '); }

  // !priority  (!high !med !low  or !1 !2 !3)
  const pm = text.match(/!(\bhigh\b|\bmed\b|\bmedium\b|\blow\b|[1-3])/i);
  if (pm) {
    const v = pm[1].toLowerCase();
    res.priority = ({ high: 3, med: 2, medium: 2, low: 1, '1': 1, '2': 2, '3': 3 })[v] || 0;
    text = text.replace(pm[0], ' ');
  }

  // date/time
  const due = parseDate(text);
  if (due) { res.due = due.iso; text = due.rest; }

  res.title = text.replace(/\s+/g, ' ').trim();
  return res;
}

function parseDate(text) {
  const now = new Date();
  let d = null, matched = '';
  const lower = ' ' + text.toLowerCase() + ' ';

  const set = (base) => { d = base; };
  if (/\btoday\b/.test(lower))        { set(new Date(now));                              matched = 'today'; }
  else if (/\btomorrow\b|\btmr\b/.test(lower)) { const x = new Date(now); x.setDate(x.getDate()+1); set(x); matched = /tmr/.test(lower) ? 'tmr' : 'tomorrow'; }
  else {
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    for (let i = 0; i < 7; i++) {
      const nm = days[i], ab = nm.slice(0,3);
      const re = new RegExp('\\b(' + nm + '|' + ab + ')\\b');
      if (re.test(lower)) {
        const x = new Date(now); const diff = (i - x.getDay() + 7) % 7 || 7;
        x.setDate(x.getDate() + diff); set(x); matched = RegExp.$1; break;
      }
    }
  }

  // explicit time like "5pm", "5:30pm", "17:00"
  let time = null;
  const tm = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || lower.match(/\b(\d{1,2}):(\d{2})\b/);
  if (tm) {
    let h = +tm[1]; const min = tm[2] ? +tm[2] : 0; const ap = tm[3];
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    time = { h, min, raw: tm[0].trim() };
  }

  if (!d && !time) return null;
  if (!d) d = new Date(now);
  if (time) d.setHours(time.h, time.min, 0, 0);
  else d.setHours(23, 59, 0, 0); // default end of day

  // strip the matched words from title
  let rest = text;
  if (matched) rest = rest.replace(new RegExp('\\b' + matched + '\\b', 'i'), ' ');
  if (time) rest = rest.replace(new RegExp(time.raw.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i'), ' ');

  return { iso: toLocalISO(d), rest };
}

/* ---------- Date utils ---------- */
function toLocalISO(d) { // for datetime-local value
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function dueMeta(iso) {
  if (!iso) return null;
  const d = new Date(iso), now = new Date();
  const startToday = new Date(now); startToday.setHours(0,0,0,0);
  const dayDiff = Math.round((new Date(d).setHours(0,0,0,0) - startToday) / 86400000);
  const over = d < now;
  const hasTime = !(d.getHours() === 23 && d.getMinutes() === 59);
  const t = hasTime ? ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  let label;
  if (dayDiff === 0) label = 'Today' + t;
  else if (dayDiff === 1) label = 'Tomorrow' + t;
  else if (dayDiff === -1) label = 'Yesterday' + t;
  else if (dayDiff > 1 && dayDiff < 7) label = d.toLocaleDateString([], { weekday: 'long' }) + t;
  else label = d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + t;
  const soon = !over && dayDiff <= 1;
  return { label, over, soon, dayDiff, hasTime };
}

/* ============================================================
   Rendering
   ============================================================ */
function paintGreeting() {
  const h = new Date().getHours();
  const g = h < 5 ? 'Still up?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Winding down';
  $('#greeting').textContent = g;
  $('#dateline').textContent = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

function counts() {
  const now = new Date();
  const isToday = (t) => t.due && new Date(t.due).toDateString() === now.toDateString();
  const c = { all: 0, today: 0, upcoming: 0, overdue: 0, done: 0 };
  for (const t of tasks) {
    if (t.done) { c.done++; continue; }
    c.all++;
    if (isToday(t)) c.today++;
    if (t.due && new Date(t.due) > now && !isToday(t)) c.upcoming++;
    if (t.due && new Date(t.due) < now) c.overdue++;
  }
  return c;
}

function renderCourses() {
  const list = $('#courseList');
  list.innerHTML = '';
  courses.forEach(c => {
    const n = tasks.filter(t => !t.done && t.course === c.name).length;
    const b = document.createElement('button');
    b.className = 'course' + (view.course === c.name ? ' active' : '');
    b.innerHTML = `<span class="dot" style="background:${c.color}"></span> ${escapeHtml(c.name)} <span class="count">${n || ''}</span>`;
    b.onclick = () => { view.course = view.course === c.name ? null : c.name; view.filter = 'all'; syncFilterUI(); render(); renderCourses(); };
    list.appendChild(b);
  });
  // course options in quick-add
  const sel = $('#qaCourse');
  sel.innerHTML = '<option value="">—</option>' + courses.map(c => `<option>${escapeHtml(c.name)}</option>`).join('');
}

function courseColor(name) { return courses.find(c => c.name === name)?.color || 'var(--ink-faint)'; }

function visibleTasks() {
  const now = new Date();
  const isToday = (t) => t.due && new Date(t.due).toDateString() === now.toDateString();
  let out = tasks.filter(t => {
    if (view.course && t.course !== view.course) return false;
    if (view.search) {
      const hay = (t.title + ' ' + (t.notes||'') + ' ' + (t.course||'')).toLowerCase();
      if (!hay.includes(view.search.toLowerCase())) return false;
    }
    switch (view.filter) {
      case 'done':     return t.done;
      case 'today':    return !t.done && isToday(t);
      case 'upcoming': return !t.done && t.due && new Date(t.due) > now && !isToday(t);
      case 'overdue':  return !t.done && t.due && new Date(t.due) < now;
      default:         return !t.done;
    }
  });

  const prio = t => t.priority || 0;
  out.sort((a, b) => {
    switch (view.sort) {
      case 'priority': return prio(b) - prio(a) || dueSort(a, b);
      case 'created':  return (b.created||0) - (a.created||0);
      case 'alpha':    return a.title.localeCompare(b.title);
      default:         return dueSort(a, b);
    }
  });
  return out;
}
function dueSort(a, b) {
  if (a.due && b.due) return new Date(a.due) - new Date(b.due);
  if (a.due) return -1;
  if (b.due) return 1;
  return (b.created||0) - (a.created||0);
}

function render() {
  const c = counts();
  Object.entries(c).forEach(([k, v]) => { const el = $(`[data-count="${k}"]`); if (el) el.textContent = v; });
  const doneCount = tasks.filter(t => t.done).length;
  const pct = tasks.length ? Math.round(doneCount / tasks.length * 100) : 0;
  $('#progressFill').style.width = pct + '%';
  $('#progressLabel').textContent = pct + '%';

  const list = $('#list');
  const items = visibleTasks();
  list.innerHTML = '';

  if (!items.length) {
    $('#empty').hidden = false;
    $('#emptyText').textContent = view.search ? 'No tasks match your search.'
      : view.filter === 'done' ? 'No completed tasks yet — go get one.'
      : view.filter === 'overdue' ? 'Nothing overdue. Nice.'
      : 'Nothing here yet. What needs doing?';
    return;
  }
  $('#empty').hidden = true;

  for (const t of items) list.appendChild(taskEl(t));
}

function taskEl(t) {
  const el = document.createElement('div');
  el.className = 'task' + (t.done ? ' done' : '');
  el.dataset.id = t.id;

  const dm = dueMeta(t.due);
  const meta = [];
  if (t.course) meta.push(`<span class="chip course"><span class="dot" style="background:${courseColor(t.course)}"></span>${escapeHtml(t.course)}</span>`);
  if (dm) meta.push(`<span class="chip due ${dm.over ? 'over' : dm.soon ? 'soon' : ''}">◷ ${dm.label}</span>`);
  if (t.priority) meta.push(`<span class="chip prio-${t.priority}">${'!'.repeat(t.priority)} ${['','Low','Medium','High'][t.priority]}</span>`);
  const icons = [];
  if (t.files?.length) icons.push(`📎 ${t.files.length}`);
  if (t.links?.length) icons.push(`🔗 ${t.links.length}`);
  if (icons.length) meta.push(`<span class="t-icons">${icons.join(' &nbsp; ')}</span>`);

  el.innerHTML = `
    <button class="check" title="Toggle done">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><path d="M4 12l5 5L20 6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="t-body">
      <p class="t-title">${escapeHtml(t.title)}</p>
      ${meta.length ? `<div class="t-meta">${meta.join('')}</div>` : ''}
      ${t.notes ? `<div class="t-note-preview">${escapeHtml(t.notes)}</div>` : ''}
    </div>
    <div class="t-side">
      <button class="t-open" title="Open">›</button>
    </div>`;

  el.querySelector('.check').onclick = (e) => { e.stopPropagation(); toggleDone(t); };
  el.onclick = () => openDrawer(t.id);
  return el;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m])); }

/* ============================================================
   Actions
   ============================================================ */
async function toggleDone(t) {
  t.done = !t.done;
  t.completedAt = t.done ? Date.now() : null;
  await saveTask(t);
  if (t.done) toast('Done ✓ Nice work.');
  renderCourses(); render();
}

async function addTask(fields) {
  const t = Object.assign({
    id: uid(), title: '', notes: '', course: '', priority: 0, due: null,
    files: [], links: [], done: false, created: Date.now()
  }, fields);
  if (!t.title) return;
  // auto-create course if new
  if (t.course && !courses.find(c => c.name === t.course)) {
    courses.push({ name: t.course, color: COURSE_COLORS[courses.length % COURSE_COLORS.length] });
    await saveCourses();
  }
  tasks.push(t);
  await saveTask(t);
  renderCourses(); render();
  toast('Task added');
}

async function deleteTask(id) {
  const t = tasks.find(x => x.id === id);
  tasks = tasks.filter(x => x.id !== id);
  if (t?.files) for (const f of t.files) await DB.del('files', f.id);
  await DB.del('tasks', id);
  renderCourses(); render();
}

/* ---------- File handling ---------- */
async function storeFile(file) {
  const id = uid();
  await DB.put('files', { id, blob: file });
  return { id, name: file.name, type: file.type, size: file.size };
}
async function fileURL(id) {
  const rec = await DB.get('files', id);
  return rec ? URL.createObjectURL(rec.blob) : null;
}
async function openFile(id) {
  const url = await fileURL(id);
  if (url) window.open(url, '_blank');
}

/* ============================================================
   Quick-add wiring
   ============================================================ */
let pendingFiles = []; // attachments staged in quick-add

function wire() {
  // filters
  $$('#filters .filter').forEach(b => b.onclick = () => {
    view.filter = b.dataset.filter; view.course = null;
    syncFilterUI(); renderCourses(); render();
  });

  // quick add
  const form = $('#quickAdd');
  const more = $('#qaMore');
  more.onclick = () => { const d = $('#qaDetails'); d.hidden = !d.hidden; more.classList.toggle('open', !d.hidden); };

  $('#qaFiles').onchange = async (e) => {
    for (const f of e.target.files) pendingFiles.push(await storeFile(f));
    e.target.value = '';
    renderPendingAtt();
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const raw = $('#qaTitle').value;
    if (!raw.trim()) return;
    const parsed = parseQuick(raw);
    // merge with detail fields (details win if set)
    const detailsOpen = !$('#qaDetails').hidden;
    const link = $('#qaLink').value.trim();
    const fields = {
      title: parsed.title || raw.trim(),
      course: $('#qaCourse').value || parsed.course,
      priority: +$('#qaPriority').value || parsed.priority,
      due: $('#qaDue').value || parsed.due,
      notes: $('#qaNotes').value.trim(),
      links: link ? [link] : [],
      files: pendingFiles.slice()
    };
    await addTask(fields);
    // reset
    form.reset(); pendingFiles = []; renderPendingAtt();
    $('#qaDetails').hidden = true; more.classList.remove('open');
    $('#qaTitle').focus();
  };

  // search + sort
  $('#search').oninput = (e) => { view.search = e.target.value; render(); };
  $('#sort').onchange = (e) => { view.sort = e.target.value; render(); };

  // courses
  $('#manageCourses').onclick = addCoursePrompt;

  // theme
  $('#themeBtn').onclick = toggleTheme;

  // export / import
  $('#exportBtn').onclick = exportData;
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = importData;

  // drawer close
  $('#scrim').onclick = closeDrawer;

  // keyboard
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault(); $('#search').focus();
    }
    if (e.key === 'Escape') { closeDrawer(); }
    if ((e.key === 'n' || e.key === 'N') && document.activeElement === document.body) {
      e.preventDefault(); $('#qaTitle').focus();
    }
  });
}

function renderPendingAtt() {
  const wrap = $('#qaAttachments');
  wrap.innerHTML = pendingFiles.map((f, i) =>
    `<span class="att"><span class="att-name">📎 ${escapeHtml(f.name)}</span> <button type="button" class="att-x" data-i="${i}">×</button></span>`
  ).join('');
  $$('.att-x', wrap).forEach(b => b.onclick = async () => {
    const f = pendingFiles[+b.dataset.i];
    await DB.del('files', f.id);
    pendingFiles.splice(+b.dataset.i, 1);
    renderPendingAtt();
  });
}

function syncFilterUI() {
  $$('#filters .filter').forEach(b => b.classList.toggle('active', b.dataset.filter === view.filter && !view.course));
}

/* ============================================================
   Courses
   ============================================================ */
async function addCoursePrompt() {
  const name = prompt('Course name (e.g. ENGL 101):');
  if (!name || !name.trim()) return;
  const clean = name.trim();
  if (courses.find(c => c.name === clean)) return toast('Course already exists');
  courses.push({ name: clean, color: COURSE_COLORS[courses.length % COURSE_COLORS.length] });
  await saveCourses();
  renderCourses();
}

/* ============================================================
   Detail drawer (view / edit)
   ============================================================ */
async function openDrawer(id) {
  const t = tasks.find(x => x.id === id);
  if (!t) return;
  const drawer = $('#drawer');
  const dm = dueMeta(t.due);

  drawer.innerHTML = `
    <div class="drawer-head">
      <span style="color:var(--ink-faint);font-size:13px;font-weight:600">${t.done ? '✓ Completed' : 'Task'}</span>
      <button class="d-close" title="Close (Esc)">×</button>
    </div>
    <textarea class="d-title-input" rows="1" id="dTitle">${escapeHtml(t.title)}</textarea>

    <div class="d-grid" style="margin-top:18px">
      <div>
        <h3>Due</h3>
        <input type="datetime-local" class="d-field" id="dDue" value="${t.due || ''}">
      </div>
      <div>
        <h3>Priority</h3>
        <select class="d-field" id="dPrio">
          ${[0,1,2,3].map(p => `<option value="${p}" ${t.priority===p?'selected':''}>${['None','Low','Medium','High'][p]}</option>`).join('')}
        </select>
      </div>
    </div>
    <div style="margin-top:12px">
      <h3>Course</h3>
      <select class="d-field" id="dCourse">
        <option value="">—</option>
        ${courses.map(c => `<option ${t.course===c.name?'selected':''}>${escapeHtml(c.name)}</option>`).join('')}
      </select>
    </div>

    <h3>Notes</h3>
    <textarea class="d-field" id="dNotes" placeholder="Details, instructions, reminders…">${escapeHtml(t.notes||'')}</textarea>

    <h3>Links</h3>
    <div class="d-links-list" id="dLinks"></div>
    <div class="d-add-row">
      <input class="d-field" id="dLinkInput" type="url" placeholder="https://…">
      <button id="dAddLink">Add</button>
    </div>

    <h3>Attachments</h3>
    <div class="d-attach-list" id="dFiles"></div>
    <label class="d-attach-btn">＋ Attach files<input type="file" id="dFileInput" multiple hidden></label>

    <div class="d-foot">
      <button class="d-del" id="dDel">Delete task</button>
      <button class="qa-add" id="dDone" style="margin-left:auto">${t.done ? 'Mark active' : 'Mark done'}</button>
    </div>`;

  drawer.hidden = false; drawer.setAttribute('aria-hidden', 'false');
  $('#scrim').hidden = false;

  const ta = $('#dTitle'); autoGrow(ta); ta.addEventListener('input', () => autoGrow(ta));

  // live-save on change
  const save = async () => {
    t.title = $('#dTitle').value.trim() || t.title;
    t.due = $('#dDue').value || null;
    t.priority = +$('#dPrio').value;
    t.course = $('#dCourse').value;
    t.notes = $('#dNotes').value;
    if (t.course && !courses.find(c => c.name === t.course)) { /* existing only here */ }
    await saveTask(t);
    renderCourses(); render();
  };
  ['dTitle','dDue','dPrio','dCourse','dNotes'].forEach(id => {
    $('#'+id).addEventListener('change', save);
  });
  $('#dTitle').addEventListener('blur', save);
  $('#dNotes').addEventListener('blur', save);

  // links
  renderDrawerLinks(t);
  $('#dAddLink').onclick = async () => {
    let v = $('#dLinkInput').value.trim();
    if (!v) return;
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    t.links = t.links || []; t.links.push(v);
    $('#dLinkInput').value = '';
    await saveTask(t); renderDrawerLinks(t); render();
  };
  $('#dLinkInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#dAddLink').click(); } });

  // files
  renderDrawerFiles(t);
  $('#dFileInput').onchange = async (e) => {
    t.files = t.files || [];
    for (const f of e.target.files) t.files.push(await storeFile(f));
    e.target.value = '';
    await saveTask(t); renderDrawerFiles(t); render();
    toast('File attached');
  };

  $('#dDone').onclick = async () => { await toggleDone(t); closeDrawer(); };
  $('#dDel').onclick = async () => {
    if (confirm('Delete this task? This cannot be undone.')) { await deleteTask(t.id); closeDrawer(); }
  };
  $('.d-close', drawer).onclick = closeDrawer;
}

function renderDrawerLinks(t) {
  const wrap = $('#dLinks'); if (!wrap) return;
  wrap.innerHTML = (t.links||[]).map((l, i) =>
    `<div class="d-link"><span>🔗</span><a href="${escapeHtml(l)}" target="_blank" rel="noopener">${escapeHtml(l)}</a><button class="att-x" data-i="${i}" title="Remove">×</button></div>`
  ).join('') || '<span style="color:var(--ink-faint);font-size:13px">No links yet.</span>';
  $$('.att-x', wrap).forEach(b => b.onclick = async () => {
    t.links.splice(+b.dataset.i, 1); await saveTask(t); renderDrawerLinks(t); render();
  });
}

function renderDrawerFiles(t) {
  const wrap = $('#dFiles'); if (!wrap) return;
  const files = t.files || [];
  if (!files.length) { wrap.innerHTML = '<span style="color:var(--ink-faint);font-size:13px">No files attached.</span>'; return; }
  wrap.innerHTML = files.map((f, i) =>
    `<div class="att" style="max-width:none;justify-content:space-between">
       <span class="att-name" data-open="${i}" style="cursor:pointer">📎 ${escapeHtml(f.name)} <span style="color:var(--ink-faint)">· ${fmtSize(f.size)}</span></span>
       <span><button class="att-x" data-dl="${i}" title="Download" style="color:var(--accent-2)">⤓</button>
       <button class="att-x" data-rm="${i}" title="Remove">×</button></span>
     </div>`
  ).join('');
  $$('[data-open]', wrap).forEach(b => b.onclick = () => openFile(files[+b.dataset.open].id));
  $$('[data-dl]', wrap).forEach(b => b.onclick = async () => {
    const url = await fileURL(files[+b.dataset.dl].id);
    const a = document.createElement('a'); a.href = url; a.download = files[+b.dataset.dl].name; a.click();
  });
  $$('[data-rm]', wrap).forEach(b => b.onclick = async () => {
    const f = files[+b.dataset.rm];
    await DB.del('files', f.id);
    t.files.splice(+b.dataset.rm, 1);
    await saveTask(t); renderDrawerFiles(t); render();
  });
}

function fmtSize(n) {
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n/1024).toFixed(0) + ' KB';
  return (n/1048576).toFixed(1) + ' MB';
}

function autoGrow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

function closeDrawer() {
  const d = $('#drawer');
  d.hidden = true; d.setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
}

/* ============================================================
   Theme
   ============================================================ */
async function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  await DB.put('meta', { key: 'theme', value: dark ? 'light' : 'dark' });
}

/* ============================================================
   Backup: export / import (includes files as base64)
   ============================================================ */
async function exportData() {
  toast('Preparing backup…');
  const fileRecs = {};
  for (const t of tasks) {
    for (const f of (t.files || [])) {
      const rec = await DB.get('files', f.id);
      if (rec) fileRecs[f.id] = await blobToDataURL(rec.blob);
    }
  }
  const data = { version: 1, exported: new Date().toISOString(), tasks, courses, files: fileRecs };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `semester-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  toast('Backup downloaded ✓');
}

async function importData(e) {
  const file = e.target.files[0]; if (!file) return;
  e.target.value = '';
  if (!confirm('Import will merge tasks from this backup into your current list. Continue?')) return;
  try {
    const data = JSON.parse(await file.text());
    // restore files
    for (const [id, dataUrl] of Object.entries(data.files || {})) {
      const blob = await dataURLToBlob(dataUrl);
      await DB.put('files', { id, blob });
    }
    // merge courses
    for (const c of (data.courses || [])) if (!courses.find(x => x.name === c.name)) courses.push(c);
    await saveCourses();
    // merge tasks (new ids avoided if already present)
    const existing = new Set(tasks.map(t => t.id));
    for (const t of (data.tasks || [])) {
      if (existing.has(t.id)) t.id = uid();
      tasks.push(t); await saveTask(t);
    }
    renderCourses(); render();
    toast(`Imported ${data.tasks?.length || 0} tasks ✓`);
  } catch (err) {
    toast('Could not read that backup file');
    console.error(err);
  }
}

const blobToDataURL = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
async function dataURLToBlob(url) { return (await fetch(url)).blob(); }

/* ============================================================
   Toast
   ============================================================ */
let toastTimer;
function toast(msg, actionLabel, action) {
  const el = $('#toast');
  el.innerHTML = escapeHtml(msg) + (actionLabel ? ` <button>${escapeHtml(actionLabel)}</button>` : '');
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { action(); el.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}
