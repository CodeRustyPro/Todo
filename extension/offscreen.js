import { discoverCourses, parseAssessments } from './parsers.mjs';
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message.target !== 'parser') return;
  try {
    const { kind, html, origin, course } = message;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const data = kind === 'courses' ? discoverCourses(doc,origin) : parseAssessments(doc,origin,course);
    respond({ data });
  } catch(error) { respond({ error:error.message, code:error.code || 'parse_error' }); }
});
