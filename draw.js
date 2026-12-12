// Чистая логика без Firebase, чтобы её можно было проверить отдельно.

// Алфавит без похожих символов (нет I, O, 0, 1). 32 символа: байт % 32 даёт равномерное распределение.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function generateCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % 32]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

// Приводит введённый код к виду XXXX-XXXX: регистр, пробелы, дефисы — неважно.
export function normalizeCode(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 8) return null;
  const code = `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return CODE_PATTERN.test(code) ? code : null;
}

// Случайное целое в [0, max) без смещения.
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

// Перемешиваем и замыкаем в один круг: каждый дарит следующему.
// Так никто не вытянет сам себя, и (при 3+ участниках) не бывает пар «дарим друг другу».
export function makePairs(participants) {
  if (participants.length < 2) throw new Error('Нужно хотя бы 2 участника');
  const order = shuffle(participants);
  return order.map((giver, i) => ({ giver, receiver: order[(i + 1) % order.length] }));
}
