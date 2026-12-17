import { auth, db, googleProvider, signInErrorText } from './firebase.js';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { couplesFit, findRecipients, makePairs } from './draw.js';
import { $, el, copyText, siteLink, errorText, formatDate, plural, toast } from './ui.js';

const couplesRef = doc(db, 'meta', 'couples');

let people = [];
let partners = {}; // user ID → partner's user ID: couples who must not draw each other
let gameState = { drawn: false };
let unsubscribers = [];
let busy = false;
let admitted = false; // the rules let this account list participants: it's the organizer
let resultsChecked = false; // older draw results were linked to entries during this visit

const toPerson = (d) => ({
  uid: d.id,
  name: d.data().name,
  email: d.data().email || '',
  wishlist: d.data().wishlist || '',
});

// Entries from the old version of the site, made with personal codes instead of Google sign-in.
// Those people can't sign in to see a result, so the draw waits until they're removed.
const isLegacy = (p) => !p.email;

// ---------- Sign-in ----------

function showAuth(view) {
  $('#auth-loading').hidden = view !== 'loading';
  $('#auth-signin').hidden = view !== 'signin';
  $('#auth-denied').hidden = view !== 'denied';
  $('#admin').hidden = view !== 'admin';
}

$('#btn-signin').addEventListener('click', async () => {
  $('#auth-error').textContent = '';
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    console.error(err);
    $('#auth-error').textContent = signInErrorText(err);
  }
});

$('#btn-signout').addEventListener('click', () => signOut(auth));
$('#btn-signout-denied').addEventListener('click', () => signOut(auth));
$('#btn-invite').addEventListener('click', () => copyText(siteLink(), 'Invite link copied'));

onAuthStateChanged(auth, (user) => {
  unsubscribers.forEach((stop) => stop());
  unsubscribers = [];
  partners = {};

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
  admitted = false;
  resultsChecked = false;

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'participants'), orderBy('createdAt')),
      (snap) => {
        people = snap.docs.map(toPerson);
        if (!admitted) {
          admitted = true;
          $('#admin-email').textContent = user.email;
          showAuth('admin');
          // Only the organizer may read the couples, so listen once access is confirmed.
          unsubscribers.push(
            onSnapshot(
              couplesRef,
              (couplesSnap) => {
                partners = (couplesSnap.exists() && couplesSnap.data().partners) || {};
                render();
              },
              showDataError,
            ),
          );
        }
        render();
        linkOldResults();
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
        linkOldResults();
      },
      showDataError,
    ),
  );
}

// ---------- Results from older draws ----------

// Draw results now name the giftee's entry, so the Santa sees the wishlist as it is now.
// Results from older draws name the giftee only by name. Once per visit after a draw,
// this links them to the giftee's entry. The matches stay hidden: nothing is shown but a note.
async function linkOldResults() {
  if (!admitted || gameState.drawn !== true || resultsChecked) return;
  resultsChecked = true;
  try {
    const snap = await getDocs(collection(db, 'assignments'));
    const results = snap.docs.map((d) => ({ giverUid: d.id, ...d.data() }));
    const old = results.filter((r) => !r.recipientUid).length;
    if (!old) return;

    const found = Object.entries(findRecipients(results, people));
    if (found.length) {
      const batch = writeBatch(db);
      for (const [giverUid, recipientUid] of found) batch.update(doc(db, 'assignments', giverUid), { recipientUid });
      await batch.commit();
    }
    const left = old - found.length;
    if (left) {
      $('#admin-error').textContent =
        `${left} ${plural(left, "Santa doesn't", "Santas don't")} see wishlist changes: ` +
        "their giftee's entry wasn't found. They see the wishlist from the time of the draw.";
    } else {
      toast('Santas now see wishlist changes');
    }
  } catch (err) {
    showDataError(err);
  }
}

// ---------- Couples ----------

// Couples where both partners are on the list, each couple once, in list order.
function currentCouples() {
  const byUid = new Map(people.map((p) => [p.uid, p]));
  const paired = new Set();
  const couples = [];
  for (const p of people) {
    const partner = byUid.get(partners[p.uid]);
    if (!partner || partner.uid === p.uid || paired.has(p.uid) || partners[partner.uid] !== p.uid) continue;
    paired.add(p.uid);
    paired.add(partner.uid);
    couples.push([p, partner]);
  }
  return couples;
}

