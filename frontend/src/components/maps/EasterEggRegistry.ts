export interface EasterEggItem {
  id: string;
  title: string;
  badgeName: string;
  triggerType: 'search' | 'landmark' | 'vehicle' | 'click';
  triggerHints: string[];
  description: string;
  funFact: string;
  coordinates?: { latitude: number; longitude: number };
  iconKind: 'van' | 'banyan' | 'glasshouse' | 'owl' | 'pavilion' | 'acoustic' | 'compass';
}

export const CITYSHIELD_EASTER_EGGS: EasterEggItem[] = [
  {
    id: 'egg-coffee-trail',
    title: 'The Dawn Filter Kaapi Van',
    badgeName: 'Morning Roast Tracker',
    triggerType: 'vehicle',
    triggerHints: ['coffee trail', 'filter kaapi', 'kaapi van'],
    description:
      'An in-app CityShield collectible vehicle cruising heritage avenue loops at dawn.',
    funFact:
      'Virtual digital-twin vehicle: celebrates Bengaluru’s iconic brass davara-tumbler morning coffee stops.',
    coordinates: { latitude: 12.9746, longitude: 77.6012 },
    iconKind: 'van',
  },
  {
    id: 'egg-cubbon-banyan',
    title: 'Century Banyan Sanctuary',
    badgeName: 'Canopy Whisperer',
    triggerType: 'landmark',
    triggerHints: ['banyan', 'cubbon canopy', 'show me the secret'],
    description:
      'Curated ecological Easter egg inside Bengaluru’s historic urban forest belt.',
    funFact:
      'Mature urban banyans cool micro-climates underneath their crown by 2–4 °C on peak afternoon days.',
    coordinates: { latitude: 12.9766, longitude: 77.5931 },
    iconKind: 'banyan',
  },
  {
    id: 'egg-lalbagh-glass',
    title: 'Botanical Conservatory Beacon',
    badgeName: 'Glasshouse Explorer',
    triggerType: 'landmark',
    triggerHints: ['glasshouse', 'conservatory', 'botanical secret'],
    description:
      'In-app CityShield badge honouring nineteenth-century conservatory architecture.',
    funFact:
      'Modeled after London’s Crystal Palace, the 1889 structure hosts seasonal botanical exhibitions.',
    coordinates: { latitude: 12.9507, longitude: 77.5848 },
    iconKind: 'glasshouse',
  },
  {
    id: 'egg-night-owl',
    title: 'Midnight Owl Courier',
    badgeName: 'Quiet Streets Navigator',
    triggerType: 'vehicle',
    triggerHints: ['midnight owl', 'night owl', 'late courier'],
    description:
      'A fictional CityShield digital-twin courier spotted when traffic calms.',
    funFact:
      'Fictional digital-twin character celebrating low-emission bicycle cargo deliveries across quiet lanes.',
    coordinates: { latitude: 12.9718, longitude: 77.6382 },
    iconKind: 'owl',
  },
  {
    id: 'egg-ulsoor-mirror',
    title: 'Mirror Water Pavilion',
    badgeName: 'Lakefront Observer',
    triggerType: 'landmark',
    triggerHints: ['mirror water', 'ulsoor pavilion', 'hidden lake'],
    description:
      'Curated CityShield discovery overlooking East Bengaluru’s largest urban lake.',
    funFact:
      'Healthy lake corridors act as natural heat sinks and storm-water buffers across dense city wards.',
    coordinates: { latitude: 12.9818, longitude: 77.6203 },
    iconKind: 'pavilion',
  },
  {
    id: 'egg-bugle-ridge',
    title: 'Bugle Rock Acoustic Ridge',
    badgeName: 'Granite Horizon Seeker',
    triggerType: 'landmark',
    triggerHints: ['bugle rock', 'peninsular gneiss', 'acoustic ridge'],
    description:
      'Secret geological collectible marking billion-year-old granite outcrops.',
    funFact:
      'Basavanagudi’s Peninsular Gneiss ridge preserves ancient Precambrian rock exposures right in the city.',
    coordinates: { latitude: 12.9429, longitude: 77.5689 },
    iconKind: 'acoustic',
  },
  {
    id: 'egg-verdant-origin',
    title: 'CityShield Atelier Compass',
    badgeName: 'Master Urban Cartographer',
    triggerType: 'search',
    triggerHints: ['cityshield origin', 'verdant atelier', 'secret compass', 'unlock all'],
    description:
      'Hidden builder Easter egg embedded inside CityShield AI Explore mode.',
    funFact:
      'Crafted in Porcelain Ivory, Deep Evergreen, and Jade — unifying environmental rigor with 3D spatial exploration.',
    coordinates: { latitude: 12.9716, longitude: 77.5946 },
    iconKind: 'compass',
  },
];

const STORAGE_KEY = 'cityshield_easter_eggs_v1';
const SOUND_KEY = 'cityshield_easter_eggs_sound_v1';

export interface EasterEggProgress {
  discoveredIds: string[];
  soundEnabled: boolean;
}

export function loadEasterEggProgress(): EasterEggProgress {
  if (typeof window === 'undefined') {
    return { discoveredIds: [], soundEnabled: true };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    const validIds = new Set(CITYSHIELD_EASTER_EGGS.map((e) => e.id));
    const discoveredIds = Array.isArray(parsed)
      ? Array.from(new Set(parsed.filter((id) => validIds.has(id))))
      : [];
    const rawSound = window.localStorage.getItem(SOUND_KEY);
    const soundEnabled = rawSound === null ? true : rawSound === 'true';
    return { discoveredIds, soundEnabled };
  } catch {
    return { discoveredIds: [], soundEnabled: true };
  }
}

export function saveEasterEggProgress(progress: EasterEggProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress.discoveredIds));
    window.localStorage.setItem(SOUND_KEY, String(progress.soundEnabled));
  } catch {
    // Ignore storage quota / restricted iframe contexts cleanly
  }
}

export function matchEasterEggByQuery(query: string): EasterEggItem | null {
  const norm = query.trim().toLowerCase();
  if (norm.length < 4) return null;
  for (const egg of CITYSHIELD_EASTER_EGGS) {
    if (egg.triggerHints.some((hint) => norm.includes(hint))) {
      return egg;
    }
  }
  return null;
}

export function claimEasterEgg(
  eggId: string,
  currentDiscovered: string[]
): { egg: EasterEggItem | null; newlyUnlocked: boolean; nextDiscovered: string[] } {
  const egg = CITYSHIELD_EASTER_EGGS.find((e) => e.id === eggId) ?? null;
  if (!egg) {
    return { egg: null, newlyUnlocked: false, nextDiscovered: currentDiscovered };
  }
  if (currentDiscovered.includes(eggId)) {
    return { egg, newlyUnlocked: false, nextDiscovered: currentDiscovered };
  }
  const nextDiscovered = [...currentDiscovered, eggId];
  return { egg, newlyUnlocked: true, nextDiscovered };
}

export function playEasterEggChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const start = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start + idx * 0.08);
      gain.gain.setValueAtTime(0.001, start + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.06, start + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + idx * 0.08 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start + idx * 0.08);
      osc.stop(start + idx * 0.08 + 0.28);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay restriction errors silently
  }
}
