export const ORIGINS = {
  PrairieLearn: ['https://us.prairielearn.com', 'https://us.prairielearn.org'],
  Canvas: ['https://canvas.illinois.edu', 'https://illinois.instructure.com'],
};
export const APP_MATCHES = ['https://shahdev.me/Todo/*','https://www.shahdev.me/Todo/*','https://coderustypro.github.io/Todo/*','https://coderustypro.github.io/todo/*','http://localhost/*','http://127.0.0.1/*'];
export function appURL(raw) { try { const u = new URL(raw); return (u.protocol === 'https:' && ['coderustypro.github.io','shahdev.me','www.shahdev.me'].includes(u.hostname) && /^\/(?:Todo|todo)\//.test(u.pathname)) || (u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname)); } catch { return false; } }
export function sourceFor(raw) { try { const origin = new URL(raw).origin; return Object.keys(ORIGINS).find(source => ORIGINS[source].includes(origin)); } catch { return undefined; } }
export function syncDue(lastAttempt, state, now = Date.now(), force = false) { return !lastAttempt || now - lastAttempt >= (force || state === 'needs_login' ? 10000 : 300000); }
export function mergeSnapshots(existing, incoming) { const map = new Map(existing.map(t => [`${t.source}:${t.id}`,t])); incoming.forEach(t => map.set(`${t.source}:${t.id}`,t)); return [...map.values()]; }
function fail(code, text) { throw Object.assign(new Error(text), { code }); }
export async function readPage(url, origin, request = fetch) {
  const parsed = new URL(url); if (parsed.origin !== origin || !sourceFor(origin)) fail('parse_error', 'Unexpected source URL.');
  let response;
  try { response = await request(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { Accept: parsed.pathname.startsWith('/api/') ? 'application/json' : 'text/html' } }); }
  catch { fail('network_error', 'The course site did not answer.'); }
  if ([401,403].includes(response.status)) fail('needs_login', 'Sign in to the course site again.');
  if (!response.ok) fail('network_error', 'The course site did not answer.');
  const final = new URL(response.url || url);
  if (final.origin !== origin || /\/(?:login|auth)(?:\/|$)/.test(final.pathname)) fail('needs_login', 'Sign in to the course site again.');
  if (Number(response.headers.get('content-length')) > 8e6) fail('parse_error', 'The source page is unexpectedly large.');
  const text = await response.text(); if (text.length > 8e6) fail('parse_error', 'The source page is unexpectedly large.');
  return { text, link: response.headers.get('link') || '' };
}
export async function syncCanvas(origin, request = fetch) {
  const now = Date.now();
  let next = `${origin}/api/v1/planner/items?per_page=100&start_date=${encodeURIComponent(new Date(now-30*86400000).toISOString())}&end_date=${encodeURIComponent(new Date(now+180*86400000).toISOString())}`;
  const seen = new Set(), items = [], started = Date.now();
  while (next) {
    if (Date.now() - started > 120000 || seen.has(next) || seen.size >= 40) fail('parse_error', 'Canvas returned incomplete pagination.');
    seen.add(next); const page = await readPage(next, origin, request);
    let data; try { data = JSON.parse(page.text); } catch { fail('needs_login', 'Sign in to Canvas.'); }
    if (!Array.isArray(data)) fail('parse_error', 'Canvas planner could not be read.');
    items.push(...data);
    next = page.link.split(',').map(p => p.match(/<([^>]+)>;\s*rel="next"/)).find(Boolean)?.[1] || '';
    if (next) { const u = new URL(next, origin); if (u.origin !== origin || u.pathname !== '/api/v1/planner/items') fail('parse_error','Unexpected pagination URL.'); next = u.href; }
  }
  const tasks = items.filter(i => ['assignment','quiz','discussion_topic','sub_assignment','peer_review_sub_assignment'].includes(i.plannable_type)).map(i => ({
    id: `${new URL(origin).hostname}:${i.course_id}:${i.plannable_type}:${i.plannable_id}`, source:'Canvas', title:i.plannable?.title || i.plannable?.name || 'Untitled assignment',
    course:i.context_name || `Course ${i.course_id}`, due:i.plannable?.due_at || null, url:i.html_url ? new URL(i.html_url,origin).href : '', dueText:'',
    done:i.planner_override?.marked_complete === true || i.submissions?.submitted === true || i.submissions?.excused === true,
  }));
  return { tasks, state:'ok' };
}
export async function syncPrairie(origin, parse, request = fetch) {
  const home = await readPage(origin+'/pl/',origin,request);
  const courses = await parse({ kind:'courses', html:home.text, origin });
  if (!Array.isArray(courses) || courses.length > 60) fail('parse_error','Could not discover enrolled courses.');
  const tasks = [], errors = [], started = Date.now();
  // Each source request is bounded, and each course failure is isolated.
  for (let i=0;i<courses.length;i+=3) {
    if (Date.now() - started > 120000) { errors.push(...courses.slice(i).map(() => Object.assign(new Error("Refresh timed out."), {code:"network_error"}))); break; }
    await Promise.all(courses.slice(i,i+3).map(async course => {
      try { const page = await readPage(course.url,origin,request); const found = await parse({ kind:'assessments',html:page.text,origin,course }); tasks.push(...found); }
      catch (error) { errors.push(error); }
    }));
  }
  if (courses.length && errors.length === courses.length) throw errors[0];
  return { tasks, state:errors.length ? 'partial' : 'ok', courseCount:courses.length, failedCourses:errors.length };
}
