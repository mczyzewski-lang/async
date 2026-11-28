/**
 * Builds a text prompt for an image model (e.g. ChatGPT / GPT Image) that turns the
 * configurator's reference renders into a photorealistic photo of the real staircase.
 * Everything is derived from the configuration, so the prompt always matches the model.
 */
import { CONCRETE_FINISHES, STEELS, WOODS } from './catalog';
import type { FullLayout } from './layout';
import { rectD, rectW } from './math';
import type { RailingTakeoff } from './quantities';
import type { Analysis, Config } from './types';

export type PromptLang = 'pl' | 'en';
export type PromptShot = 'entrance' | 'perspective' | 'upper' | 'side';
export type PromptMood = 'day' | 'evening';

export interface PromptOptions {
  lang: PromptLang;
  shot: PromptShot;
  mood: PromptMood;
  /** number of reference images the user attaches */
  references: number;
  aspect: '4:5' | '3:2' | '16:9' | '1:1';
}

const cm = (m: number) => Math.round(m * 1000) / 10;
const n1 = (v: number, lang: PromptLang) => (lang === 'pl' ? String(Math.round(v * 10) / 10).replace('.', ',') : String(Math.round(v * 10) / 10));

const T = {
  en: {
    shape: { I: 'straight single flight', L: 'L-shaped, 90° turn with a corner landing', U: 'U-shaped, 180° return with a half-landing' },
    turn: { left: 'turning left', right: 'turning right' },
    structure: {
      A: 'a single central steel mono-stringer (rectangular box section) under the middle of the treads, slim steel brackets under each tread — floating look',
      B: 'two flat steel side stringers (12 mm plate) with the treads set between them',
      C: 'two zig-zag (sawtooth) steel side stringers following the step profile, treads resting on top',
      D: 'continuous folded steel plate forming treads and risers, wooden tread caps on top',
      E: 'light welded frame of slim rectangular steel tubes, each tread on its own steel frame',
      F: 'monolithic reinforced-concrete flights with a smooth architectural concrete / microcement finish, closed risers',
    },
    landing: {
      cantilever: 'self-supporting landing without any posts, rigidly connected to the flights (clear space underneath)',
      posts4: 'landing carried by four slim posts',
      posts2: 'landing frame connected to the flights plus two posts at the outer edge',
      wall: 'landing anchored into the adjacent wall',
    },
    railing: {
      A: 'very thin vertical steel balusters in an even rhythm',
      B: 'flat vertical steel slats',
      C: 'slim horizontal steel rods following the stair slope',
      D: 'thin perforated steel sheet panels in a slim frame',
      E: 'fine expanded-metal mesh panels in a slim steel frame',
      F: 'solid smooth steel plate panels',
      G: 'frameless clear laminated safety glass panels',
    },
    hand: { round: 'round', rect: 'rectangular', flat: 'flat' },
    finish: { matte: 'matte powder-coated', satin: 'satin', metallic: 'metallic', brushed: 'brushed' },
  },
  pl: {
    shape: { I: 'proste, jednobiegowe', L: 'w kształcie L, skręt 90° ze spocznikiem narożnym', U: 'w kształcie U, zawrót 180° ze spocznikiem w połowie wysokości' },
    turn: { left: 'skręcające w lewo', right: 'skręcające w prawo' },
    structure: {
      A: 'pojedyncza stalowa belka centralna (profil zamknięty) pod środkiem stopnic, smukłe wsporniki pod każdą stopnicą — efekt lewitacji',
      B: 'dwa płaskie stalowe policzki boczne (blacha 12 mm), stopnice osadzone między nimi',
      C: 'dwa stalowe policzki zygzakowe kopiujące kształt stopni, stopnice leżą na górze',
      D: 'ciągła gięta blacha stalowa tworząca stopnie i podstopnice, z drewnianymi nakładkami',
      E: 'lekka spawana rama ze smukłych profili prostokątnych, każda stopnica na własnej ramce',
      F: 'monolityczne biegi żelbetowe w gładkim wykończeniu betonu architektonicznego / mikrocementu, zamknięte podstopnice',
    },
    landing: {
      cantilever: 'spocznik samonośny bez słupów, sztywno połączony z biegami (wolna przestrzeń pod spodem)',
      posts4: 'spocznik na czterech smukłych słupach',
      posts2: 'rama spocznika zespolona z biegami i dwa słupy przy krawędzi zewnętrznej',
      wall: 'spocznik zakotwiony w przylegającej ścianie',
    },
    railing: {
      A: 'bardzo cienkie pionowe pręty stalowe w równym rytmie',
      B: 'płaskie pionowe płaskowniki stalowe',
      C: 'smukłe poziome pręty stalowe równoległe do spadku biegu',
      D: 'panele z cienkiej blachy perforowanej w smukłej ramie',
      E: 'panele z drobnej siatki cięto-ciągnionej w smukłej ramie',
      F: 'pełne, gładkie panele z blachy stalowej',
      G: 'bezramowe tafle przezroczystego szkła bezpiecznego laminowanego',
    },
    hand: { round: 'okrągły', rect: 'prostokątny', flat: 'płaski' },
    finish: { matte: 'matowa malowana proszkowo', satin: 'satynowa', metallic: 'metaliczna', brushed: 'szczotkowana' },
  },
} as const;

