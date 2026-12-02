import { describe, expect, it } from 'vitest';
import { makeShip, type Pirate } from './combat';
import { portraitUrl } from './battle-art';

const [rook, nell, vesper] = makeShip().crew;

describe('recognising crew on deck and in the roster', () => {
  it('keeps starter portraits distinct and retains the same identity on a different ship', () => {
    const portraits = [rook, nell, vesper].map(portraitUrl);
    expect(portraits.every(Boolean)).toBe(true);
    expect(new Set(portraits).size).toBe(3);
    expect(portraitUrl({ ...rook, shipId: 'enemy', room: 4 })).toBe(portraits[0]);
  });

  it('distinguishes Lantern Cay recruits from both the original crew and enemy boarders', () => {
    const recruit: Pirate = { ...nell, id: 'recruit:11:sea-3-1:Mender', name: 'Wren' };
    const gunner: Pirate = { ...rook, id: 'recruit:11:sea-3-1:Gunner', name: 'Reef' };
    const raider: Pirate = { ...rook, id: 'enemy-0', faction: 'enemy', shipId: 'player', trait: 'None' };
    const looks = [rook, nell, vesper, recruit, gunner, raider].map(portraitUrl);
    expect(looks.every(Boolean)).toBe(true);
    expect(new Set(looks).size).toBe(6);
  });

  it('retains the roster initials fallback for an unknown friendly role', () => {
    expect(portraitUrl({ ...rook, id: 'other', trait: 'None' })).toBeUndefined();
  });
});
