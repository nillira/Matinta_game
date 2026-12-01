import crypto from 'node:crypto';

export function randInt(min, max) { // inclusivo
  return crypto.randomInt(min, max + 1);
}
export function randFloat() { return crypto.randomInt(0, 1_000_000) / 1_000_000; }
export function pick(arr) { return arr[crypto.randomInt(0, arr.length)]; }
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function token(n = 16) { return crypto.randomBytes(n).toString('hex'); }
export function shortId(n = 6) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += abc[crypto.randomInt(0, abc.length)];
  return s;
}
export function roomCode(n = 5) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += abc[crypto.randomInt(0, abc.length)];
  return s;
}
