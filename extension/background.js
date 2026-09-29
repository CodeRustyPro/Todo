import { ORIGINS, APP_MATCHES, appURL, sourceFor, syncDue, mergeSnapshots, syncCanvas, syncPrairie } from './sync.mjs';
const KEY = 'todo-auto-coursework';
let syncing, creatingParser;
async function snapshot() { const stored = (await chrome.storage.local.get(KEY))[KEY]; return stored || { format:'todo-coursework-v1',tasks:[],sources:{},syncing:false }; }
async function publish(value) {
  await chrome.storage.local.set({ [KEY]:value });
  const tabs = await chrome.tabs.query({ url:APP_MATCHES });
  await Promise.allSettled(tabs.filter(t => appURL(t.url)).map(t => chrome.tabs.sendMessage(t.id,{ type:'coursework-state',snapshot:value })));
}
async function parse(message) {
  const contexts = await chrome.runtime.getContexts({ contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')] });
  if (!contexts.length) {
    if (!creatingParser) creatingParser = chrome.offscreen.createDocument({ url:'offscreen.html',reasons:['DOM_PARSER'],justification:'Read enrolled-course and assignment HTML from signed-in coursework sources.' }).finally(() => creatingParser = null);
    await creatingParser;
  }
  const result = await chrome.runtime.sendMessage({ target:'parser',...message });
  if (!result || result.error) throw Object.assign(new Error(result?.error || 'The page parser did not answer.'),{code:result?.code || 'parse_error'});
  return result.data;
}
async function sync(force = false) {
  if (syncing) return syncing;
  syncing = (async () => {
    const current = await snapshot(); const config = await chrome.storage.local.get('sourceOrigins');
    const selected = Object.keys(ORIGINS).filter(s => current.syncing || syncDue(current.sources[s]?.lastAttempt,current.sources[s]?.state,Date.now(),force));
    if (!selected.length) return;
    current.syncing = true;
    selected.forEach(source => current.sources[source] = { ...current.sources[source],state:'pending',lastAttempt:Date.now() });
    await publish(current);
    await Promise.all(selected.map(async source => {
      const preferred = config.sourceOrigins?.[source]; const origin = ORIGINS[source].includes(preferred) ? preferred : ORIGINS[source][0];
      try {
        const result = source === 'PrairieLearn' ? await syncPrairie(origin,parse) : await syncCanvas(origin);
        current.tasks = mergeSnapshots(current.tasks,result.tasks);
        current.sources[source] = { ...current.sources[source],state:result.state,lastSuccess:Date.now(),count:result.tasks.length,failedCourses:result.failedCourses || 0 };
      } catch(error) { current.sources[source] = { ...current.sources[source],state:error.code || 'network_error' }; }
    }));
    current.syncing = false; await publish(current);
  })().finally(() => { syncing = null; });
  return syncing;
}
async function start() { await chrome.alarms.create('coursework-refresh',{periodInMinutes:30}); await sync(); }
chrome.runtime.onInstalled.addListener(() => { start().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { start().catch(() => {}); });
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'coursework-refresh') sync().catch(() => {}); });
chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (sender.id !== chrome.runtime.id || message.target === 'parser') return;
  const popup = sender.url === chrome.runtime.getURL('popup.html');
  const app = sender.tab && appURL(sender.url);
  if (['get-coursework','refresh-coursework'].includes(message.type) && (popup || app)) {
    snapshot().then(value => { respond({ ...value,syncing:Boolean(syncing) }); sync(message.type === 'refresh-coursework').catch(() => {}); }); return true;
  }
  if (message.type === 'lms-seen' && sender.tab) {
    const source = sourceFor(sender.url); if (!source) return;
    (async () => {
      const { sourceOrigins = {} } = await chrome.storage.local.get('sourceOrigins'); sourceOrigins[source] = new URL(sender.url).origin;
      await chrome.storage.local.set({ sourceOrigins }); respond({ok:true}); await sync(true);
    })().catch(() => respond({ok:false})); return true;
  }
});
