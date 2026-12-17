// Pure logic with no Firebase, so it can be tested on its own.

// Unbiased random integer in [0, max).
function randomInt(max) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let x;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % max;
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A circle that keeps every couple apart exists unless the group is tiny:
// with 2 or 3 people, everyone in the circle sits next to everyone else.
export function couplesFit(count, coupleCount) {
  return coupleCount === 0 || count >= 4;
}

// How many random circles to try. Whenever couplesFit() holds, at least about
// one circle in four keeps all couples apart, so this limit is never reached then.
const MAX_TRIES = 10000;

// Shuffle and close into a single circle: everyone gives to the next person.
// No one draws themselves, (with 3+ participants) no two people just swap gifts,
// and partners never draw each other. `partners` maps a user ID to their partner's.
// Circles that seat a couple side by side are thrown away, so every circle that
// keeps couples apart is equally likely.
export function makePairs(participants, partners = {}) {
  if (participants.length < 2) throw new Error('Need at least 2 participants');
  const together = (a, b) => partners[a.uid] === b.uid || partners[b.uid] === a.uid;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const order = shuffle(participants);
    const pairs = order.map((giver, i) => ({ giver, receiver: order[(i + 1) % order.length] }));
    if (!pairs.some(({ giver, receiver }) => together(giver, receiver))) return pairs;
  }
  throw new Error("Couples can't be kept apart");
}
