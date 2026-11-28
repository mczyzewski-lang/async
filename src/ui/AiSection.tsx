import { Check, Copy, Images, Image as ImageIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildImagePrompt, type PromptLang, type PromptMood, type PromptOptions, type PromptShot } from '../engine/aiPrompt';
import { useAnalysis, useLayout, useRailingTakeoff } from '../store/derived';
import { useStore } from '../store/useStore';
import { Label, Segmented } from './controls';
import { REFERENCE_VIEWS, exportPNG, exportReferenceViews } from './exporting';

/** Reference renders (PNG) + a ready prompt for an image model such as ChatGPT / GPT Image. */
export function AiSection() {
  const config = useStore((s) => s.config);
  const layout = useLayout();
  const analysis = useAnalysis();
  const takeoff = useRailingTakeoff();
  const [lang, setLang] = useState<PromptLang>('pl');
  const [shot, setShot] = useState<PromptShot>('entrance');
  const [mood, setMood] = useState<PromptMood>(config.lighting.mode === 'night' ? 'evening' : 'day');
  const [aspect, setAspect] = useState<PromptOptions['aspect']>('4:5');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setMood(config.lighting.mode === 'night' ? 'evening' : 'day'), [config.lighting.mode]);

  const prompt = useMemo(
    () => buildImagePrompt(config, layout, analysis, takeoff, { lang, shot, mood, aspect, references: REFERENCE_VIEWS.length }),
    [config, layout, analysis, takeoff, lang, shot, mood, aspect],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      useStore.getState().notify('Skopiowano prompt do schowka', 'ok');
    } catch {
      // clipboard refused (sandboxed viewer, old browser): select the text for manual copy
      area.current?.focus();
      area.current?.select();
      useStore.getState().notify('Zaznaczono prompt — skopiuj go skrótem Ctrl/⌘ + C', 'info');
    }
  };

  const saveViews = async () => {
    setBusy('Zapisuję widoki…');
    await exportReferenceViews((i, n) => setBusy(`Zapisuję widok ${i} z ${n}…`));
    setBusy(null);
  };

  return (
    <>
      <div className="rounded-xl bg-sand px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-2">
        <div className="font-medium text-ink">Jak użyć</div>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>Zapisz widoki PNG (bez linii wymiarowych) — to wzór geometrii.</li>
          <li>Skopiuj prompt poniżej.</li>
          <li>W ChatGPT (generowanie obrazów) dołącz pliki PNG i wklej prompt.</li>
        </ol>
      </div>

      <div className="grid grid-cols-1 gap-2">
        <button
          onClick={saveViews}
          disabled={!!busy}
          className="flex items-center justify-center gap-2 rounded-xl bg-ink px-3 py-2.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          <Images size={14} strokeWidth={1.7} />
          {busy ?? `Zapisz ${REFERENCE_VIEWS.length} widoki PNG do referencji`}
        </button>
        <button
          onClick={exportPNG}
          disabled={!!busy}
          className="flex items-center justify-center gap-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-[12px] font-medium text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60"
        >
          <ImageIcon size={14} strokeWidth={1.7} />
          Zapisz bieżący widok PNG
        </button>
        <div className="text-[11px] text-faint">Widoki: {REFERENCE_VIEWS.map((v) => v.label).join(', ')}.</div>
      </div>

      <div>
        <Label>Ujęcie zdjęcia</Label>
        <Segmented
          size="sm"
          value={shot}
          onChange={setShot}
          options={[
            { value: 'entrance', label: 'Od wejścia' },
            { value: 'perspective', label: '3/4' },
            { value: 'upper', label: 'Z piętra' },
            { value: 'side', label: 'Z boku' },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Pora</Label>
          <Segmented
            size="sm"
            value={mood}
            onChange={setMood}
            options={[
              { value: 'day', label: 'Dzień' },
              { value: 'evening', label: 'Wieczór' },
            ]}
          />
        </div>
        <div>
          <Label>Język</Label>
          <Segmented
            size="sm"
            value={lang}
            onChange={setLang}
            options={[
              { value: 'pl', label: 'PL' },
              { value: 'en', label: 'EN' },
            ]}
          />
        </div>
      </div>
      <div>
        <Label>Proporcje obrazu</Label>
        <Segmented
          size="sm"
          value={aspect}
          onChange={setAspect}
          options={[
            { value: '4:5', label: '4:5' },
            { value: '3:2', label: '3:2' },
            { value: '16:9', label: '16:9' },
            { value: '1:1', label: '1:1' },
          ]}
        />
      </div>

      <div>
        <Label hint={lang === 'en' ? 'EN zwykle daje najwierniejszy wynik' : undefined}>Prompt do GPT</Label>
        <textarea
          id="ai-prompt"
          ref={area}
          readOnly
          value={prompt}
          rows={12}
          className="scroll-thin w-full resize-y rounded-xl border border-line bg-paper px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2 outline-none focus:border-ink"
        />
        <button
          onClick={copy}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-ink bg-paper px-3 py-2.5 text-[12.5px] font-medium text-ink hover:bg-ink hover:text-white"
        >
          {copied ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.7} />}
          {copied ? 'Skopiowano' : 'Kopiuj prompt'}
        </button>
      </div>
      <div className="text-[11px] leading-relaxed text-faint">
        Prompt budowany jest z bieżącej konfiguracji (wymiary, konstrukcja, drewno, balustrada, LED). Wygenerowany obraz to wizualizacja poglądowa — szczegóły
        może zmienić model AI.
      </div>
    </>
  );
}
