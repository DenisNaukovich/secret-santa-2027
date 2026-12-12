// Мелкие помощники для интерфейса. Пользовательский текст вставляется только через textContent.

export const $ = (sel, root = document) => root.querySelector(sel);

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Текст вишлиста: переносы строк сохраняются (CSS), ссылки становятся кликабельными.
export function renderWishlist(text) {
  const box = el('div', { class: 'wishlist-text' });
  const urlRe = /(https?:\/\/[^\s<>"']+)/g;
  let last = 0;
  for (const match of text.matchAll(urlRe)) {
    const url = match[0].replace(/[.,;:!?)]+$/, '');
    box.append(text.slice(last, match.index));
    box.append(el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: url }));
    last = match.index + url.length;
  }
  box.append(text.slice(last));
  return box;
}

let toastTimer;
export function toast(message) {
  let node = $('#toast');
  if (!node) {
    node = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(node);
  }
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

export async function copyText(text, doneMessage = 'Скопировано') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = el('textarea', { readonly: true });
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  toast(doneMessage);
}

// Ссылка, по которой участник сразу попадает на свой результат.
export function personalLink(code) {
  const base = new URL('./', location.href);
  return `${base.href}#code=${code}`;
}

export function errorText(err) {
  const code = err && err.code;
  if (code === 'permission-denied') {
    return 'Нет доступа к базе. Если ты организатор — проверь, что правила Firestore опубликованы.';
  }
  if (code === 'unavailable') return 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.';
  if (code === 'not-found') return 'База Firestore не найдена. Её нужно создать в Firebase Console.';
  return 'Что-то пошло не так. Попробуй ещё раз чуть позже.';
}

export function formatDate(ts) {
  if (!ts || typeof ts.toDate !== 'function') return '';
  return ts.toDate().toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

export function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
