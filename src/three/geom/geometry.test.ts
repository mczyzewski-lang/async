import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../engine/defaults';
import { solve } from '../../engine/solve';
import type { Config, RailingType, StructureType } from '../../engine/types';
import { computeRailingTakeoff } from '../../engine/quantities';
import { buildRailings } from './railing';
import { buildStair } from './stair';

const build = (c: Config) => {
  const { layout } = solve(c);
  return buildStair({ layout, room: c.room, structure: c.structure, treads: c.treads, treadThickness: c.stair.treadThickness, nosing: c.stair.nosing });
};
const withStructure = (t: StructureType, extra: Partial<Config['structure']> = {}): Config => ({ ...DEFAULT_CONFIG, structure: { ...DEFAULT_CONFIG.structure, type: t, ...extra } });

import type * as THREE from 'three';
const vertexCount = (g: Partial<Record<string, THREE.BufferGeometry>>, k: string) => g[k]?.getAttribute('position').count ?? 0;

describe('steel structures', () => {
  it('Test D: mono stringer vs double side stringers produce different steel geometry', () => {
    const a = build(withStructure('A'));
    const b = build(withStructure('B'));
    expect(a.counts.stringer).toBe(2); // one per flight
    expect(b.counts.stringer).toBe(4); // two per flight
    expect(a.counts.bracket).toBe(18);
    expect(b.counts.bracket ?? 0).toBe(0);
    expect(vertexCount(a.geometries, 'steel')).not.toBe(vertexCount(b.geometries, 'steel'));
  });

  it('all six structures build distinct geometry with treads', () => {
    const counts = new Set<number>();
    for (const t of ['A', 'B', 'C', 'D', 'E', 'F'] as StructureType[]) {
      const g = build(withStructure(t));
      expect(g.counts.tread).toBe(18);
      const main = t === 'F' ? 'concrete' : 'steel';
      expect(g.geometries[main]).toBeTruthy();
      expect(g.geometries.wood).toBeTruthy();
      counts.add(vertexCount(g.geometries, main));
    }
    expect(counts.size).toBe(6);
  });

  it('Test H: landing is supported (posts reach the floor) for every structure', () => {
    for (const t of ['A', 'B', 'C', 'D', 'E'] as StructureType[]) {
      const g = build(withStructure(t, { landingSupport: 'posts4' }));
      expect(g.counts.landing).toBe(1);
      expect(g.counts.post).toBeGreaterThanOrEqual(2);
      const pos = g.geometries.steel!.attributes.position;
      let minY = Infinity;
      for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i));
      expect(minY).toBeCloseTo(0, 3);
    }
  });

  it('self-supporting landing has no posts and continuous beams for every structure', () => {
    for (const t of ['A', 'B', 'C', 'D', 'E'] as StructureType[]) {
      const g = build(withStructure(t, { landingSupport: 'cantilever' }));
      expect(g.counts.landing).toBe(1);
      if (t !== 'E') expect(g.counts.post ?? 0).toBe(0); // E keeps only its mid-span flight posts
      expect(g.counts.cantileverBeam).toBeGreaterThanOrEqual(2);
    }
  });

  it('white concrete stair: solid concrete flights + landing, closed-riser LED wash, no steel posts', () => {
    const g = build(withStructure('F', { risers: 'closed', landingSupport: 'cantilever' }));
    expect(g.counts.concreteFlight).toBe(2);
    expect(g.counts.concreteLanding).toBe(1);
    expect(g.counts.post ?? 0).toBe(0);
    expect(g.geometries.concrete).toBeTruthy();
    expect(g.geometries.ledGlow).toBeTruthy();
    expect(g.geometries.steel).toBeUndefined();
    const withCols = build(withStructure('F', { landingSupport: 'posts4' }));
    expect(withCols.counts.post).toBe(4);
  });

  it('integrated support uses two posts, independent uses four', () => {
    expect(build(withStructure('B', { landingSupport: 'posts4' })).counts.post).toBe(4);
    expect(build(withStructure('B', { landingSupport: 'posts2' })).counts.post).toBe(2);
  });

  it('closed risers add riser boards where supported', () => {
    const open = build(withStructure('B', { risers: 'open' }));
    const closed = build(withStructure('B', { risers: 'closed' }));
    expect(open.counts.riser ?? 0).toBe(0);
    expect(closed.counts.riser).toBeGreaterThan(0);
  });
});

