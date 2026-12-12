import { db } from './firebase.js';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { generateCode, normalizeCode } from './draw.js';
import { $, el, renderWishlist, copyText, personalLink, errorText } from './ui.js';

const STORAGE_KEY = 'secret-santa:codes';
let drawn = false;

// ---------- Коды, сохранённые на этом устройстве ----------

function loadSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveCode(code, name) {
  const list = loadSaved().filter((item) => item.code !== code);
  list.push({ code, name });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Приватный режим браузера: просто не запоминаем.
  }
  renderSaved();
}

function renderSaved() {
  const box = $('#saved-codes');
  const list = loadSaved();
  box.replaceChildren();
  if (!list.length) {
    box.hidden = true;
    return;
  }
  box.append(el('span', { class: 'saved-label', text: 'На этом устройстве:' }));
  for (const item of list) {
    box.append(
      el('button', {
        type: 'button',
        class: 'chip',
        text: item.name,
        onclick: () => {
          $('#code-input').value = item.code;
          lookup(item.code);
        },
      }),
    );
  }
  box.hidden = false;
}

// ---------- Вкладки ----------

function showTab(name) {
  const isJoin = name === 'join';
  $('#tab-join').setAttribute('aria-selected', String(isJoin));
  $('#tab-result').setAttribute('aria-selected', String(!isJoin));
  $('#panel-join').hidden = !isJoin;
  $('#panel-result').hidden = isJoin;
}

$('#tab-join').addEventListener('click', () => showTab('join'));
$('#tab-result').addEventListener('click', () => showTab('result'));

// ---------- Регистрация ----------

function showJoin(view) {
  $('#join-loading').hidden = view !== 'loading';
  $('#join-form').hidden = view !== 'form';
  $('#join-done').hidden = view !== 'done';
  $('#join-closed').hidden = view !== 'closed';
}

async function readDrawn() {
  const snap = await getDoc(doc(db, 'meta', 'state'));
  return snap.exists() && snap.data().drawn === true;
}

$('#join-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const nameInput = $('#join-name');
  const name = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, 40);
  const wishlist = $('#join-wishlist').value.trim().slice(0, 1000);
  const errorBox = $('#join-error');
  errorBox.textContent = '';

  if (!name) {
    errorBox.textContent = 'Напиши своё имя.';
    nameInput.focus();
    return;
  }

  const button = $('#join-submit');
  button.disabled = true;
  button.textContent = 'Записываем…';
  const code = generateCode();

  try {
    await setDoc(doc(db, 'participants', code), { name, wishlist, createdAt: serverTimestamp() });
    saveCode(code, name);
    $('#done-name').textContent = name;
    $('#done-code').textContent = code;
    $('#code-input').value = code;
    showJoin('done');
  } catch (err) {
    console.error(err);
    // Возможно, пока заполняли форму, организатор провёл жеребьёвку.
    if (err.code === 'permission-denied' && (await readDrawn().catch(() => false))) {
      drawn = true;
      showJoin('closed');
    } else {
      errorBox.textContent = errorText(err);
    }
  } finally {
    button.disabled = false;
    button.textContent = 'Я в деле!';
  }
});

$('#copy-code').addEventListener('click', () => copyText($('#done-code').textContent, 'Код скопирован'));
$('#copy-link').addEventListener('click', () =>
  copyText(personalLink($('#done-code').textContent), 'Ссылка скопирована'),
);
$('#join-another').addEventListener('click', () => {
  $('#join-form').reset();
  showJoin('form');
  $('#join-name').focus();
});

// ---------- Результат ----------

let current = null;

function resetResult() {
  $('#result-error').textContent = '';
  $('#result-wait').hidden = true;
  $('#result-gift').hidden = true;
  $('#result-reveal').hidden = true;
  $('#gift-open').classList.remove('open');
}

async function lookup(rawCode) {
  resetResult();
  const code = normalizeCode(rawCode);
  if (!code) {
    $('#result-error').textContent = 'Код выглядит как XXXX-XXXX: 8 букв и цифр. Проверь, нет ли опечатки.';
    return;
  }
  $('#code-input').value = code;

  const button = $('#code-submit');
  button.disabled = true;
  button.textContent = 'Ищем…';
  try {
    const [person, assignment] = await Promise.all([
      getDoc(doc(db, 'participants', code)),
      getDoc(doc(db, 'assignments', code)),
    ]);
    if (!person.exists()) {
      $('#result-error').textContent = 'Такого кода нет. Проверь буквы или спроси код у организатора.';
      return;
    }
    const name = person.data().name;
    saveCode(code, name);

    if (!assignment.exists()) {
      $('#wait-name').textContent = name;
      $('#result-wait').hidden = false;
      return;
    }

    current = assignment.data();
    $('#gift-name').textContent = name;
    $('#result-gift').hidden = false;
  } catch (err) {
    console.error(err);
    $('#result-error').textContent = errorText(err);
  } finally {
    button.disabled = false;
    button.textContent = 'Открыть';
  }
}

function reveal() {
  if (!current) return;
  $('#reveal-name').textContent = current.recipientName;
  const box = $('#reveal-wishlist');
  const wish = (current.recipientWishlist || '').trim();
  box.replaceChildren(
    wish ? renderWishlist(wish) : el('p', { class: 'muted', text: 'Вишлиста нет. Придётся включить фантазию ✨' }),
  );
  const gift = $('#gift-open');
  gift.classList.add('open');
  const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
  setTimeout(() => {
    $('#result-gift').hidden = true;
    $('#result-reveal').hidden = false;
  }, delay);
}

$('#code-form').addEventListener('submit', (event) => {
  event.preventDefault();
  lookup($('#code-input').value);
});
$('#gift-open').addEventListener('click', reveal);

// ---------- Старт ----------

async function init() {
  renderSaved();

  // Личная ссылка вида .../#code=XXXX-XXXX сразу открывает результат.
  const hashCode = new URLSearchParams(location.hash.slice(1)).get('code');
  if (hashCode) {
    history.replaceState(null, '', location.pathname + location.search);
    showTab('result');
    $('#code-input').value = hashCode;
    lookup(hashCode);
  }

  try {
    drawn = await readDrawn();
  } catch (err) {
    console.error(err);
    showJoin('none');
    const fatal = $('#join-fatal');
    fatal.textContent = errorText(err);
    fatal.hidden = false;
    return;
  }

  if (drawn) {
    showJoin('closed');
    if (!hashCode) {
      showTab('result');
      const saved = loadSaved();
      if (saved.length) $('#code-input').value = saved[saved.length - 1].code;
    }
  } else {
    showJoin('form');
  }
}

init();
