// Language belongs to the viewer. Never walk or translate board content.
const storageKey = 'meluet.language';
const stores = ['localStorage', 'sessionStorage'];
function preferredLanguage() {
  for (const storage of stores) {
    try {
      const saved = globalThis[storage]?.getItem(storageKey);
      if (saved === 'en' || saved === 'ru') return saved;
    } catch { /* Storage can be disabled. */ }
  }
  return 'en';
}

export const lang = preferredLanguage();
export const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
export const tr = (english, russian) => lang === 'ru' ? russian : english;

// Only static labels declared in the shell participate, before icons are added.
if (typeof document !== 'undefined') {
  document.documentElement.lang = lang;
  if (lang === 'ru') {
    for (const el of document.querySelectorAll('[data-ru]')) el.textContent = el.dataset.ru;
    for (const attr of ['aria-label', 'title', 'data-tip']) {
      const source = 'data-ru-' + attr;
      for (const el of document.querySelectorAll('[' + source + ']')) {
        el.setAttribute(attr, el.getAttribute(source));
      }
    }
  }
}

let writes = 0;
export async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('X-Meluet-Language', lang);
  const writing = options.method === 'POST' && !url.startsWith('/api/presence');
  if (writing) writes++;
  try {
    return await fetch(url, {...options, headers});
  } finally {
    if (writing) writes--;
  }
}

export function setupLanguageMenu({canReload, toast}) {
  const menu = document.getElementById('interface-language');
  menu.value = lang;
  menu.addEventListener('change', () => {
    const next = menu.value;
    menu.value = lang;
    if (next === lang || !['en', 'ru'].includes(next)) return;
    if (writes || !canReload() || document.querySelector('dialog[open]') ||
        !window.dispatchEvent(new Event('meluet-before-language-change', {cancelable: true}))) {
      toast(tr('Finish editing and save your changes before switching languages.',
        'Завершите редактирование и сохраните изменения перед сменой языка.'));
      return;
    }
    for (const storage of stores) {
      try {
        window[storage].setItem(storageKey, next);
        if (preferredLanguage() === next) {
          window.location.reload();
          return;
        }
      } catch { /* Try tab storage if site storage is blocked. */ }
    }
    toast(tr('Allow site storage to change the language.',
      'Разрешите сайту сохранять данные, чтобы сменить язык.'));
  });
}
