import { app, db } from './firebase.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { makePairs } from './draw.js';
import { $, el, copyText, personalLink, errorText, formatDate, plural, toast } from './ui.js';

const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

let people = [];
let gameState = { drawn: false };
let unsubscribers = [];
let busy = false;

// ---------- Вход ----------

function showAuth(view) {
  $('#auth-loading').hidden = view !== 'loading';
  $('#auth-signin').hidden = view !== 'signin';
  $('#auth-denied').hidden = view !== 'denied';
  $('#admin').hidden = view !== 'admin';
}

function authErrorText(err) {
  switch (err && err.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Браузер заблокировал окно входа. Разреши всплывающие окна для этого сайта и попробуй снова.';
    case 'auth/unauthorized-domain':
      return `Домен ${location.hostname} не разрешён. Добавь его в Firebase → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Вход через Google выключен. Включи его в Firebase → Authentication → Sign-in method.';
    default:
      return 'Не получилось войти. Попробуй ещё раз.';
  }
}

$('#btn-signin').addEventListener('click', async () => {
  $('#auth-error').textContent = '';
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    console.error(err);
    $('#auth-error').textContent = authErrorText(err);
  }
});

$('#btn-signout').addEventListener('click', () => signOut(auth));
$('#btn-signout-denied').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  unsubscribers.forEach((stop) => stop());
  unsubscribers = [];

  if (!user) {
    showAuth('signin');
    return;
  }

  // Кто организатор, решают правила Firestore: если список участников
  // прочитать не дали, значит этот аккаунт не организатор.
  $('#auth-loading').textContent = 'Проверяем доступ…';
  showAuth('loading');
  subscribe(user);
});

// ---------- Данные ----------

function showDataError(err) {
  console.error(err);
  $('#admin-error').textContent = errorText(err);
}

function subscribe(user) {
  $('#admin-error').textContent = '';
  let admitted = false;

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'participants'), orderBy('createdAt')),
      (snap) => {
        people = snap.docs.map((d) => ({ code: d.id, name: d.data().name, wishlist: d.data().wishlist || '' }));
        if (!admitted) {
          admitted = true;
          $('#admin-email').textContent = user.email;
          showAuth('admin');
        }
        render();
      },
      (err) => {
        if (!admitted && err.code === 'permission-denied') {
          console.error(err);
          $('#denied-email').textContent = user.email || 'без email';
          showAuth('denied');
          return;
        }
        showAuth('admin');
        showDataError(err);
      },
    ),
    onSnapshot(
      doc(db, 'meta', 'state'),
      (snap) => {
        gameState = snap.exists() ? snap.data() : { drawn: false };
        render();
      },
      showDataError,
    ),
  );
}

// ---------- Отрисовка ----------

function render() {
  const drawn = gameState.drawn === true;
  const n = people.length;

  $('#stat-count').textContent = String(n);
  $('#stat-count-label').textContent = plural(n, 'участник', 'участника', 'участников');

  const status = $('#stat-status');
  status.textContent = drawn ? 'Проведена' : 'Открыта';
  status.className = `stat-value ${drawn ? 'ok' : 'open'}`;
  const when = formatDate(gameState.drawnAt);
  $('#stat-status-label').textContent = drawn ? `жеребьёвка${when ? ` · ${when}` : ''}` : 'регистрация';

  const mismatch = $('#mismatch');
  if (drawn && typeof gameState.count === 'number' && gameState.count !== n) {
    mismatch.textContent =
      `В жеребьёвке было ${gameState.count}, а сейчас в списке ${n}. ` +
      'Кто-то остался без пары: сбрось жеребьёвку и раскинь Сант заново.';
    mismatch.hidden = false;
  } else {
    mismatch.hidden = true;
  }

  const drawBtn = $('#btn-draw');
  drawBtn.disabled = busy || drawn || n < 2;
  drawBtn.hidden = drawn;
  $('#btn-reset').hidden = !drawn;
  $('#btn-reset').disabled = busy;

  let hint;
  if (drawn) {
    hint = 'Санты распределены. Каждый узнает своего получателя по личному коду на главной. Ты тоже: пары не видны даже здесь.';
  } else if (n < 2) {
    hint = 'Нужно хотя бы 2 участника.';
  } else if (n === 2) {
    hint = 'Двое участников просто подарят подарки друг другу.';
  } else {
    hint = 'После жеребьёвки регистрация закроется. Пары не увидит никто, даже ты.';
  }
  $('#draw-hint').textContent = hint;

  $('#list-empty').hidden = n > 0;
  $('#list').replaceChildren(...people.map((p, i) => renderPerson(p, i, drawn)));
}

function renderPerson(p, index, drawn) {
  return el(
    'li',
    { class: 'person' },
    el('span', { class: 'person-name' }, el('span', { class: 'person-num', text: `${index + 1}.` }), p.name),
    drawn
      ? null
      : el('button', {
          type: 'button',
          class: 'icon-btn',
          'aria-label': `Удалить ${p.name}`,
          text: 'Удалить',
          onclick: () => removePerson(p),
        }),
    el(
      'div',
      { class: 'person-code-row' },
      el('span', { class: 'person-code', text: p.code }),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Копировать код',
        onclick: () => copyText(p.code, `Код ${p.name} скопирован`),
      }),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Копировать ссылку',
        onclick: () => copyText(personalLink(p.code), `Ссылка для ${p.name} скопирована`),
      }),
    ),
    el('p', { class: p.wishlist ? 'person-wish' : 'person-wish empty', text: p.wishlist || 'без вишлиста' }),
  );
}

// ---------- Подтверждение ----------

function ask(title, text, okLabel) {
  const dialog = $('#confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    let result = false;
    $('#confirm-ok').onclick = () => {
      result = true;
      dialog.close();
    };
    $('#confirm-cancel').onclick = () => dialog.close();
    dialog.onclose = () => resolve(result);
    dialog.showModal();
  });
}

async function withBusy(task) {
  busy = true;
  render();
  $('#admin-error').textContent = '';
  try {
    await task();
  } catch (err) {
    showDataError(err);
  } finally {
    busy = false;
    render();
  }
}

// ---------- Действия ----------

async function removePerson(p) {
  const ok = await ask(`Удалить ${p.name}?`, `Код ${p.code} перестанет работать. Это нельзя отменить.`, 'Удалить');
  if (!ok) return;
  await withBusy(async () => {
    await deleteDoc(doc(db, 'participants', p.code));
    toast(`${p.name} удалён(а) из списка`);
  });
}

$('#btn-draw').addEventListener('click', async () => {
  const n = people.length;
  const ok = await ask(
    'Раскинуть Сант?',
    `${n} ${plural(n, 'участник получит', 'участника получат', 'участников получат')} своих подопечных. ` +
      'Регистрация закроется. Кто кому дарит, не увидит никто, даже ты.',
    'Раскинуть',
  );
  if (!ok) return;

  await withBusy(async () => {
    // Берём свежий список прямо перед жеребьёвкой.
    const snap = await getDocs(collection(db, 'participants'));
    const list = snap.docs.map((d) => ({ code: d.id, name: d.data().name, wishlist: d.data().wishlist || '' }));
    const pairs = makePairs(list);

    const batch = writeBatch(db);
    for (const { giver, receiver } of pairs) {
      batch.set(doc(db, 'assignments', giver.code), {
        recipientName: receiver.name,
        recipientWishlist: receiver.wishlist,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'meta', 'state'), { drawn: true, drawnAt: serverTimestamp(), count: pairs.length });
    await batch.commit();
    toast('Готово! Санты распределены 🎅');
  });
});

$('#btn-reset').addEventListener('click', async () => {
  const ok = await ask(
    'Сбросить жеребьёвку?',
    'Все пары удалятся, а регистрация снова откроется. Новая жеребьёвка даст другие пары: ' +
      'если кто-то уже посмотрел результат, ему выпадет другой человек.',
    'Сбросить',
  );
  if (!ok) return;

  await withBusy(async () => {
    const snap = await getDocs(collection(db, 'assignments'));
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    batch.set(doc(db, 'meta', 'state'), { drawn: false, count: 0, resetAt: serverTimestamp() });
    await batch.commit();
    toast('Жеребьёвка сброшена, регистрация открыта');
  });
});
