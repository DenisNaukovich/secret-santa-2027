import { auth, db, googleProvider, signInErrorText } from './firebase.js';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { $, el, renderWishlist, errorText } from './ui.js';

const VIEWS = ['loading', 'signin', 'form', 'joined', 'closed', 'missing', 'gift', 'reveal'];

// What the page knows so far. `undefined` means "still loading".
const state = {
  drawn: undefined, // has the organizer run the draw
  user: undefined, // signed-in Google user, or null
  me: undefined, // my entry in the game, or null if I haven't joined
  result: undefined, // my draw result, or null
  editing: false, // editing my entry before the draw
  opened: false, // the gift was opened during this visit
};

let stopUserListeners = [];
let currentView = null;

// Old personal links (#code=…) and saved codes are no longer used.
if (location.hash.includes('code=')) history.replaceState(null, '', location.pathname + location.search);
try {
  localStorage.removeItem('secret-santa:codes');
} catch {
  // Storage may be unavailable in private mode.
}

// ---------- Views ----------

function show(view, onEnter) {
  if (view === currentView) return;
  currentView = view;
  for (const name of VIEWS) $(`#view-${name}`).hidden = name !== view;
  if (onEnter) onEnter();
}

function showFatal(err) {
  console.error(err);
  const box = $('#fatal');
  box.textContent = errorText(err);
  box.hidden = false;
}

function wishlistOrNote(text, note) {
  const wish = (text || '').trim();
  return wish ? renderWishlist(wish) : el('p', { class: 'muted', text: note });
}

function fillForm() {
  const editing = Boolean(state.me);
  $('#form-title').textContent = editing ? 'Edit your entry' : 'Join the game';
  $('#join-name').value = editing ? state.me.name : (state.user.displayName || '').slice(0, 40);
  $('#join-wishlist').value = editing ? state.me.wishlist || '' : '';
  $('#form-submit').textContent = editing ? 'Save changes' : "I'm in!";
  $('#form-cancel').hidden = !editing;
}

function render() {
  const { drawn, user, me, result } = state;

  $('#account').hidden = !user;
  if (user) $('#account-email').textContent = user.email || user.displayName || '';

  if (drawn === undefined || user === undefined) return show('loading');

  if (!user) {
    $('#signin-title').textContent = drawn ? 'The draw is done!' : 'Join the game';
    $('#signin-text').textContent = drawn
      ? "Sign in with the Google account you joined with to see who you're giving a gift to."
      : "Sign in with your Google account to join. After the draw, you can see who you're giving a gift to.";
    return show('signin');
  }

  if (me === undefined || (drawn && result === undefined)) return show('loading');

  if (!drawn) {
    if (me && !state.editing) {
      $('#joined-name').textContent = me.name;
      $('#joined-wishlist').replaceChildren(
        wishlistOrNote(me.wishlist, 'No wishlist yet, so your Santa will have to get creative.'),
      );
      return show('joined');
    }
    return show('form', fillForm);
  }

  if (!me) return show('closed');
  if (!result) return show('missing');

  if (state.opened) {
    $('#reveal-name').textContent = result.recipientName;
    $('#reveal-wishlist').replaceChildren(wishlistOrNote(result.recipientWishlist, 'No wishlist, so time to get creative ✨'));
    return show('reveal');
  }
  $('#gift-name').textContent = me.name;
  return show('gift', () => $('#gift-open').classList.remove('open'));
}

// ---------- Organizer link ----------

// Only the organizer may list participants (see the Firestore rules), so a
// successful one-entry query means the organizer is signed in. That keeps the
// rules the only place that knows who the organizer is.
let organizerCheck = 0;

async function updateOrganizerLink(user) {
  const check = ++organizerCheck;
  $('#organizer-link').hidden = true;
  if (!user) return;
  try {
    await getDocs(query(collection(db, 'participants'), limit(1)));
    if (check === organizerCheck) $('#organizer-link').hidden = false;
  } catch {
    // Permission denied: a regular participant. The link stays hidden.
  }
}

// ---------- Live data ----------

onSnapshot(
  doc(db, 'meta', 'state'),
  (snap) => {
    state.drawn = snap.exists() && snap.data().drawn === true;
    render();
  },
  showFatal,
);

onAuthStateChanged(auth, (user) => {
  stopUserListeners.forEach((stop) => stop());
  stopUserListeners = [];
  Object.assign(state, { user, me: undefined, result: undefined, editing: false, opened: false });
  updateOrganizerLink(user);

  if (user) {
    stopUserListeners.push(
      onSnapshot(
        doc(db, 'participants', user.uid),
        (snap) => {
          state.me = snap.exists() ? snap.data() : null;
          render();
        },
        showFatal,
      ),
      onSnapshot(
        doc(db, 'assignments', user.uid),
        (snap) => {
          state.result = snap.exists() ? snap.data() : null;
          if (!state.result) state.opened = false;
          render();
        },
        showFatal,
      ),
    );
  }
  render();
});

// ---------- Actions ----------

$('#btn-signin').addEventListener('click', async () => {
  $('#signin-error').textContent = '';
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    console.error(err);
    $('#signin-error').textContent = signInErrorText(err);
  }
});

$('#btn-signout').addEventListener('click', () => signOut(auth));

$('#btn-edit').addEventListener('click', () => {
  state.editing = true;
  $('#form-error').textContent = '';
  render();
});

$('#form-cancel').addEventListener('click', () => {
  state.editing = false;
  render();
});

$('#view-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const nameInput = $('#join-name');
  const name = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, 40);
  const wishlist = $('#join-wishlist').value.trim().slice(0, 1000);
  const errorBox = $('#form-error');
  errorBox.textContent = '';

  if (!name) {
    errorBox.textContent = 'Please enter your name.';
    nameInput.focus();
    return;
  }

  const button = $('#form-submit');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const ref = doc(db, 'participants', state.user.uid);
    if (state.me) {
      await updateDoc(ref, { name, wishlist });
    } else {
      await setDoc(ref, { name, wishlist, email: state.user.email, createdAt: serverTimestamp() });
    }
    state.editing = false;
  } catch (err) {
    console.error(err);
    errorBox.textContent =
      err.code === 'permission-denied' && state.drawn
        ? 'The draw has just happened, so changes are closed.'
        : errorText(err);
  } finally {
    button.disabled = false;
    button.textContent = label;
    render();
  }
});

$('#gift-open').addEventListener('click', () => {
  $('#gift-open').classList.add('open');
  const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
  setTimeout(() => {
    state.opened = true;
    render();
  }, delay);
});