const WOOD_EN: Record<string, string> = {
  'oak-natural': 'natural light oak',
  'oak-white': 'whitewashed oak',
  'oak-honey': 'warm honey oak',
  'oak-smoked': 'smoked oak',
  walnut: 'dark American walnut',
  ash: 'natural ash with pronounced grain',
  'oak-black': 'black-stained oak',
};
const STEEL_EN: Record<string, string> = {
  black: 'black (RAL 9005)',
  anthracite: 'anthracite grey (RAL 7016)',
  white: 'white (RAL 9016)',
  lightgrey: 'light grey (RAL 7035)',
  bronze: 'dark bronze',
  champagne: 'champagne metallic',
  brushed: 'brushed stainless steel',
};
const CONCRETE_EN: Record<string, string> = { white: 'white concrete', light: 'light grey microcement', graphite: 'graphite microcement' };

export function buildImagePrompt(config: Config, layout: FullLayout, analysis: Analysis, takeoff: RailingTakeoff, o: PromptOptions): string {
  const L = o.lang;
  const t = T[L];
  const { room, stair, structure, treads, railing, lighting } = config;
  const en = L === 'en';
  const wood = en ? WOOD_EN[treads.wood] : WOODS.find((w) => w.id === treads.wood)!.name.toLowerCase();
  const steelName = (preset: string, color: string) => {
    if (en) return STEEL_EN[preset] ?? `custom colour ${color}`;
    const s = STEELS.find((x) => x.id === preset);
    return s ? `${s.name.toLowerCase()}${s.code ? ` (${s.code})` : ''}` : `kolor ${color}`;
  };
  const steel = `${steelName(structure.steelPreset, structure.steelColor)}, ${t.finish[structure.steelFinish]}`;
  const railSteel = `${steelName(railing.colorPreset, railing.color)}, ${t.finish[railing.finish]}`;
  const concrete = en ? CONCRETE_EN[structure.concreteFinish ?? 'white'] : CONCRETE_FINISHES.find((c) => c.id === (structure.concreteFinish ?? 'white'))!.name.toLowerCase();
  const hand = `${t.hand[railing.handrailStyle]} ${railing.handrailMaterial === 'wood' ? (en ? `${wood} wood` : `drewniany (${wood})`) : en ? `steel (${railSteel})` : `stalowy (${railSteel})`}`;
  const N = analysis.riserCount;
  const split = analysis.flightsRisers.join(' + ');
  const land = layout.landings[0];
  const shapeLine = `${t.shape[stair.shape]}${stair.shape !== 'I' ? `, ${t.turn[stair.turn]}` : ''}`;
  const closed = structure.type === 'F' || structure.type === 'D' || (structure.risers === 'closed' && structure.type !== 'A');
  const isGlass = railing.type === 'G';
  const glassMount = isGlass
    ? railing.glassMount === 'base'
      ? en
        ? `, set into a continuous ${railing.glassBase === 'white' ? 'white plastered' : railing.glassBase === 'concrete' ? 'concrete' : 'steel'} base band running along the flights (no visible clamps)`
        : `, osadzone w ciągłej ${railing.glassBase === 'white' ? 'białej, otynkowanej' : railing.glassBase === 'concrete' ? 'betonowej' : 'stalowej'} obudowie biegnącej wzdłuż biegów (bez widocznych uchwytów)`
      : en
        ? ', held by small round point fixings at the tread edges'
        : ', mocowane małymi okrągłymi uchwytami punktowymi przy krawędzi stopni'
    : '';
  const sides = (['outer', 'inner'] as const)
    .map((s) => ({ s, m: railing[s] }))
    .filter((x) => x.m !== 'none')
    .map((x) => {
      const name = stair.shape === 'I' ? (x.s === 'outer' ? (en ? 'left side' : 'lewa strona') : en ? 'right side' : 'prawa strona') : x.s === 'outer' ? (en ? 'outer side' : 'strona zewnętrzna') : en ? 'inner side' : 'strona wewnętrzna';
      return `${name}: ${x.m === 'wall' ? (en ? 'wall-mounted handrail' : 'pochwyt przyścienny') : en ? 'balustrade' : 'balustrada'}`;
    })
    .join('; ');
  const walls = (['back', 'left', 'right', 'front'] as const).filter((k) => room.walls[k]);
  const wallTxt = en
    ? walls.length === 4
      ? 'enclosed stairwell'
      : `walls on the ${walls.join(', ')} side(s), open-plan towards the rest`
    : walls.length === 4
      ? 'zamknięta klatka schodowa'
      : `ściany: ${walls.map((k) => ({ back: 'tył', left: 'lewa', right: 'prawa', front: 'przód' })[k]).join(', ')}, pozostałe strony otwarte na wnętrze`;
  const evening = o.mood === 'evening';
  const led = lighting.led;

  const shot = {
    entrance: en ? 'Eye-level shot (about 160 cm) from the foot of the stairs looking up the first flight' : 'Ujęcie z poziomu oczu (ok. 160 cm) od wejścia na schody, patrząc w górę pierwszego biegu',
    perspective: en ? 'Three-quarter architectural view from a corner of the room showing the whole staircase and landing' : 'Ujęcie architektoniczne 3/4 z narożnika pomieszczenia, widać całe schody i spocznik',
    upper: en ? 'View from the upper floor looking down the stairs' : 'Widok z piętra, patrząc w dół schodów',
    side: en ? 'Straight-on side view showing the stair profile and structure' : 'Widok z boku na wprost, pokazujący profil schodów i konstrukcję',
  }[o.shot];

  if (en) {
    return [
      `Create a photorealistic architectural interior photograph of a real, built custom staircase. Use the ${o.references} attached reference image(s) from a 3D configurator (perspective, eye level, side elevation, top plan) as the exact geometric blueprint.`,
      `Keep the geometry exactly as in the references: the same stair shape, turn direction, number of steps, landing position and size, structure and railing layout. Do not add or remove steps, do not change proportions, do not mirror the layout. Only make the materials, light and surroundings look real.`,
      ``,
      `STAIRCASE`,
      `- Shape: ${shapeLine}.`,
      `- ${N} risers of ${n1(cm(analysis.riserHeight), L)} cm (floor-to-floor ${cm(room.height)} cm)${stair.shape !== 'I' ? `, split ${split} between the flights` : ''}; going ${n1(cm(analysis.going), L)} cm; flight width ${cm(stair.flightWidth)} cm.`,
      land ? `- Landing ${cm(rectW(land.rect))} × ${cm(rectD(land.rect))} cm at ${cm(land.topY)} cm height; ${t.landing[structure.landingSupport]}.` : '',
      stair.shape === 'U' ? `- Gap between the two flights: ${cm(stair.gap)} cm.` : '',
      `- Structure: ${t.structure[structure.type]}${structure.type === 'F' ? `, colour: ${concrete}` : `, colour: ${steel}`}.`,
      `- Treads: solid ${wood}, ${n1(cm(stair.treadThickness), L)} cm thick, ${n1(cm(stair.nosing), L)} cm nosing, ${treads.edge === 'rounded' ? 'slightly rounded edges' : 'crisp straight edges'}, visible natural wood grain; ${closed ? 'closed risers' : 'open risers (see-through between treads)'}.`,
      led ? `- Lighting in the stairs: warm ${lighting.ledTemp === 'warm' ? '2700 K' : '4000 K'} LED strip hidden under every tread nosing, ${closed ? 'casting a soft glow onto each riser' : 'casting soft light onto the step below'}.` : '',
      `- Balustrade: ${t.railing[railing.type]}${glassMount}, ${cm(railing.height)} cm high, ${hand} handrail${!isGlass && railing.type !== 'F' ? `, steel colour ${railSteel}` : ''}; ${sides}${railing.landing && layout.landings.length ? '; continues around the landing' : ''}${railing.openingGuard ? '; guard rail around the floor opening upstairs' : ''}. Total about ${n1(takeoff.total.length, L)} running metres.`,
      ``,
      `ROOM`,
      `- Space ${cm(room.width)} × ${cm(room.depth)} cm, ceiling/upper floor slab ${cm(room.slabThickness)} cm thick with the stair opening; ${wallTxt}.`,
      `- Warm white smooth plaster walls, light natural oak plank floor, minimalist modern / Scandinavian interior, sparse decor (a large ceramic vase with dry branches, a textured artwork on the wall).`,
      ``,
      `PHOTOGRAPHY`,
      `- ${shot}.`,
      evening
        ? `- Evening atmosphere: warm, dim interior light${led ? ', the LED stair lighting is the main light source and glows clearly' : ''}, a window showing dusk.`
        : `- Soft natural daylight from a window, gentle realistic shadows${led ? ', the LED stair lighting switched on and subtly visible' : ''}.`,
      `- Full-frame camera, 24–35 mm lens, vertical lines kept straight, realistic materials: wood grain, ${structure.type === 'F' ? 'matte concrete texture' : 'steel finish'}${isGlass ? ', subtle glass reflections and green glass edges' : ''}.`,
      `- No people, no text, no logos, no watermarks, no dimension lines or UI elements from the references.`,
      `- Aspect ratio ${o.aspect}, high resolution. Deliver the final image as a PNG file.`,
    ]
      .filter((x) => x !== '')
      .join('\n');
  }

  return [
    `Stwórz fotorealistyczne zdjęcie wnętrza z prawdziwymi, wykonanymi schodami na wymiar. Dołączone obrazy referencyjne (${o.references}) z konfiguratora 3D (perspektywa, poziom oczu, widok z boku, rzut z góry) traktuj jako dokładny wzór geometrii.`,
    `Zachowaj geometrię dokładnie jak na referencjach: ten sam kształt, kierunek skrętu, liczbę stopni, położenie i wymiar spocznika, konstrukcję i układ balustrad. Nie dodawaj ani nie usuwaj stopni, nie zmieniaj proporcji, nie odbijaj lustrzanie układu. Zmień tylko materiały, światło i otoczenie tak, żeby wyglądały jak prawdziwe.`,
    ``,
    `SCHODY`,
    `- Kształt: ${shapeLine}.`,
    `- ${N} stopni po ${n1(cm(analysis.riserHeight), L)} cm (wysokość kondygnacji ${cm(room.height)} cm)${stair.shape !== 'I' ? `, podział ${split} między biegi` : ''}; głębokość stopnia ${n1(cm(analysis.going), L)} cm; szerokość biegu ${cm(stair.flightWidth)} cm.`,
    land ? `- Spocznik ${cm(rectW(land.rect))} × ${cm(rectD(land.rect))} cm na wysokości ${cm(land.topY)} cm; ${t.landing[structure.landingSupport]}.` : '',
    stair.shape === 'U' ? `- Odstęp między biegami: ${cm(stair.gap)} cm.` : '',
    `- Konstrukcja: ${t.structure[structure.type]}${structure.type === 'F' ? `, kolor: ${concrete}` : `, kolor: ${steel}`}.`,
    `- Stopnice: lite drewno — ${wood}, grubość ${n1(cm(stair.treadThickness), L)} cm, nosek ${n1(cm(stair.nosing), L)} cm, ${treads.edge === 'rounded' ? 'lekko zaokrąglone krawędzie' : 'ostre, proste krawędzie'}, widoczne naturalne usłojenie; ${closed ? 'zamknięte podstopnice' : 'otwarte podstopnice (prześwity między stopniami)'}.`,
    led ? `- Oświetlenie schodów: ciepła taśma LED ${lighting.ledTemp === 'warm' ? '2700 K' : '4000 K'} ukryta pod noskiem każdej stopnicy, ${closed ? 'rzucająca miękką poświatę na podstopnicę' : 'oświetlająca stopień poniżej'}.` : '',
    `- Balustrada: ${t.railing[railing.type]}${glassMount}, wysokość ${cm(railing.height)} cm, pochwyt ${hand}${!isGlass && railing.type !== 'F' ? `, kolor stali: ${railSteel}` : ''}; ${sides}${railing.landing && layout.landings.length ? '; ciągnie się wokół spocznika' : ''}${railing.openingGuard ? '; balustrada wokół otworu w stropie na piętrze' : ''}. Łącznie ok. ${n1(takeoff.total.length, L)} mb.`,
    ``,
    `POMIESZCZENIE`,
    `- Przestrzeń ${cm(room.width)} × ${cm(room.depth)} cm, strop ${cm(room.slabThickness)} cm z otworem na schody; ${wallTxt}.`,
    `- Ciepłe białe, gładkie ściany, posadzka z jasnych desek dębowych, minimalistyczne nowoczesne / skandynawskie wnętrze, oszczędne dekoracje (duży ceramiczny wazon z suchymi gałązkami, strukturalny obraz na ścianie).`,
    ``,
    `FOTOGRAFIA`,
    `- ${shot}.`,
    evening
      ? `- Wieczorny nastrój: ciepłe, przygaszone światło${led ? ', oświetlenie LED schodów jest głównym źródłem światła i wyraźnie świeci' : ''}, za oknem zmierzch.`
      : `- Miękkie światło dzienne z okna, delikatne realistyczne cienie${led ? ', oświetlenie LED schodów włączone i subtelnie widoczne' : ''}.`,
    `- Pełnoklatkowy aparat, obiektyw 24–35 mm, pionowe linie proste, realistyczne materiały: usłojenie drewna, ${structure.type === 'F' ? 'matowa faktura betonu' : 'wykończenie stali'}${isGlass ? ', subtelne odbicia i zielonkawe krawędzie szkła' : ''}.`,
    `- Bez ludzi, bez napisów, logotypów i znaków wodnych, bez linii wymiarowych i elementów interfejsu z referencji.`,
    `- Proporcje ${o.aspect}, wysoka rozdzielczość. Zapisz gotowy obraz jako plik PNG.`,
  ]
    .filter((x) => x !== '')
    .join('\n');
}
