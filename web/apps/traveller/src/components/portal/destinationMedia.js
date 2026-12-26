/**
 * Maps destination names / trip titles / service types to real local project
 * photography in /images/ so portal cards never show broken or empty slots.
 */
const DESTINATION_IMAGE_RULES = [
  { match: ['cappadocia', 'kapadokya', 'goreme', 'göreme', 'balloon', 'uchisar'], src: '/images/route1.avif' },
  { match: ['istanbul', 'bosphorus', 'boğaz', 'sultanahmet', 'galata', 'hagia'], src: '/images/route2.avif' },
  { match: ['antalya', 'kas', 'kaş', 'kalkan', 'alanya', 'kemer', 'mediterranean', 'kaleici'], src: '/images/route3.avif' },
  { match: ['bodrum', 'fethiye', 'marmaris', 'gocek', 'göcek', 'blue cruise', 'gulet', 'yacht', 'cruise'], src: '/images/route4.avif' },
  { match: ['pamukkale', 'hierapolis', 'travertine', 'thermal'], src: '/images/route5.avif' },
  { match: ['ephesus', 'efes', 'izmir', 'cesme', 'çeşme', 'kusadasi', 'kuşadası', 'sirince'], src: '/images/route6.avif' },
];

const FALLBACK_IMAGES = [
  '/images/route1.avif',
  '/images/route2.avif',
  '/images/route3.avif',
  '/images/route4.avif',
  '/images/route5.avif',
  '/images/route6.avif',
];

export function resolveDestinationImage(hint = '', index = 0) {
  const normalized = String(hint || '').toLowerCase();
  if (normalized) {
    for (const rule of DESTINATION_IMAGE_RULES) {
      if (rule.match.some((kw) => normalized.includes(kw))) {
        return rule.src;
      }
    }
  }
  return FALLBACK_IMAGES[Math.abs(index) % FALLBACK_IMAGES.length];
}

export const INSPIRATION_DESTINATIONS = [
  {
    id: 'cappadocia',
    slug: 'cappadocia',
    name: 'Cappadocia',
    region: 'Central Anatolia',
    tagline: 'Fairy chimneys, cave suites & sunrise balloons',
    image: '/images/route1.avif',
  },
  {
    id: 'istanbul',
    slug: 'istanbul',
    name: 'Istanbul',
    region: 'Marmara',
    tagline: 'Historic domes, Bosphorus cruises & grand bazaars',
    image: '/images/route2.avif',
  },
  {
    id: 'antalya',
    slug: 'antalya',
    name: 'Antalya',
    region: 'Mediterranean',
    tagline: 'Turquoise bays, Old Town alleys & ancient ruins',
    image: '/images/route3.avif',
  },
  {
    id: 'bodrum',
    slug: 'bodrum',
    name: 'Bodrum',
    region: 'Aegean Coast',
    tagline: 'Blue Cruise gulets, marinas & coastal retreats',
    image: '/images/route4.avif',
  },
  {
    id: 'pamukkale',
    slug: 'pamukkale',
    name: 'Pamukkale',
    region: 'Aegean',
    tagline: 'White travertine terraces & Hierapolis pools',
    image: '/images/route5.avif',
  },
  {
    id: 'efes',
    slug: 'efes',
    name: 'Ephesus',
    region: 'Izmir',
    tagline: 'Library of Celsus & timeless marble streets',
    image: '/images/route6.avif',
  },
];
