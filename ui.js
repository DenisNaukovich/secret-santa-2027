// Small UI helpers. User-provided text is only ever inserted via textContent.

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

// Wishlist text: line breaks are kept (via CSS), links become clickable.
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

export async function copyText(text, doneMessage = 'Copied') {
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

// A link that takes a participant straight to their result.
export function personalLink(code) {
  const base = new URL('./', location.href);
  return `${base.href}#code=${code}`;
}

export function errorText(err) {
  const code = err && err.code;
  if (code === 'permission-denied') {
    return "No access to the database. If you're the organizer, check that the Firestore rules are published.";
  }
  if (code === 'unavailable') return "Can't reach the server. Check your connection and try again.";
  if (code === 'not-found') return 'Firestore database not found. Create it in the Firebase console.';
  return 'Something went wrong. Please try again in a moment.';
}

export function formatDate(ts) {
  if (!ts || typeof ts.toDate !== 'function') return '';
  return ts.toDate().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function plural(n, one, many) {
  return n === 1 ? one : many;
}
