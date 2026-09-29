// Run with a dedicated browser profile at --remote-debugging-port=9223 and a server at :8765.
// This clears only the test origin's data in that dedicated profile.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const target = await fetch('http://127.0.0.1:9223/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const waiting = new Map(), errors = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const p = waiting.get(m.id); waiting.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
function call(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; }
const pause = ms => new Promise(r => setTimeout(r, ms));
try {
  await call('Runtime.enable'); await call('Page.enable'); await call('Network.enable'); await call('Network.setCacheDisabled', {cacheDisabled:true});
  await call('Storage.clearDataForOrigin', { origin: 'http://127.0.0.1:8765', storageTypes: 'all' });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: 'http://127.0.0.1:8765/' }); await pause(1000);
  assert.equal(await evaluate(`document.querySelector('#courseworkDock').open`), false);
  await evaluate(`document.querySelector('#settingsButton').click()`);
  assert.equal(await evaluate(`document.querySelector('#settingsDialog').open`),true);
  assert.equal(await evaluate(`document.querySelector('#apiUrl').value`),'https://todo-gemini-jade.vercel.app');
  await evaluate(`document.querySelector('[data-close="settingsDialog"]').click()`);
  assert.equal(await evaluate(`document.querySelector('#settingsDialog').open`),false);

  await evaluate(`document.querySelector('#note').value='Robotics meeting tomorrow';document.querySelector('#note').dispatchEvent(new Event('input'));document.querySelector('#note').focus()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',modifiers:8});
  assert.equal(await evaluate(`document.querySelector('#note').hidden`),true);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',modifiers:8});
  assert.equal(await evaluate(`document.querySelector('#note').value`),'Robotics meeting tomorrow');
  await evaluate(`localStorage.setItem('todo-api-url','http://127.0.0.1:8765');window.fetch=async()=>{await new Promise(r=>setTimeout(r,200));return new Response(JSON.stringify({tasks:[{title:'Robotics meeting',category:'Extracurricular',due:null}]}),{status:200,headers:{'Content-Type':'application/json'}})}`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter'});
  await evaluate(`document.querySelector('#note').value='Keep this newer draft';document.querySelector('#note').dispatchEvent(new Event('input'))`);
  await pause(500);
  assert.match(await evaluate(`document.querySelector('#assignments').textContent`),/Robotics meeting/);
  assert.equal(await evaluate(`document.querySelector('#note').value`),'Keep this newer draft');
  const payload={format:'todo-coursework-v1',tasks:[{id:'fixture',source:'PrairieLearn',title:'HW 4',course:'MATH 257',due:null,url:'https://us.prairielearn.com/pl/course_instance/1/assessment/2'}],sources:{PrairieLearn:{state:'ok'}}};
  await evaluate(`window.postMessage({type:'todo-companion-state',snapshot:${JSON.stringify(payload)}},location.origin)`);await pause(200);
  assert.equal(await evaluate(`document.querySelector('#reviewDialog').open`),false);
  assert.match(await evaluate(`document.querySelector('#courseworkItems').textContent`),/HW 4/);
  assert.equal(await evaluate(`document.querySelector('#note').value`),'Keep this newer draft');
  await evaluate(`window.postMessage({type:'todo-companion-state',snapshot:${JSON.stringify(payload)}},location.origin)`);await pause(200);
  assert.equal(await evaluate(`document.querySelectorAll('#courseworkItems .task').length`),1);
  await call('Page.reload');await pause(500);
  assert.equal(await evaluate(`document.querySelector('#note').value`),'Keep this newer draft');
  assert.match(await evaluate(`document.querySelector('#assignments').textContent`),/Robotics meeting/);
  await fs.writeFile('/private/tmp/todo-desktop.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
  const due=await evaluate(`(async()=>{const {parseAssessments}=await import('/extension/parsers.mjs');const doc=new DOMParser().parseFromString('<table aria-label="Assessments"><tbody><tr><td>HW 1</td><td>Vectors</td><td><button></button></td></tr></tbody></table>','text/html');doc.querySelector('button').setAttribute('data-bs-content','<table><tr><td>100</td><td>—</td><td>2026-10-05 23:59:00 (CDT)</td></tr></table>');return parseAssessments(doc,'https://us.prairielearn.com',{id:'1',name:'MATH 257',url:'https://us.prairielearn.com/pl/course_instance/1/assessments'})[0].due})()`);
  assert.equal(due,'2026-10-06T04:59:00.000Z');
  assert.deepEqual(errors,[]);
  console.log('PASS: mode shortcut, draft preservation, Enter extraction, automatic sync, deduplication, persistence, mobile layout, PrairieLearn DOM parsing, no browser exceptions.');
} finally { ws.close(); }
