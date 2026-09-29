(() => {
  if (!document.querySelector('meta[name="todo-companion"][content="v2"]')) return;
  function deliver(snapshot) { if (snapshot) window.postMessage({type:'todo-companion-state',snapshot},location.origin); }
  let lastRequest = 0;
  function request(force = false) {
    if (Date.now()-lastRequest < 1000) return; lastRequest=Date.now();
    chrome.runtime.sendMessage({type:force?'refresh-coursework':'get-coursework'}).then(deliver).catch(() => {});
  }
  chrome.runtime.onMessage.addListener(message => { if (message.type === 'coursework-state') deliver(message.snapshot); });
  window.addEventListener('message',event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.type === 'todo-companion-ready') request();
    if (event.data?.type === 'todo-companion-refresh') request(true);
  });
  request();
})();