describe('railings', () => {
  const rails = (t: RailingType, c: Config = DEFAULT_CONFIG) => {
    const { runs } = solve(c);
    return { runs, ...buildRailings(runs, { ...c.railing, type: t }) };
  };

  it('Test E: vertical bars vs perforated panels produce different geometry on flights and landing', () => {
    const a = rails('A');
    const d = rails('D');
    expect(a.counts.infill).toBeGreaterThan(20);
    expect(a.geometries.railPerf).toBeUndefined();
    expect(d.geometries.railPerf).toBeTruthy();
    expect(d.counts.panel).toBeGreaterThanOrEqual(6);
  });

  it('outer railing follows flight 1 → landing → flight 2 continuously', () => {
    const { runs } = solve(DEFAULT_CONFIG);
    const outer = runs.find((r) => r.side === 'outer')!;
    expect(outer.points.length).toBe(6);
    expect(outer.sloped).toEqual([true, false, false, false, true]);
    expect(outer.points[1].y).toBeCloseTo(1.75);
    expect(outer.points[5].y).toBeCloseTo(3.5);
  });

  it('all six railing types build', () => {
    for (const t of ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as RailingType[]) {
      const r = rails(t);
      expect(Object.keys(r.geometries).length).toBeGreaterThan(0);
    }
  });

  it('glass railing builds glass panes with point fixings and no posts', () => {
    const g = rails('G');
    expect(g.geometries.glass).toBeTruthy();
    expect(g.counts.pointFixing).toBeGreaterThanOrEqual(2 * g.counts.panel);
    expect(g.counts.post ?? 0).toBe(0);
  });

  it('glass set into a clad base band has no point fixings', () => {
    const { runs } = solve(DEFAULT_CONFIG);
    const g = buildRailings(runs, { ...DEFAULT_CONFIG.railing, type: 'G', glassMount: 'base' });
    expect(g.geometries.glassBase).toBeTruthy();
    expect(g.counts.glassBaseBand).toBeGreaterThan(0);
    expect(g.counts.pointFixing ?? 0).toBe(0);
  });

  it('railing take-off: running metres along the slope and m² = plan length × height', () => {
    const { runs } = solve(DEFAULT_CONFIG);
    const tk = computeRailingTakeoff(runs, DEFAULT_CONFIG.railing);
    expect(tk.stairs.length).toBeGreaterThan(0);
    expect(tk.landing.length).toBeGreaterThan(0);
    expect(tk.total.length).toBeCloseTo(tk.stairs.length + tk.landing.length + tk.guard.length, 9);
    // sloped length is longer than plan length; area uses plan length × height
    let plan = 0;
    let slope = 0;
    for (const r of runs.filter((r) => r.kind === 'railing' && r.side !== 'guard'))
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        if (!r.sloped[i]) continue;
        const p = Math.hypot(b.x - a.x, b.z - a.z);
        plan += p;
        slope += Math.hypot(p, b.y - a.y);
      }
    expect(tk.stairs.length).toBeCloseTo(slope, 9);
    expect(tk.stairs.area).toBeCloseTo(plan * DEFAULT_CONFIG.railing.height, 9);
    // taller railing → more m², same mb
    const tall = computeRailingTakeoff(runs, { ...DEFAULT_CONFIG.railing, height: 1.1 });
    expect(tall.total.length).toBeCloseTo(tk.total.length, 9);
    expect(tall.total.area).toBeGreaterThan(tk.total.area);
  });

  it('wall handrail mode creates wall runs', () => {
    const c: Config = { ...DEFAULT_CONFIG, railing: { ...DEFAULT_CONFIG.railing, outer: 'wall' } };
    const { runs } = solve(c);
    expect(runs.filter((r) => r.kind === 'wall').length).toBe(2);
  });
});
