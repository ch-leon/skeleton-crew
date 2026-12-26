export const black = '#0a1123',
  deep = '#101d34',
  navy = '#192f4c',
  slate = '#25465a',
  sea = '#157482',
  teal = '#42c7bb',
  mist = '#9ae3cd',
  paper = '#fff0bf',
  rust = '#b3322e',
  red = '#ff4328',
  gold = '#ffb43b',
  oak = '#81382c',
  wood = '#ba5833';
export function random(seed = 113) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
