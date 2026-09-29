(function (root) {
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const TASK_WORDS = /\b(?:todo|to do|need to|have to|remember to|finish|submit|turn in|work on|study|review|read|write|email|call|schedule|prepare|catch\s*up|catchup|homework|hw\s*\d*|assignment|quiz|exam|midterm|project|lab|lecture|lectures|potd|problem(?:s)? of the day|deadline|due)\b/i;
  const NON_TASK = /\b(?:office hours?|meeting|event|birthday)\b/i;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  function dateOnly(value) {
    if (typeof value !== 'string' || !ISO.test(value)) return null;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? value : null;
  }
  function localISO(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function extractDate(text, now = new Date()) {
    const lower = text.toLowerCase();
    const explicit = lower.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
    if (explicit) return dateOnly(`${explicit[1]}-${explicit[2].padStart(2, '0')}-${explicit[3].padStart(2, '0')}`);
    const named = lower.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d{2}))?\b/);
    if (named) {
      const y = named[3] ? Number(named[3]) : now.getFullYear();
      const date = new Date(y, MONTHS[named[1].slice(0, 3)], Number(named[2]));
      return date.getMonth() === MONTHS[named[1].slice(0, 3)] ? localISO(date) : null;
    }
    const relative = lower.match(/\b(today|tomorrow|tmr)\b/);
    if (relative) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (relative[1] !== 'today') date.setDate(date.getDate() + 1);
      return localISO(date);
    }
    const weekday = lower.match(/\b(?:next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\b/);
    if (weekday) {
      const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      const target = days.indexOf(weekday[1].slice(0, 3));
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      date.setDate(date.getDate() + ((target - date.getDay() + 7) % 7 || 7));
      return localISO(date);
    }
    return null;
  }
  function extractCourse(text) {
    const match = text.match(/\b([A-Za-z]{2,5})\s*-?\s*(\d{2,4}[A-Za-z]?)\b/);
    if (match && !MONTHS.hasOwnProperty(match[1].toLowerCase().slice(0, 3))) return `${match[1].toUpperCase()} ${match[2].toUpperCase()}`;
    if (/\blin(?:ear)?\s+alg(?:ebra)?\b/i.test(text)) return 'Linear Algebra';
    return null;
  }
  function interpret(text, now = new Date()) {
    const trimmed = text.trim();
    if (!trimmed) return { task: false, due: null, course: null };
    const due = extractDate(trimmed, now);
    const course = extractCourse(trimmed);
    const task = TASK_WORDS.test(trimmed) && !(NON_TASK.test(trimmed) && !/\b(?:schedule|prepare|email|call|need to|remember to)\b/i.test(trimmed));
    return { task, due, course };
  }
  const api = { interpret, extractDate, extractCourse, dateOnly };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NoteParser = api;
})(globalThis);
