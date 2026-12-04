import { describe, expect, it } from 'vitest';
import type { BoardCard } from '../src/db/model';
import { branchColour, branchIds, branchPath, childPlace, childrenOf, freeSpot, hiddenIds, inMap, mainBranch, nextBranchColour, rootOf, sideOf, siblingPlace, step, tidy } from '../src/boards/mindmap';

let n = 0;
const node = (id: string, parent: string | null, x: number, y: number, extra: Partial<BoardCard> = {}): BoardCard => ({
  id, item: `note-${id}`, x, y, w: parent ? 180 : 220, h: parent ? 44 : 56, z: ++n, style: 'node', colour: 'sky', parent, ...extra,
});

// A made-up map: centre "Garden", right: Veg (with Peas, Beans), left: Flowers.
const map = (): BoardCard[] => [
  node('root', null, 0, 0),
  node('veg', 'root', 300, 0, { colour: 'mint' }),
  node('peas', 'veg', 560, -30, { colour: 'mint' }),
  node('beans', 'veg', 560, 40, { colour: 'mint' }),
  node('flowers', 'root', -250, 10, { colour: 'pink' }),
];

describe('mind map structure', () => {
  it('finds children in order, the centre, branches and main branches', () => {
    const m = map();
    expect(childrenOf(m, 'veg').map((c) => c.id)).toEqual(['peas', 'beans']);
    expect(rootOf(m, 'beans')?.id).toBe('root');
    expect(branchIds(m, 'veg')).toEqual(['veg', 'peas', 'beans']);
    expect(mainBranch(m, 'beans')?.id).toBe('veg');
    expect(mainBranch(m, 'root')).toBeUndefined();
    expect(inMap(m[0])).toBe(true);
    expect(inMap({ ...m[0], style: 'sticky', parent: undefined })).toBe(false);
  });

  it('knows which side a branch is on, and its colour', () => {
    const m = map();
    expect(sideOf(m, 'beans')).toBe('right');
    expect(sideOf(m, 'flowers')).toBe('left');
    expect(branchColour(m, 'peas')).toBe('mint');
    expect(branchColour(m, 'root')).toBeNull();
    expect(nextBranchColour(m, 'root')).toBe('sky');
  });

  it('hides what is under a folded node', () => {
    const m = map().map((c) => (c.id === 'veg' ? { ...c, folded: true } : c));
    expect([...hiddenIds(m)].sort()).toEqual(['beans', 'peas']);
  });
});

describe('placing new nodes', () => {
  it('puts a child beside its parent, below the other children, clear of everything', () => {
    const m = map();
    const p = childPlace(m, m[1], { w: 180, h: 44 });
    expect(p.x).toBe(300 + 180 + 64);
    expect(p.y).toBeGreaterThanOrEqual(40 + 44 + 16);
  });

  it('puts a new main branch on the side with fewer', () => {
    const m = map();
    m.push(node('herbs', 'root', 300, 200));
    const p = childPlace(m, m[0], { w: 180, h: 44 });
    expect(p.x).toBe(0 - 64 - 180);
  });

  it('puts a sibling under the node’s branch, on its side', () => {
    const m = map();
    const p = siblingPlace(m, m.find((c) => c.id === 'flowers')!, { w: 180, h: 44 });
    expect(p.x).toBe(-250);
    expect(p.y).toBeGreaterThanOrEqual(10 + 44 + 16);
  });

  it('moves a box down until it is clear', () => {
    expect(freeSpot({ x: 0, y: 0, w: 100, h: 40 }, [{ x: 0, y: 0, w: 100, h: 40 }]).y).toBeGreaterThanOrEqual(48);
  });
});

describe('tidying', () => {
  it('keeps the centre and sides, puts levels in columns, and nothing overlaps', () => {
    const m = map();
    const t = tidy(m, 'root');
    expect(t.has('root')).toBe(false);
    const at = (id: string) => ({ ...m.find((c) => c.id === id)!, ...t.get(id)! });
    expect(at('veg').x).toBe(220 + 64);
    expect(at('flowers').x).toBe(-64 - 180);
    expect(at('peas').x).toBe(at('beans').x);
    expect(at('beans').y).toBeGreaterThanOrEqual(at('peas').y + 44 + 16);
    // The veg branch is centred on the centre's middle.
    expect(at('veg').y + 22).toBe(28);
  });

  it('carries a folded branch along with its node', () => {
    const m = map().map((c) => (c.id === 'veg' ? { ...c, folded: true, y: 100 } : c));
    const t = tidy(m, 'root');
    const dy = t.get('veg')!.y - 100;
    expect(t.get('peas')!.y).toBe(-30 + dy);
  });

  it('uses the heights as drawn', () => {
    const m = map();
    const t = tidy(m, 'root', { peas: 120 });
    expect(t.get('beans')!.y).toBeGreaterThanOrEqual(t.get('peas')!.y + 120 + 16);
  });
});

describe('moving about with the keys', () => {
  it('goes out, back, and between siblings', () => {
    const m = map();
    expect(step(m, 'root', 'ArrowRight')).toBe('veg');
    expect(step(m, 'root', 'ArrowLeft')).toBe('flowers');
    expect(step(m, 'veg', 'ArrowRight')).toBe('peas');
    expect(step(m, 'peas', 'ArrowDown')).toBe('beans');
    expect(step(m, 'beans', 'ArrowDown')).toBeNull();
    expect(step(m, 'peas', 'ArrowLeft')).toBe('veg');
    expect(step(m, 'flowers', 'ArrowRight')).toBe('root');
  });
});

describe('connectors', () => {
  it('curves from the facing edges', () => {
    expect(branchPath({ x: 0, y: 0, w: 100, h: 40 }, { x: 200, y: 100, w: 100, h: 40 })).toBe('M100 20 C150 20 150 120 200 120');
    expect(branchPath({ x: 0, y: 0, w: 100, h: 40 }, { x: -200, y: 0, w: 100, h: 40 })).toMatch(/^M0 20 /);
  });
});
