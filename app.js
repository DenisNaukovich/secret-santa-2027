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
import { $, el, renderWishlist, errorText, toast } from './ui.js';

const VIEWS = ['loading', 'signin', 'form', 'joined', 'closed', 'missing', 'gift', 'reveal'];

// What the page knows so far. `undefined` means "still loading".
const state = {
  drawn: undefined, // has the organizer run the draw
  user: undefined, // signed-in Google user, or null
  me: undefined, // my entry in the game, or null if I haven't joined
  result: undefined, // my draw result, or null
  giftee: undefined, // the entry of the person I give a gift to, or null if it can't be read
  editing: false, // editing my entry: name and wishlist before the draw, only the wishlist after it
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

// Fills the form when it opens.
function fillForm() {
  const editing = Boolean(state.me);
  $('#join-name').value = editing ? state.me.name : (state.user.displayName || '').slice(0, 40);
  $('#join-wishlist').value = editing ? state.me.wishlist || '' : '';
  $('#form-submit').textContent = editing ? 'Save changes' : "I'm in!";
  $('#form-cancel').hidden = !editing;
}

// The form joins the game or edits my entry. After the draw only the wishlist can change,
// since my Santa already has my name. If the draw happens while the form is open,
// the name field goes away and what I typed in the wishlist stays.
function showForm() {
  const wishlistOnly = state.drawn === true;
  $('#form-title').textContent = wishlistOnly ? 'Edit your wishlist' : state.me ? 'Edit your entry' : 'Join the game';
  $('#name-field').hidden = wishlistOnly;
  $('#wishlist-hint').hidden = !wishlistOnly;
  show('form', fillForm);
}

// My giftee's wishlist as it is now. Until their entry loads, or if it can't be read,
// the copy saved at the draw.
function gifteeWishlist() {
  return state.giftee ? state.giftee.wishlist : state.result.recipientWishlist;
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
    return showForm();
  }

  if (!me) return show('closed');
  // Before `result`: when the draw happens mid-edit, my result arrives a moment after
  // the draw itself, and the form must not close and reopen empty in between.
  if (state.editing) return showForm();
  if (!result) return show('missing');

  if (state.opened) {
    $('#reveal-name').textContent = result.recipientName;
    $('#reveal-wishlist').replaceChildren(wishlistOrNote(gifteeWishlist(), 'No wishlist, so time to get creative ✨'));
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

let gifteeUid = null;
let stopGiftee = null;

// Reads my giftee's entry live, so changes to their wishlist after the draw show up here.
// Results from older draws don't name the entry until the organizer opens their panel;
// until then the page shows the wishlist saved at the draw.
function followGiftee(uid = null) {
  if (uid === gifteeUid) return;
  if (stopGiftee) stopGiftee();
  stopGiftee = null;
  gifteeUid = uid;
  state.giftee = undefined;
  if (!uid) return;
  stopGiftee = onSnapshot(
    doc(db, 'participants', uid),
    (snap) => {
      state.giftee = snap.exists() ? snap.data() : null;
      render();
    },
    () => {
      // No access to the entry: keep showing the wishlist saved at the draw.
      state.giftee = null;
      render();
    },
  );
}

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
  followGiftee(null);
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
          followGiftee(state.result ? state.result.recipientUid : null);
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

// "Edit name or wishlist" before the draw, "Edit my wishlist" after it.
for (const id of ['#btn-edit', '#btn-wish-gift', '#btn-wish-reveal']) {
  $(id).addEventListener('click', () => {
    state.editing = true;
    $('#form-error').textContent = '';
    render();
  });
}

$('#form-cancel').addEventListener('click', () => {
  state.editing = false;
  render();
});

$('#view-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const wishlistOnly = state.drawn === true && Boolean(state.me);
  const nameInput = $('#join-name');
  const name = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, 40);
  const wishlist = $('#join-wishlist').value.trim().slice(0, 1000);
  const errorBox = $('#form-error');
  errorBox.textContent = '';

  if (!wishlistOnly && !name) {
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
    if (wishlistOnly) {
      await updateDoc(ref, { wishlist });
      toast('Wishlist saved');
    } else if (state.me) {
      await updateDoc(ref, { name, wishlist });
    } else {
      await setDoc(ref, { name, wishlist, email: state.user.email, createdAt: serverTimestamp() });
    }
    state.editing = false;
  } catch (err) {
    console.error(err);
    let message = errorText(err);
    // The draw happened while the form was being sent.
    if (err.code === 'permission-denied' && state.drawn && !wishlistOnly) {
      message = state.me
        ? 'The draw has just happened, so only your wishlist can change now.'
        : 'The draw has just happened, so sign-ups are closed.';
    }
    errorBox.textContent = message;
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
