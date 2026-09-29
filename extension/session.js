// A normal source navigation (including returning from sign-in) wakes the sync worker.
chrome.runtime.sendMessage({type:'lms-seen'}).catch(() => {});
