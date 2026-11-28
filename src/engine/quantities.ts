/**
 * Quantity take-off (bill-of-materials basis). Deliberately price-free:
 * a cost module can map these line items to prices later.
 */
import { railingById, structureById, woodById } from './catalog';
import type { FullLayout } from './layout';
import { rectD, rectW } from './math';
import type { Config, RailingConfig, RailingRun } from './types';

export interface QuantityLine {
  group: 'drewno' | 'stal' | 'beton' | 'balustrada' | 'montaż';
  item: string;
  qty: number;
  unit: 'szt.' | 'm' | 'm²';
  note?: string;
}

export interface RailingPart {
  /** running metres measured along the handrail (true sloped length) */
  length: number;
  /** infill area: plan length × infill height (vertical-edged panels are parallelograms) */
  area: number;
}

export interface RailingTakeoff {
  stairs: RailingPart;
  landing: RailingPart;
  guard: RailingPart;
  /** wall-mounted handrail (no infill) */
  wallHandrail: number;
  total: RailingPart;
  /** infill height used for the area */
  infillHeight: number;
}

/** infill height: glass on point fixings / panels hang below the nosing line */
export function railingInfillHeight(railing: Pick<RailingConfig, 'type' | 'height' | 'glassMount'>) {
  if (railing.type === 'G') return railing.height + (railing.glassMount === 'base' ? 0 : 0.08);
  if (railing.type === 'D' || railing.type === 'E') return railing.height + 0.05;
  if (railing.type === 'F') return railing.height + 0.07;
  return railing.height;
}

/** Live railing take-off: running metres (mb) and m², split by location. */
export function computeRailingTakeoff(runs: RailingRun[], railing: Pick<RailingConfig, 'type' | 'height' | 'glassMount'>): RailingTakeoff {
  const hInfill = railingInfillHeight(railing);
  const part = (): RailingPart => ({ length: 0, area: 0 });
  const t = { stairs: part(), landing: part(), guard: part() };
  let wallHandrail = 0;
  for (const r of runs) {
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const plan = Math.hypot(b.x - a.x, b.z - a.z);
      const len = Math.hypot(plan, b.y - a.y);
      if (r.kind === 'wall') {
        wallHandrail += len;
        continue;
      }
      const bucket = r.side === 'guard' ? t.guard : r.sloped[i] ? t.stairs : t.landing;
      bucket.length += len;
      bucket.area += plan * hInfill;
    }
  }
  const total = {
    length: t.stairs.length + t.landing.length + t.guard.length,
    area: t.stairs.area + t.landing.area + t.guard.area,
  };
  return { ...t, wallHandrail, total, infillHeight: hInfill };
}

