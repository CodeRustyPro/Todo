const homes = { PrairieLearn:'https://us.prairielearn.com/pl/',Canvas:'https://canvas.illinois.edu/login' };
function render(snapshot) {
  document.querySelector('#sources').replaceChildren();
  for (const source of Object.keys(homes)) {
    const info=snapshot.sources?.[source] || {}, row=document.createElement('div'); row.className='source';
    const words={ok:'Up to date',pending:'Checking…',needs_login:'Sign in needed',network_error:'Could not connect',parse_error:'Could not read page',partial:'Some courses need a look'};
    row.textContent=`${source} · ${words[info.state] || 'Waiting to sync'}`;
    if (info.state==='needs_login' || info.state==='parse_error') {const a=document.createElement('a');a.href=homes[source];a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open ↗';row.append(a);}
    document.querySelector('#sources').append(row);
  }
  document.querySelector('#refresh').disabled=Boolean(snapshot.syncing);
  document.querySelector('#status').textContent=snapshot.syncing?'Checking your classes…':'Refreshes every 30 minutes while the browser is running.';
}
async function request(force=false) {try{render(await chrome.runtime.sendMessage({type:force?'refresh-coursework':'get-coursework'}));}catch{document.querySelector('#status').textContent='Reload the companion on the Extensions page.';}}
document.querySelector('#open').onclick=()=>chrome.tabs.create({url:'https://coderustypro.github.io/Todo/'});
document.querySelector('#refresh').onclick=()=>request(true);
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local' && changes['todo-auto-coursework'])render(changes['todo-auto-coursework'].newValue);});
request();