const inCouple = (couple, uid) => couple.some((p) => p.uid === uid);

// The value saved in meta/couples for this list of couples.
function partnersOf(couples) {
  const map = {};
  for (const [a, b] of couples) {
    map[a.uid] = b.uid;
    map[b.uid] = a.uid;
  }
  return map;
}

function saveCouples(couples) {
  return setDoc(couplesRef, { partners: partnersOf(couples), updatedAt: serverTimestamp() });
}

// A name, plus the email when two participants share that name.
function label(p) {
  const twin = people.some((q) => q.uid !== p.uid && q.name === p.name);
  return twin && p.email ? `${p.name} (${p.email})` : p.name;
}

// Refills a select only when its choices change, so an open list isn't disturbed.
function fillSelect(select, choices, placeholder) {
  const key = choices.map((p) => `${p.uid}:${label(p)}`).join('|');
  if (select.dataset.key === key) return;
  const current = select.value;
  select.replaceChildren(
    el('option', { value: '', text: placeholder }),
    ...choices.map((p) => el('option', { value: p.uid, text: label(p) })),
  );
  select.value = choices.some((p) => p.uid === current) ? current : '';
  select.dataset.key = key;
}

// ---------- Rendering ----------

function render() {
  const drawn = gameState.drawn === true;
  const n = people.length;
  const legacy = people.filter(isLegacy).length;
  const couples = currentCouples();
  const fits = couplesFit(n, couples.length);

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
  drawBtn.disabled = busy || drawn || n < 2 || legacy > 0 || !fits;
  drawBtn.hidden = drawn;
  $('#btn-reset').hidden = !drawn;
  $('#btn-reset').disabled = busy;

  let hint;
  if (drawn) {
    hint =
      'Santas are assigned. Everyone sees their giftee on the home page after signing in with Google. ' +
      "So do you: matches aren't shown here.";
  } else if (legacy > 0) {
    hint =
      `Remove the ${plural(legacy, 'old sign-up', `${legacy} old sign-ups`)} made with codes first: ` +
      "they can't sign in to see a result. Ask them to join again with Google.";
  } else if (n < 2) {
    hint = 'You need at least 2 participants.';
  } else if (!fits) {
    hint = 'With a couple in the game, you need at least 4 participants.';
  } else if (n === 2) {
    hint = 'With two participants, they simply give gifts to each other.';
  } else {
    hint = 'Sign-ups close after the draw. No one will see the matches, not even you.';
  }
  $('#draw-hint').textContent = hint;

  renderCouples(couples, drawn);

  $('#list-empty').hidden = n > 0;
  $('#list').replaceChildren(...people.map((p, i) => renderPerson(p, i, drawn)));
}

