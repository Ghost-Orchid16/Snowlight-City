/** The files of the models: which ones the first picture needs, and getting them. */
const BASE = import.meta.env.BASE_URL;

/** Every family of models in the city. No others than those of the first list stand near the place where the game begins (npm run check:city). */
export const START_FAMILIES = ['trees', 'street', 'vehicles', 'people', 'yard', 'park', 'rowhouses', 'houses', 'shops', 'civic'] as const;
export const OTHER_FAMILIES = ['stores', 'landmarks', 'towers', 'skyline', 'apartments', 'flats', 'lofts', 'bridges', 'lake'] as const;

/** Enough to begin with: the lightest version of everything, and the light one of what is near. What moves needs all its versions (movers.ts, floes.ts). */
export const FIRST_FILES: readonly string[] = [
  ...[...START_FAMILIES, ...OTHER_FAMILIES].map((family) => `${family}_least`),
  ...START_FAMILIES.map((family) => `${family}_far`),
  ...['street', 'vehicles', 'people'],
  ...['water', 'water_far', 'water_least'],
];
/** And the rest, which can come while the game is on: first what one sees when zooming in right away. */
export const LATER_FILES: readonly string[] = [...START_FAMILIES.filter((name) => !FIRST_FILES.includes(name)), ...OTHER_FAMILIES.map((family) => `${family}_far`), ...OTHER_FAMILIES];

const asked = new Map<string, Promise<ArrayBuffer>>();

export const modelUrl = (file: string): string => `${BASE}models/${file}`;

/** The bytes of a file: it is only asked for once. */
export function fileOf(url: string): Promise<ArrayBuffer> {
  const known = asked.get(url);
  if (known) return known;
  const coming = fetch(url).then((answer) => {
    if (!answer.ok) throw new Error(`${url}: HTTP ${answer.status}`);
    return answer.arrayBuffer();
  });
  coming.catch(() => undefined); // whoever takes it hears of it
  asked.set(url, coming);
  return coming;
}
