const clean = text => String(text || '').replace(/\s+/g, ' ').trim();
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
export function courseName(text) { const match = clean(text).toUpperCase().match(/\b([A-Z]{2,4})[\s_-]*(\d{3}[A-Z]?)\b/); return match ? `${match[1]} ${match[2]}` : clean(text).split(':')[0].slice(0, 120); }
export function discoverCourses(doc, origin) {
  if (doc.querySelector('input[type="password"]') || /\/auth\/login|\/login/.test(doc.querySelector('form')?.getAttribute('action') || '')) fail('needs_login', 'Sign in to PrairieLearn.');
  const links = new Map();
  for (const a of doc.querySelectorAll('a[href]')) {
    let url; try { url = new URL(a.getAttribute('href'), origin); } catch { continue; }
    const match = url.pathname.match(/^\/pl\/course_instance\/(\d+)(?:\/assessments)?\/?$/);
    if (url.origin !== origin || !match || a.closest('details')) continue;
    const name = courseName(a.textContent) || `Course ${match[1]}`;
    links.set(match[1], { id: match[1], name, url: `${origin}/pl/course_instance/${match[1]}/assessments` });
  }
  if (links.size > 60) fail('parse_error', 'Too many courses to read safely in one refresh.');
  // A changed or login page is not an empty semester.
  if (!links.size && !/No courses (?:found|loaded)|Join (?:a|your first) course/i.test(doc.body?.textContent || '')) fail('parse_error', 'Could not find the student course list.');
  return [...links.values()];
}
export function prairieDate(raw) {
  const match = clean(raw).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*\((CDT|CST|UTC|GMT)\)$/);
  if (!match) return null;
  const [hour,minute,second=0] = match[2].split(':').map(Number);
  if (hour>23 || minute>59 || second>59) return null;
  const [year, month, day] = match[1].split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.toISOString().slice(0,10) !== match[1]) return null;
  const offset = { CDT:'-05:00', CST:'-06:00', UTC:'+00:00', GMT:'+00:00' }[match[3]];
  const date = new Date(`${match[1]}T${match[2]}${offset}`);
  return Number.isFinite(+date) ? date.toISOString() : null;
}
export function parseAssessments(doc, origin, course) {
  const table = doc.querySelector('table[aria-label="Assessments"]');
  if (!table) fail(doc.querySelector('input[type="password"]') ? 'needs_login' : 'parse_error', 'PrairieLearn assessment markup could not be read.');
  const tasks = [];
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = row.querySelectorAll(':scope > td'); if (cells.length < 3) continue;
    const label = clean(cells[0].textContent), name = clean(cells[1].textContent); if (!name) continue;
    const href = cells[1].querySelector('a[href]')?.getAttribute('href');
    let url = course.url;
    if (href) { const parsed = new URL(href, origin); if (parsed.origin !== origin || !/^\/pl\/course_instance\/\d+\/assessment(?:_instance)?\/\d+\/?$/.test(parsed.pathname)) continue; url = parsed.href; }
    let due = null, dueText = clean(cells[2].textContent);
    const popover = cells[2].querySelector('[data-bs-content], [data-content]');
    const html = popover?.getAttribute('data-bs-content') || popover?.getAttribute('data-content');
    if (html) {
      const details = new DOMParser().parseFromString(html, 'text/html');
      const rules = [...details.querySelectorAll('tr')].map(r => [...r.querySelectorAll('td')].map(c => clean(c.textContent))).filter(r => r.length === 3);
      dueText += rules.map(r => ` | ${r[0].replace(/%$/, '')}% credit: ${r[1]} to ${r[2]}`).join('');
      const fullCredit = rules.filter(r => /^100(?:\.0+)?%?$/.test(r[0]));
      if (fullCredit.length === 1) due = prairieDate(fullCredit[0][2]);
    }
    tasks.push({ id: `${new URL(origin).hostname}:/pl/course_instance/${course.id}/assessments:${label || name}`, source: 'PrairieLearn',
      title: label ? `${label} · ${name}` : name, course: course.name, due, dueText: dueText || 'No deadline shown. Check the assessment for details.', url, done: false });
  }
  if (!tasks.length && table.querySelector('tbody td')) fail('parse_error', 'Assessment rows were present but could not be read.');
  return tasks;
}
