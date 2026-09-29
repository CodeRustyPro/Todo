export const SOURCES = ['Canvas', 'PrairieLearn', 'Personal'];
export function safeURL(value, source) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (source === 'Canvas' && !(u.hostname.endsWith('.instructure.com') || u.hostname === 'canvas.illinois.edu')) return '';
    if (source === 'PrairieLearn' && !(u.hostname === 'prairielearn.org' || u.hostname.endsWith('.prairielearn.org') || u.hostname === 'prairielearn.com' || u.hostname.endsWith('.prairielearn.com'))) return '';
    return u.href;
  } catch { return ''; }
}
export function validDate(value) {
  if (typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  if (!validDate(value.slice(0, 10))) return null;
  return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}
export function normalizeTask(task) {
  if (!task || typeof task !== 'object' || !SOURCES.includes(task.source)) throw new Error('Invalid coursework source.');
  const title = typeof task.title === 'string' ? task.title.trim().slice(0, 500) : '';
  const id = typeof task.id === 'string' ? task.id.slice(0, 500) : '';
  if (!title || !id) throw new Error('An assignment is missing its title or ID.');
  return { id, source: task.source, title, course: String(task.course || '').slice(0, 160), due: validDate(task.due),
    url: safeURL(task.url, task.source), dueText: String(task.dueText || '').slice(0, 1500),
    done: task.done === true, category: String(task.category || '').slice(0, 60),
    ...(typeof task.localDone === 'boolean' ? { localDone: task.localDone } : {}),
    ...(validDate(task.localDue) ? { localDue: validDate(task.localDue), sourceDue: validDate(task.sourceDue) } : {}) };
}
export function parseImport(data) {
  if (data?.format !== 'todo-coursework-v1' || !Array.isArray(data.tasks) || data.tasks.length > 3000) throw new Error('Choose a todo coursework export from the browser companion.');
  const tasks = data.tasks.map(normalizeTask);
  return [...new Map(tasks.map(task => [`${task.source}:${task.id}`, task])).values()];
}
export function mergeTasks(existing, incoming) {
  const map = new Map(existing.map(t => [`${t.source}:${t.id}`, t]));
  for (const task of incoming) {
    const key = `${task.source}:${task.id}`;
    const old = map.get(key);
    const localDone = old?.localDone ?? task.localDone;
    const localDue = old?.localDue || task.localDue;
    map.set(key, { ...old, ...task, done: localDone ?? task.done, localDone, sourceDue: Object.hasOwn(task, 'sourceDue') ? task.sourceDue : task.due, due: localDue || task.due, localDue });
  }
  return [...map.values()];
}
export function dueDate(value) { return value ? new Date(value.length === 10 ? value + 'T23:59:59' : value) : null; }
export function dueLabel(value, now = new Date()) {
  const date = dueDate(value);
  if (!date) return { label: 'No date', group: 'Needs a date', late: false };
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((day - start) / 86400000);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const time = value.length > 10 ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  return { label: label + (time ? ` · ${time}` : ''), group: +date < +now ? 'Overdue' : diff === 0 ? 'Today' : diff < 7 ? 'Coming up' : 'A little later', late: +date < +now };
}

export function courseworkSections(tasks, now = new Date()) {
  const pending = [], overdue = [], done = [];
  for (const task of tasks) {
    if (task.done) done.push(task);
    else if (dueLabel(task.due, now).late) overdue.push(task);
    else pending.push(task);
  }
  const dateOrder = (a, b) => (a.due ? +dueDate(a.due) : Infinity) - (b.due ? +dueDate(b.due) : Infinity) || a.title.localeCompare(b.title);
  const priority = task => task.due ? (task.source === 'PrairieLearn' ? 0 : 1) : 2;
  pending.sort((a, b) => priority(a) - priority(b) || dateOrder(a, b));
  overdue.sort((a, b) => -dateOrder(a, b));
  done.sort(dateOrder);
  return { pending, overdue, done };
}
