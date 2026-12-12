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

// Shuffle and close into a single circle: everyone gives to the next person.
// No one draws themselves, and (with 3+ participants) no two people just swap gifts.
export function makePairs(participants) {
  if (participants.length < 2) throw new Error('Need at least 2 participants');
  const order = shuffle(participants);
  return order.map((giver, i) => ({ giver, receiver: order[(i + 1) % order.length] }));
}
