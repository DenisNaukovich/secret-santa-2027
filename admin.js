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

// ---------- Sign-in ----------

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
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
      return `The domain ${location.hostname} isn't authorized. Add it in Firebase → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Google sign-in is turned off. Enable it in Firebase → Authentication → Sign-in method.';
    default:
      return "Couldn't sign in. Please try again.";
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

  // The Firestore rules decide who the organizer is: if this account
  // isn't allowed to list participants, it isn't the organizer.
  $('#auth-loading').textContent = 'Checking access…';
  showAuth('loading');
  subscribe(user);
});

// ---------- Data ----------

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
          $('#denied-email').textContent = user.email || 'no email';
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

// ---------- Rendering ----------

function render() {
  const drawn = gameState.drawn === true;
  const n = people.length;

  $('#stat-count').textContent = String(n);
  $('#stat-count-label').textContent = plural(n, 'participant', 'participants');

  const status = $('#stat-status');
  status.textContent = drawn ? 'Done' : 'Open';
  status.className = `stat-value ${drawn ? 'ok' : 'open'}`;
  const when = formatDate(gameState.drawnAt);
  $('#stat-status-label').textContent = drawn ? `draw${when ? ` · ${when}` : ''}` : 'sign-ups';

  const mismatch = $('#mismatch');
  if (drawn && typeof gameState.count === 'number' && gameState.count !== n) {
    mismatch.textContent =
      `The draw included ${gameState.count}, but the list now has ${n}. ` +
      'Someone is left without a match: reset the draw and run it again.';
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
    hint =
      'Santas are assigned. Everyone finds out their giftee with their personal code on the home page. ' +
      "So do you: matches aren't shown even here.";
  } else if (n < 2) {
    hint = 'You need at least 2 participants.';
  } else if (n === 2) {
    hint = 'With two participants, they simply give gifts to each other.';
  } else {
    hint = 'Sign-ups close after the draw. No one will see the matches, not even you.';
  }
  $('#draw-hint').textContent = hint;

  $('#list-empty').hidden = n > 0;
  $('#list').replaceChildren(...people.map((p, i) => renderPerson(p, i, drawn)));
}

function renderPerson(p, index, drawn) {
  return el(
    'li',
    { class: 'person' },
    el(
      'span',
      { class: 'person-name' },
      el('span', { class: 'person-num', text: String(index + 1).padStart(2, '0') }),
      p.name,
    ),
    drawn
      ? null
      : el('button', {
          type: 'button',
          class: 'icon-btn',
          'aria-label': `Remove ${p.name}`,
          text: 'Remove',
          onclick: () => removePerson(p),
        }),
    el(
      'div',
      { class: 'person-code-row' },
      el('span', { class: 'person-code', text: p.code }),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Copy code',
        onclick: () => copyText(p.code, `${p.name}'s code copied`),
      }),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        text: 'Copy link',
        onclick: () => copyText(personalLink(p.code), `Link for ${p.name} copied`),
      }),
    ),
    el('p', { class: p.wishlist ? 'person-wish' : 'person-wish empty', text: p.wishlist || 'no wishlist' }),
  );
}

// ---------- Confirmation ----------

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

// ---------- Actions ----------

async function removePerson(p) {
  const ok = await ask(`Remove ${p.name}?`, `Code ${p.code} will stop working. This can't be undone.`, 'Remove');
  if (!ok) return;
  await withBusy(async () => {
    await deleteDoc(doc(db, 'participants', p.code));
    toast(`${p.name} was removed from the list`);
  });
}

$('#btn-draw').addEventListener('click', async () => {
  const n = people.length;
  const ok = await ask(
    'Draw names?',
    `${n} ${plural(n, 'participant', 'participants')} will each get someone to give a gift to. ` +
      "Sign-ups will close. No one will see who's giving to whom, not even you.",
    'Draw',
  );
  if (!ok) return;

  await withBusy(async () => {
    // Take a fresh list right before the draw.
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
    toast('Done! Santas are assigned 🎅');
  });
});

$('#btn-reset').addEventListener('click', async () => {
  const ok = await ask(
    'Reset the draw?',
    'All matches will be deleted and sign-ups will reopen. A new draw gives new matches: ' +
      'anyone who already saw their result will get a different person.',
    'Reset',
  );
  if (!ok) return;

  await withBusy(async () => {
    const snap = await getDocs(collection(db, 'assignments'));
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    batch.set(doc(db, 'meta', 'state'), { drawn: false, count: 0, resetAt: serverTimestamp() });
    await batch.commit();
    toast('Draw reset. Sign-ups are open again');
  });
});
