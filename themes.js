(() => {
  const themes = [
    { id: 'paper', name: 'Paper', color: '#faf9f6', accent: '#70805c' },
    { id: 'sage', name: 'Sage', color: '#edf2e9', accent: '#536b47' },
    { id: 'ocean', name: 'Ocean', color: '#edf3f7', accent: '#476e8c' },
    { id: 'rose', name: 'Rose', color: '#faf0ee', accent: '#99605e' },
    { id: 'lavender', name: 'Lavender', color: '#f2eff8', accent: '#78618f' },
    { id: 'midnight', name: 'Midnight', color: '#1c2229', accent: '#aec8b0' },
  ];
  const normalize = value => themes.find(t => t.id === value) || themes[0];
  let selected = themes[0];
  try { selected = normalize(localStorage.getItem('todo-theme')); } catch {}
  function apply(theme) {
    selected = theme;
    document.documentElement.dataset.theme = theme.id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.color);
    document.querySelectorAll('input[name="theme"]').forEach(input => { input.checked = input.value === theme.id; });
  }
  apply(selected);
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('#themeChoices');
    if (!host) return;
    for (const theme of themes) {
      const label = document.createElement('label'); label.className = 'theme-option';
      const input = document.createElement('input'); input.type = 'radio'; input.name = 'theme'; input.value = theme.id; input.checked = selected.id === theme.id;
      const swatch = document.createElement('span'); swatch.className = 'theme-swatch'; swatch.style.background = theme.color; swatch.style.color = theme.accent; swatch.textContent = 'Aa'; swatch.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span'); name.textContent = theme.name;
      input.addEventListener('change', () => {
        if (!input.checked) return;
        apply(theme);
        try { localStorage.setItem('todo-theme', theme.id); document.querySelector('#themeStatus').textContent = 'Saved on this device.'; }
        catch { document.querySelector('#themeStatus').textContent = 'Applied for now. Browser storage is unavailable.'; }
      });
      label.append(input, swatch, name); host.append(label);
    }
  });
  window.addEventListener('storage', event => { if (event.key === 'todo-theme' || event.key === null) apply(normalize(event.newValue)); });
})();