function renderCouples(couples, drawn) {
  if (drawn) {
    $('#couples-note').textContent = couples.length
      ? "These partners didn't draw each other. To change couples, reset the draw."
      : 'No couples were set for this draw.';
  } else {
    $('#couples-note').textContent = couples.length
      ? 'Partners never draw each other.'
      : 'Link partners so they never draw each other.';
  }

  $('#couples-list').replaceChildren(
    ...couples.map(([a, b]) =>
      el(
        'li',
        { class: 'couple' },
        el('span', { class: 'couple-names' }, label(a), el('span', { class: 'couple-amp', text: '&' }), label(b)),
        drawn
          ? null
          : el('button', {
              type: 'button',
              class: 'icon-btn',
              'aria-label': `Unlink ${a.name} and ${b.name}`,
              text: 'Remove',
              disabled: busy,
              onclick: () => unlinkCouple(a, b),
            }),
      ),
    ),
  );

  // Anyone not in a couple yet can be linked. Old code sign-ups are left out: they have to go anyway.
  const single = people.filter((p) => !isLegacy(p) && !couples.some((c) => inCouple(c, p.uid)));
  const first = $('#couple-a');
  const second = $('#couple-b');
  $('#couple-form').hidden = drawn || single.length < 2;
  fillSelect(first, single, 'Choose a person');
  fillSelect(second, single.filter((p) => p.uid !== first.value), 'Choose their partner');
  first.disabled = busy;
  second.disabled = busy;
  $('#btn-couple-add').disabled = busy || !first.value || !second.value;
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
    isLegacy(p)
      ? el('p', { class: 'person-email' }, el('span', { class: 'tag', text: 'old sign-up with a code' }))
      : el('p', { class: 'person-email', text: p.email }),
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

// Runs an action with the buttons locked. A failure is shown in errorBox.
async function withBusy(task, errorBox = '#admin-error') {
  busy = true;
  render();
  $('#admin-error').textContent = '';
  $('#couples-error').textContent = '';
  try {
    await task();
  } catch (err) {
    console.error(err);
    $(errorBox).textContent = errorText(err);
  } finally {
    busy = false;
    render();
  }
}

// ---------- Actions ----------

async function removePerson(p) {
  const who = p.email ? `${p.name} (${p.email})` : p.name;
  const couple = currentCouples().find((c) => inCouple(c, p.uid));
  const partner = couple && couple.find((q) => q.uid !== p.uid);
  const ok = await ask(
    `Remove ${p.name}?`,
    `${who} will be taken off the list${partner ? ` and unlinked from ${partner.name}` : ''}. ` +
      'They can sign up again before the draw.',
    'Remove',
  );
  if (!ok) return;
  await withBusy(async () => {
    const couples = currentCouples();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'participants', p.uid));
    if (couples.some((c) => inCouple(c, p.uid))) {
      const rest = couples.filter((c) => !inCouple(c, p.uid));
      batch.set(couplesRef, { partners: partnersOf(rest), updatedAt: serverTimestamp() });
    }
    await batch.commit();
    toast(`${p.name} was removed from the list`);
  });
}

$('#couple-a').addEventListener('change', render);
$('#couple-b').addEventListener('change', render);

$('#couple-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const a = people.find((p) => p.uid === $('#couple-a').value);
  const b = people.find((p) => p.uid === $('#couple-b').value);
  if (!a || !b || a.uid === b.uid) return;
  await withBusy(async () => {
    const couples = currentCouples();
    if (couples.some((c) => inCouple(c, a.uid) || inCouple(c, b.uid))) return;
    await saveCouples([...couples, [a, b]]);
    $('#couple-a').value = '';
    $('#couple-b').value = '';
    toast(`${a.name} and ${b.name} won't draw each other`);
  }, '#couples-error');
});

async function unlinkCouple(a, b) {
  await withBusy(async () => {
    await saveCouples(currentCouples().filter((c) => !inCouple(c, a.uid) && !inCouple(c, b.uid)));
    toast(`${a.name} and ${b.name} are no longer a couple`);
  }, '#couples-error');
}

$('#btn-draw').addEventListener('click', async () => {
  const n = people.length;
  const c = currentCouples().length;
  let couplesLine = '';
  if (c === 1) couplesLine = "The couple won't draw each other. ";
  if (c > 1) couplesLine = `The ${c} couples won't draw each other. `;
  const ok = await ask(
    'Draw names?',
    `${n} ${plural(n, 'participant', 'participants')} will each get someone to give a gift to. ` +
      couplesLine +
      "Sign-ups will close. No one will see who's giving to whom, not even you.",
    'Draw',
  );
  if (!ok) return;

  await withBusy(async () => {
    // Take a fresh list and fresh couples right before the draw.
    const [snap, couplesSnap] = await Promise.all([getDocs(collection(db, 'participants')), getDoc(couplesRef)]);
    const list = snap.docs.map(toPerson);
    if (list.some(isLegacy)) {
      $('#admin-error').textContent = 'Remove the old sign-ups made with codes first.';
      return;
    }
    const freshPartners = (couplesSnap.exists() && couplesSnap.data().partners) || {};
    let pairs;
    try {
      pairs = makePairs(list, freshPartners);
    } catch {
      $('#admin-error').textContent =
        list.length < 2
          ? 'You need at least 2 participants.'
          : 'With a couple in the game, you need at least 4 participants.';
      return;
    }

    const batch = writeBatch(db);
    for (const { giver, receiver } of pairs) {
      // recipientUid lets the Santa read the giftee's current wishlist; the name and
      // wishlist copies are what the Santa sees if that entry can't be read.
      batch.set(doc(db, 'assignments', giver.uid), {
        recipientUid: receiver.uid,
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
