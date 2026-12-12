// Pure logic with no Firebase, so it can be tested on its own.

// Alphabet without look-alike characters (no I, O, 0, 1). 32 symbols, so byte % 32 is uniform.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function generateCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % 32]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

// Normalizes an entered code to XXXX-XXXX: case, spaces and dashes don't matter.
export function normalizeCode(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 8) return null;
  const code = `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return CODE_PATTERN.test(code) ? code : null;
}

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
