import { parseImport, mergeTasks, normalizeTask, dueDate, dueLabel, courseworkSections } from './core.mjs?v=20260929-public';
const $ = s => document.querySelector(s);
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
let state = { tasks: [], note: '', entries: [], imports: {} }, references = [], pending = [], currentReference, dateTask;
let connection, saveChain = Promise.resolve(), saveTimer, toastTimer, pendingNote = null;
const dbReady = new Promise((resolve, reject) => {
  const req = indexedDB.open('semester', 4);
  req.onupgradeneeded = () => { for (const name of ['notes', 'workspace', 'references', 'tasks', 'files']) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' }); if (!req.result.objectStoreNames.contains('meta')) req.result.createObjectStore('meta', { keyPath: 'key' }); };
  req.onsuccess = () => { connection = req.result; connection.onversionchange = () => connection.close(); resolve(); };
  req.onerror = () => reject(req.error);
  req.onblocked = () => toast('Close other todo tabs, then reload to finish updating storage.');
});
async function db(store, method, value) {
  await dbReady;
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(store, method === 'get' || method === 'getAll' ? 'readonly' : 'readwrite');
    const req = tx.objectStore(store)[method](value);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted.'));
  });
}
function toast(message) { $('#toast').textContent = message; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').hidden = true, 6500); }
function save() {
  clearTimeout(saveTimer);
  $('#saveStatus').textContent = 'Saving…';
  const snapshot = structuredClone(state);
  saveChain = saveChain.catch(() => {}).then(() => db('workspace', 'put', { id: 'main', ...snapshot }));
  saveChain.then(() => $('#saveStatus').textContent = 'Saved here', () => { $('#saveStatus').textContent = 'Could not save'; toast('Storage is unavailable. Export your coursework from Settings to keep a copy.'); });
  return saveChain;
}
let mode = 'task', thoughtQueue = Promise.resolve(), companionConnected = false;
const placeholders = ["What's on your mind?", 'Leave a little here.', 'One thought at a time.', 'What would you like to make room for?', 'Start anywhere.'];
const inspirations = [
  { text: 'You only need enough clarity for the next small step.', label: 'a small reminder' },
  { text: 'Some days, beginning is the whole achievement.', label: 'a small reminder' },
  { text: 'Make something imperfect. Give yourself something to work with.', label: 'a small reminder' },
  { text: 'Curiosity counts as a direction.', label: 'a small reminder' },
  { text: 'A little progress still changes where you are.', label: 'a small reminder' },
  { text: 'Sunlight takes about eight minutes to reach Earth. Even light takes its time.', label: 'a little perspective · NASA', url: 'https://science.nasa.gov/sun/facts/' },
  { text: 'The Sun holds about 99.8% of the mass in our solar system.', label: 'a little wonder · NASA', url: 'https://science.nasa.gov/sun/facts/' },
];
let lastInspiration = -1;
function choosePlaceholder() {
  const choices = placeholders.filter(p => p !== $('#note').placeholder);
  $('#note').placeholder = choices[Math.floor(Math.random() * choices.length)];
}
choosePlaceholder();
function resizeNote() { $('#note').style.height = 'auto'; $('#note').style.height = Math.max(57, $('#note').scrollHeight) + 'px'; }
function nextInspiration() {
  const choices = inspirations.map((_, i) => i).filter(i => i !== lastInspiration);
  lastInspiration = choices[Math.floor(Math.random() * choices.length)];
  const one = inspirations[lastInspiration]; $('#inspirationText').textContent = one.text;
  $('#inspirationSource').replaceChildren();
  if (one.url) { const a = el('a', '', one.label); a.href = one.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; $('#inspirationSource').append(a); }
  else $('#inspirationSource').textContent = one.label;
}
function switchMode() {
  mode = mode === 'task' ? 'inspire' : 'task';
  $('#note').hidden = mode !== 'task'; $('#inspiration').hidden = mode === 'task';
  $('#modeButton').replaceChildren(document.createTextNode(mode === 'task' ? 'task ' : 'inspire '), el('span', '', '⇤'));
  $('#submitThought').setAttribute('aria-label', mode === 'task' ? 'Turn this thought into tasks' : 'Another small inspiration');
  $('#keyboardHint').textContent = mode === 'task' ? 'enter to make room · shift enter for a new line' : 'enter for another · shift tab to write';
  if (mode === 'inspire') { nextInspiration(); $('#inspiration').focus(); } else { resizeNote(); $('#note').focus(); }
}
$('#modeButton').onclick = switchMode;
$('#composer').addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || event.repeat) return;
  if (event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); switchMode(); }
  else if (event.key === 'Enter' && event.target === $('#inspiration')) { event.preventDefault(); nextInspiration(); }
  else if (event.key === 'Enter' && event.target === $('#note') && !event.shiftKey) { event.preventDefault(); submitThought(); }
});
$('#submitThought').onclick = () => mode === 'task' ? submitThought() : nextInspiration();
$('#note').oninput = () => { state.note = $('#note').value; resizeNote(); $('#saveStatus').textContent = 'Saving…'; clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden && saveTimer) save();
  if (!document.hidden) { render(); window.postMessage({ type: 'todo-companion-ready' }, location.origin); }
});
function renderHistory() {
  $('#writingHistory').replaceChildren();
  for (const entry of state.entries) {
    const row = el('div', `entry ${entry.status}`); row.append(el('p', 'entry-text', entry.text));
    if (entry.status !== 'done') {
      const status = el('div', 'entry-status', entry.status === 'failed' ? entry.error || 'Could not organize this thought.' : entry.status === 'processing' ? 'Making a little sense of it…' : 'Waiting its turn…');
      if (entry.status === 'failed') { const retry = el('button', '', 'Try again'); retry.onclick = () => enqueueThought(entry); status.append(retry); }
      row.append(status);
    }
    $('#writingHistory').append(row);
  }
}
function submitThought() {
  const text = $('#note').value.trim(); if (!text || $('#note').disabled) return;
  if (text.length > 4000) { $('#aiStatus').textContent = 'That thought is a little long. Send up to 4,000 characters at a time.'; return; }
  if (!readSetting('todo-api-url')) {
    $('#aiStatus').textContent = 'Your words are saved. Add the AI backend in ··· Settings when you’re ready.'; return;
  }
  const entry = { id: crypto.randomUUID(), text, status: 'queued', created: Date.now() };
  state.entries.push(entry); state.note = ''; $('#note').value = ''; $('#aiStatus').textContent = '';
  choosePlaceholder(); resizeNote(); enqueueThought(entry); $('#note').focus();
}
function enqueueThought(entry) {
  if (entry.status === 'processing') return;
  entry.status = 'queued'; entry.error = ''; save(); renderHistory();
  thoughtQueue = thoughtQueue.catch(() => {}).then(async () => {
    entry.status = 'processing'; renderHistory(); save();
    try {
      const result = await askAI({ mode: 'note', text: entry.text, now: new Date(entry.created).toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (!Array.isArray(result.tasks) || result.tasks.length > 100) throw new Error('The response was incomplete. Try again.');
      const tasks = result.tasks.map((t, i) => normalizeTask({ ...t, id: `thought:${entry.id}:${i}`, source: 'Personal', url: '' }));
      state.tasks = mergeTasks(state.tasks, tasks); entry.status = 'done';
      if (!tasks.length) $('#aiStatus').textContent = 'Kept as a thought. Nothing here needed a checkbox.';
    } catch (error) { entry.status = 'failed'; entry.error = error.message; }
    renderHistory(); render(); await save().catch(() => {});
  });
}
function openDate(task) {
  dateTask = task; $('#dateTaskTitle').textContent = task.title;
  const d = dueDate(task.due); $('#taskDate').value = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : '';
  $('#taskTime').value = task.due?.length > 10 ? `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : '';
  $('#dateDialog').showModal();
}
function taskRow(task) {
  const row = el('article', `task${task.done ? ' done' : ''}`);
  const check = el('button', 'check', task.done ? '✓' : ''); check.setAttribute('aria-label', `${task.done ? 'Reopen' : 'Complete'} ${task.title}`); check.setAttribute('aria-pressed', String(task.done));
  check.onclick = () => { task.done = !task.done; task.localDone = task.done; save(); render(); };
  const copy = el('div', 'task-copy'), title = el('p', 'task-title');
  if (task.url) { const a = el('a', '', task.title); a.href = task.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; title.append(a); } else title.textContent = task.title;
  const meta = el('div', 'task-meta');
  if (task.course || task.category) meta.append(el('span', '', task.course || task.category));
  const date = dueLabel(task.due); const due = el('button', `deadline${date.late && !task.done ? ' late' : ''}`, task.due ? date.label : 'add a date'); due.setAttribute('aria-label', `Edit deadline for ${task.title}`); due.onclick = () => openDate(task); meta.append(due);
  references.filter(r => r.taskKey === `${task.source}:${task.id}`).forEach(r => { const button = el('button', '', 'PDF'); button.onclick = () => openReference(r.id); meta.append(button); });
  copy.append(title, meta);
  if (task.source !== 'Personal' && task.dueText) { const detail = el('details'); detail.append(el('summary', '', task.due ? 'Source details' : 'Check deadline'), el('p', '', task.dueText)); copy.append(detail); }
  row.append(check, copy);
  if (task.source === 'Personal') { const remove = el('button', 'task-remove', '×'); remove.setAttribute('aria-label', `Remove ${task.title}`); remove.onclick = () => { state.tasks = state.tasks.filter(t => t !== task); render(); save(); }; row.append(remove); }
  return row;
}
function render() {
  const personal = state.tasks.filter(t => t.source === 'Personal');
  const open = personal.filter(t => !t.done), done = personal.filter(t => t.done);
  $('#taskCount').textContent = open.length || ''; $('#doneCount').textContent = done.length; $('#completed').hidden = !done.length;
  $('#assignments').replaceChildren(...open.map(taskRow)); $('#doneTasks').replaceChildren(...done.map(taskRow));
  if (!open.length) $('#assignments').append(el('p', 'empty-tasks', 'The things to do will find their place here.'));
  const coursework = state.tasks.filter(t => t.source !== 'Personal');
  const sections = courseworkSections(coursework);
  $('#courseworkCount').textContent = sections.pending.length || '';
  const list = $('#courseworkItems'); list.replaceChildren();
  if (sections.pending.length) {
    list.append(el('h3', 'dock-group', 'Pending'));
    list.append(...sections.pending.map(taskRow));
  } else list.append(el('p', 'subtle', 'Nothing pending. A little room to breathe.'));
  for (const [label, tasks] of [['Overdue', sections.overdue], ['Done', sections.done]]) {
    if (!tasks.length) continue;
    const fold = el('details', 'coursework-aside');
    fold.append(el('summary', '', `${label} · ${tasks.length}`), ...tasks.map(taskRow));
    list.append(fold);
  }
  renderReferences();
}
function updateCompanionStatus(snapshot = {}) {
  companionConnected = true; $('#installHelp').hidden = true; $('#refreshCoursework').disabled = Boolean(snapshot.syncing);
  $('#companionStatus').textContent = snapshot.syncing ? 'Checking your coursework…' : 'Automatic sync is on. No collecting or importing needed.';
  $('#sourceStatuses').replaceChildren();
  for (const [source, fallback] of [['PrairieLearn','https://us.prairielearn.com/pl/'],['Canvas','https://canvas.illinois.edu/login']]) {
    const info = snapshot.sources?.[source] || {};
    const labels = { ok: 'Up to date', pending: 'Checking…', needs_login: 'Sign in needed', network_error: 'Could not connect', parse_error: 'Could not read this page', partial: 'Some courses could not be read' };
    const row = el('div', 'source-status'); const detail = el('span', '', labels[info.state] || 'Waiting to sync');
    if (info.lastSuccess) { detail.title = 'Last read: ' + new Date(info.lastSuccess).toLocaleString(); if (info.state !== 'ok' && info.state !== 'pending') detail.append(document.createTextNode(' · keeping the last saved copy')); }
    if (info.state === 'needs_login' || info.state === 'parse_error') { const link = el('a', '', info.state === 'needs_login' ? 'Sign in ↗' : 'Open ↗'); link.href = fallback; link.target = '_blank'; link.rel = 'noopener noreferrer'; detail.append(link); }
    row.append(el('strong', '', source), detail); $('#sourceStatuses').append(row);
  }
}
window.addEventListener('message', async event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'todo-companion-state') return;
  await ready;
  try {
    const snapshot = event.data.snapshot; const tasks = parseImport(snapshot);
    if (tasks.some(t => t.source === 'Personal')) throw new Error('Unexpected personal items in coursework sync.');
    // Sync never touches the freewrite draft, local completion choices or corrected dates.
    state.tasks = mergeTasks(state.tasks, tasks);
    updateCompanionStatus(snapshot); render(); save();
  } catch { $('#companionStatus').textContent = 'Could not read this sync. Your saved coursework is still here.'; }
});
$('#refreshCoursework').onclick = () => { if (!companionConnected) { $('#installHelp').open = true; return; } window.postMessage({ type: 'todo-companion-refresh' }, location.origin); };
setTimeout(() => { if (!companionConnected) $('#companionStatus').textContent = 'Install the companion once to let coursework arrive on its own.'; }, 1800);
// JSON remains a backup/restore option in Settings, never a requirement for coursework sync.
$('#restoreData').onclick = () => $('#importFile').click();
$('#importFile').onchange = async event => {
  try { const file = event.target.files[0]; if (!file) return; if (file.size > 3e6) throw new Error('Use a backup smaller than 3 MB.');
    const data = JSON.parse(await file.text()); pending = parseImport(data); pendingNote = typeof data.note === 'string' ? data.note.slice(0,50000) : null;
    $('#reviewTitle').textContent = 'Restore your backup'; $('#reviewInfo').textContent = 'Choose the tasks to restore. Saved writing is added to your current draft.'; $('#reviewItems').replaceChildren();
    pending.forEach((t,i) => { const label = el('label','review-row'); const box = el('input'); box.type = 'checkbox'; box.checked = true; box.dataset.index = i; label.append(box,el('span','',t.title)); $('#reviewItems').append(label); });
    $('#settingsDialog').close(); $('#reviewDialog').showModal();
  } catch(e) { toast(e.message); } finally { event.target.value = ''; }
};
$('#confirmImport').onclick = () => { state.tasks = mergeTasks(state.tasks, $$('#reviewItems input:checked').map(n => pending[Number(n.dataset.index)])); if (pendingNote !== null) { state.note = [state.note,pendingNote].filter(Boolean).join('\n\n'); $('#note').value = state.note; resizeNote(); } save(); render(); $('#reviewDialog').close(); };
function $$(selector) { return [...document.querySelectorAll(selector)]; }
$$('[data-close]').forEach(button => button.onclick = () => $('#' + button.dataset.close).close());
function readSetting(key, session = false) { try { return (session ? sessionStorage : localStorage).getItem(key) || (key === 'todo-api-url' ? 'https://todo-gemini-jade.vercel.app' : ''); } catch { return ''; } }
$('#settingsButton').onclick = () => { $('#apiUrl').value = readSetting('todo-api-url'); $('#settingsDialog').showModal(); };
$('#settingsForm').onsubmit = event => { event.preventDefault(); try { const value = $('#apiUrl').value.trim(); if (value) { const url = new URL(value); if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Use an HTTPS backend URL.'); if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Enter only the backend origin, without a path.'); } localStorage.setItem('todo-api-url', value.replace(/\/$/, '')); $('#settingsDialog').close(); toast('Settings saved.'); } catch (e) { toast(e.message); } };
let aiRetryAt = 0;
async function askAI(body) {
  const base = readSetting('todo-api-url');
  if (!base) throw new Error('AI is unavailable. Your work is saved here.');
  if (Date.now() < aiRetryAt) throw new Error('AI needs a short break. Try again in a minute; your words are saved.');
  const response = await fetch(base + '/api/organize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  if (response.status === 429) { aiRetryAt = Date.now() + 60000; throw new Error('AI is temporarily at capacity. Your words are saved; try again in a minute.'); }
  const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || `AI is unavailable (${response.status}). Try again shortly.`); return data;
}
function download(value, name) { const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })); const a = el('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
$('#exportData').onclick = () => { download({ format: 'todo-coursework-v1', tasks: state.tasks, note: [...state.entries.map(e => e.text), state.note].filter(Boolean).join('\n\n') }, 'todo-coursework.json'); toast('Coursework and notes exported. PDF files stay on this device.'); };
$('#addReference').onclick = () => $('#pdfFile').click();
$('#pdfFile').onchange = async event => {
  try { const file = event.target.files[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) throw new Error('Choose a PDF smaller than 2 MB.'); if (!(await file.slice(0, 5).text()).startsWith('%PDF-')) throw new Error('Please choose a valid PDF.');
    const reference = { id: crypto.randomUUID(), name: file.name, blob: file, taskKey: '', summary: '', created: Date.now() }; await db('references', 'put', reference); references.push(reference); render(); openReference(reference.id);
  } catch (e) { toast(e.message); } finally { event.target.value = ''; }
};
function renderReferences() { $('#references').replaceChildren(); if (!references.length) $('#references').append(el('p', 'subtle', 'A place for homework PDFs.')); references.forEach(r => { const button = el('button', 'reference'); const title = el('span', 'reference-name', r.name); title.append(el('small', '', r.taskKey ? 'Attached to coursework' : 'Saved on this device')); button.append(el('span', 'pdf-badge', 'PDF'), title, el('span', '', '↗')); button.onclick = () => openReference(r.id); $('#references').append(button); }); }
function openReference(id) { currentReference = references.find(r => r.id === id); const r = currentReference; $('#referenceTitle').textContent = r.name; $('#referenceSummary').textContent = r.summary; $('#referenceStatus').textContent = ''; $('#referenceAssignment').replaceChildren(new Option('Keep on my reference shelf', '')); state.tasks.forEach(t => $('#referenceAssignment').add(new Option(`${t.course ? t.course + ' · ' : ''}${t.title}`, `${t.source}:${t.id}`))); $('#referenceAssignment').value = r.taskKey; $('#referenceDialog').showModal(); }
$('#referenceAssignment').onchange = async () => { const r = currentReference; r.taskKey = $('#referenceAssignment').value; try { await db('references', 'put', r); render(); } catch { toast('Could not save the attachment.'); } };
$('#openPdf').onclick = () => { const url = URL.createObjectURL(currentReference.blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); };
$('#deleteReference').onclick = async () => { try { await db('references', 'delete', currentReference.id); references = references.filter(r => r.id !== currentReference.id); $('#referenceDialog').close(); render(); } catch { toast('Could not remove this reference.'); } };
$('#summarizePdf').onclick = async () => {
  const r = currentReference; $('#summarizePdf').disabled = true; $('#referenceStatus').textContent = 'Reading your reference…';
  try { const pdf = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(r.blob); }); const result = await askAI({ mode: 'pdf', pdf }); if (typeof result.summary !== 'string') throw new Error('No summary returned. Try again.'); if (!references.some(item => item.id === r.id)) return; r.summary = result.summary; await db('references', 'put', r); if (currentReference.id === r.id) { $('#referenceSummary').textContent = r.summary; $('#referenceStatus').textContent = 'A reference summary — check the PDF for exact requirements.'; } }
  catch (e) { if (currentReference.id === r.id) $('#referenceStatus').textContent = e.message; } finally { $('#summarizePdf').disabled = false; }
};
$('#dateForm').onsubmit = event => { event.preventDefault(); const date = $('#taskDate').value, time = $('#taskTime').value;
  const value = date ? (time ? new Date(`${date}T${time}`).toISOString() : date) : null;
  if (dateTask.sourceDue === undefined) dateTask.sourceDue = dateTask.due;
  dateTask.localDue = value; dateTask.due = value || dateTask.sourceDue || null;
  save(); render(); $('#dateDialog').close();
};
const ready = (async () => {
  try { const saved = await db('workspace', 'get', 'main'); if (saved) state = { ...state, ...saved }; else { const old = await db('notes', 'get', 'main'); if (old?.lines) { state.note = old.lines.map(l => l.text).join('\n'); state.tasks = old.lines.filter(l => l.text.trim() && l.manualKind !== 'note' && (l.manualKind === 'task' || l.ai?.task || NoteParser.interpret(l.text).task)).map(l => normalizeTask({ id: `legacy:${l.id}`, title: l.text, source: 'Personal', due: l.ai?.due || NoteParser.interpret(l.text).due, course: l.ai?.course || NoteParser.interpret(l.text).course, done: l.done })); await save(); } } references = await db('references', 'getAll'); }
  catch { toast('Storage is unavailable. Changes may not survive a reload.'); }
  if (!Array.isArray(state.entries)) state.entries = [];
  state.entries.forEach(entry => { if (entry.status === 'processing' || entry.status === 'queued') { entry.status = 'failed'; entry.error = 'Interrupted before finishing. Try again.'; } });
  $('#note').value = state.note; $('#note').disabled = false; renderHistory(); resizeNote(); render();
  window.postMessage({ type: 'todo-companion-ready' }, location.origin);
  $('#note').focus({ preventScroll: true });
})();
