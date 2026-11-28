import { computeQuantities, computeRailingTakeoff } from '../engine/quantities';
import { getAnalysis, getLayout, getRuns } from '../engine/solve';
import { captureRef, useStore } from '../store/useStore';

function download(name: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

export function buildExport() {
  const { config } = useStore.getState();
  const layout = getLayout(config.room, config.stair);
  const runs = getRuns(layout, config.room, config.railing.outer, config.railing.inner, config.railing.landing, config.railing.openingGuard);
  const analysis = getAnalysis(layout, config);
  return {
    app: 'Stair Studio',
    format: 'stair-studio/config',
    version: config.version,
    exportedAt: new Date().toISOString(),
    units: 'm',
    disclaimer: 'Koncepcja wizualizacyjna — nie zastępuje obliczeń konstruktora ani dokumentacji wykonawczej.',
    config,
    computed: {
      riserCount: analysis.riserCount,
      riserHeight: analysis.riserHeight,
      going: analysis.going,
      treadDepth: analysis.treadDepth,
      blondel: analysis.blondel,
      angleDeg: analysis.angleDeg,
      flights: layout.flights.map((f) => ({ risers: f.risers, treads: f.treads, run: f.run, baseY: f.baseY, topY: f.topY, dir: f.dir })),
      landings: layout.landings.map((l) => ({ rect: l.rect, elevation: l.topY })),
      footprint: analysis.footprint,
      footprintSize: analysis.footprintSize,
      clearances: analysis.clearances,
      headroomMin: analysis.headroomMin,
      opening: layout.opening.rect,
      railing: computeRailingTakeoff(runs, config.railing),
      status: analysis.status,
      issues: analysis.issues,
    },
    quantities: computeQuantities(layout, config, runs),
  };
}

export function exportJSON() {
  const data = buildExport();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  download(`stair-studio-${stamp()}.json`, url);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  useStore.getState().notify('Wyeksportowano konfigurację JSON', 'ok');
}

export function exportPNG() {
  const cap = captureRef.current;
  if (!cap) return;
  download(`stair-studio-${stamp()}.png`, cap());
  useStore.getState().notify('Zapisano zrzut wizualizacji PNG', 'ok');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const REFERENCE_VIEWS = [
  { mode: 'perspective', label: 'perspektywa' },
  { mode: 'eye', label: 'poziom-oczu' },
  { mode: 'side', label: 'bok' },
  { mode: 'top', label: 'rzut' },
] as const;

/**
 * Saves a set of clean reference renders (no dimension lines) as separate PNG files,
 * ready to attach to an image model together with the generated prompt.
 */
export async function exportReferenceViews(onProgress?: (i: number, n: number) => void) {
  const st = useStore.getState();
  const prev = { camera: st.view.camera, showDims: st.view.showDims, showFootprint: st.view.showFootprint, eye: st.view.eye };
  const ts = stamp();
  st.setView({ showDims: false, showFootprint: false, eye: 'bottom' });
  let saved = 0;
  try {
    for (let i = 0; i < REFERENCE_VIEWS.length; i++) {
      const v = REFERENCE_VIEWS[i];
      onProgress?.(i + 1, REFERENCE_VIEWS.length);
      useStore.getState().setView({ camera: v.mode });
      await sleep(2200); // camera transition + projection fade
      const cap = captureRef.current;
      if (!cap) continue;
      download(`stair-studio-${ts}-${i + 1}-${v.label}.png`, cap());
      saved++;
      await sleep(250);
    }
  } finally {
    useStore.getState().setView(prev);
  }
  useStore.getState().notify(saved ? `Zapisano ${saved} widoki PNG do referencji` : 'Nie udało się zapisać widoków', saved ? 'ok' : 'error');
  return saved;
}

export async function importJSON(file: File) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const cfg = data.config ?? data;
    if (!cfg.room || !cfg.stair) throw new Error('bad');
    useStore.getState().setConfig(cfg);
    useStore.getState().notify('Wczytano konfigurację z pliku', 'ok');
  } catch {
    useStore.getState().notify('Nieprawidłowy plik konfiguracji', 'error');
  }
}