export function computeQuantities(layout: FullLayout, config: Config, runs: RailingRun[]): QuantityLine[] {
  const { stair, structure, treads, railing } = config;
  const out: QuantityLine[] = [];
  const wood = woodById(treads.wood).name;
  const nTreads = layout.flights.reduce((s, f) => s + f.treads, 0);
  const tw = stair.flightWidth;
  const td = stair.going + stair.nosing;
  out.push({ group: 'drewno', item: `Stopnica ${wood} ${Math.round(tw * 100)} × ${Math.round(td * 100)} × ${(stair.treadThickness * 100).toFixed(1)} cm`, qty: nTreads, unit: 'szt.' });
  layout.landings.forEach((l, i) =>
    out.push({ group: 'drewno', item: `Płyta spocznika ${i + 1} — ${wood}`, qty: +(rectW(l.rect) * rectD(l.rect)).toFixed(2), unit: 'm²', note: `${Math.round(rectW(l.rect) * 100)} × ${Math.round(rectD(l.rect) * 100)} cm` }),
  );
  if (structure.risers === 'closed' && structureById(structure.type).risers.includes('closed') && structure.type !== 'D') {
    const nR = layout.flights.reduce((s, f) => s + (f.topOn === 'slab' ? f.treads : f.risers), 0);
    out.push({ group: 'drewno', item: 'Podstopnica drewniana', qty: nR, unit: 'szt.' });
  }
  const slope = (f: (typeof layout.flights)[number]) => Math.hypot(f.run, f.topY - f.baseY);
  const sm = structureById(structure.type);
  const stringerLen = layout.flights.reduce((s, f) => s + slope(f), 0);
  switch (structure.type) {
    case 'A':
      out.push({ group: 'stal', item: 'Belka centralna — profil zamknięty 200×120', qty: +stringerLen.toFixed(2), unit: 'm' });
      out.push({ group: 'stal', item: 'Wspornik stopnicy (żebro + płaskownik)', qty: nTreads, unit: 'szt.' });
      break;
    case 'B':
      out.push({ group: 'stal', item: 'Policzek boczny — blacha 12 mm, h 260', qty: +(stringerLen * 2).toFixed(2), unit: 'm' });
      out.push({ group: 'stal', item: 'Kątownik wsporczy stopnicy', qty: nTreads * 2, unit: 'szt.' });
      break;
    case 'C':
      out.push({ group: 'stal', item: 'Policzek zygzakowy — blacha 18 mm', qty: +(stringerLen * 2).toFixed(2), unit: 'm' });
      break;
    case 'D': {
      const dev = layout.flights.reduce((s, f) => s + f.treads * f.going + f.risers * f.riserHeight, 0);
      out.push({ group: 'stal', item: 'Blacha gięta 10 mm (rozwinięcie)', qty: +(dev * tw).toFixed(2), unit: 'm²' });
      out.push({ group: 'stal', item: 'Żebro usztywniające', qty: +(stringerLen * 2).toFixed(2), unit: 'm' });
      break;
    }
    case 'F':
      out.push({ group: 'beton', item: 'Bieg żelbetowy monolityczny (beton architektoniczny / mikrocement)', qty: layout.flights.length, unit: 'szt.', note: 'wymaga projektu zbrojenia' });
      break;
    case 'E':
      out.push({ group: 'stal', item: 'Podłużnica — profil 100×50', qty: +(stringerLen * 2).toFixed(2), unit: 'm' });
      out.push({ group: 'stal', item: 'Rama stopnicy — profil 30×30', qty: +(nTreads * (2 * tw + 2 * td)).toFixed(2), unit: 'm' });
      break;
  }
  if (layout.landings.length) {
    const perim = layout.landings.reduce((s, l) => s + 2 * (rectW(l.rect) + rectD(l.rect)), 0);
    if (structure.type === 'F')
      out.push({ group: 'beton', item: 'Płyta spocznika żelbetowa', qty: +layout.landings.reduce((a, l) => a + rectW(l.rect) * rectD(l.rect), 0).toFixed(2), unit: 'm²' });
    else out.push({ group: 'stal', item: 'Rama spocznika', qty: +perim.toFixed(2), unit: 'm' });
    const posts = structure.landingSupport === 'posts2' ? 2 : structure.landingSupport === 'posts4' ? 4 : 0;
    if (posts) out.push({ group: 'stal', item: 'Słup podporowy spocznika', qty: posts * layout.landings.length, unit: 'szt.' });
    else if (structure.landingSupport === 'cantilever')
      out.push({ group: 'stal', item: 'Spocznik samonośny — rama skrzynkowa zespolona z belkami biegów', qty: 1, unit: 'szt.', note: 'bez słupów; wymaga obliczeń statycznych' });
    else out.push({ group: 'montaż', item: 'Kotwienie spocznika do ściany', qty: 1, unit: 'szt.', note: 'wymaga ściany nośnej' });
  }
  if (structure.type === 'E') {
    const extra = layout.flights.filter((f) => f.run > 1.6).length * 2;
    if (extra) out.push({ group: 'stal', item: 'Słup pośredni biegu', qty: extra, unit: 'szt.' });
  }
  out.push({ group: 'montaż', item: 'Kotwienie do posadzki i czoła stropu', qty: layout.flights.length + 1, unit: 'szt.', note: sm.supportNote });

  const rm = railingById(railing.type);
  const tk = computeRailingTakeoff(runs, railing);
  const r2 = (v: number) => +v.toFixed(2);
  if (tk.stairs.length > 0) {
    out.push({ group: 'balustrada', item: `Balustrada na biegach — ${rm.name}`, qty: r2(tk.stairs.length), unit: 'm' });
    out.push({ group: 'balustrada', item: `Balustrada na biegach — wypełnienie`, qty: r2(tk.stairs.area), unit: 'm²' });
  }
  if (tk.landing.length > 0) {
    out.push({ group: 'balustrada', item: `Balustrada spocznika — ${rm.name}`, qty: r2(tk.landing.length), unit: 'm' });
    out.push({ group: 'balustrada', item: `Balustrada spocznika — wypełnienie`, qty: r2(tk.landing.area), unit: 'm²' });
  }
  if (tk.guard.length > 0) {
    out.push({ group: 'balustrada', item: `Balustrada przy otworze — ${rm.name}`, qty: r2(tk.guard.length), unit: 'm' });
    out.push({ group: 'balustrada', item: `Balustrada przy otworze — wypełnienie`, qty: r2(tk.guard.area), unit: 'm²' });
  }
  if (tk.total.length > 0) {
    out.push({ group: 'balustrada', item: `Balustrada razem`, qty: r2(tk.total.length), unit: 'm', note: `${r2(tk.total.area)} m² wypełnienia` });
    out.push({ group: 'balustrada', item: `Pochwyt ${railing.handrailMaterial === 'wood' ? 'drewniany' : 'stalowy'}`, qty: r2(tk.total.length), unit: 'm' });
  }
  if (tk.wallHandrail > 0) out.push({ group: 'balustrada', item: 'Pochwyt przyścienny Ø42 z uchwytami', qty: r2(tk.wallHandrail), unit: 'm' });
  return out;
}
