/**
 * Builds the places the school sign-up form suggests, one file per African
 * country, from OpenStreetMap (© OpenStreetMap contributors, ODbL):
 *
 *   node scripts/geo/build-places.mjs <cache-dir> [ISO3 ...]
 *
 * Each country is asked once from the Overpass API and the answer kept in
 * <cache-dir>, so a run that stops half way resumes, and the files can be rebuilt
 * without asking again. The output goes to frontend/public/geo/<ISO3>.json.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.resolve(here, '../../frontend/public/geo');
const SERVER = 'https://overpass-api.de/api/interpreter';

/** How far from a city's or a town's centre a place still belongs to it. */
const RADIUS_KM = { city: 25, town: 7 };

const query = (alpha2) => `[out:json][timeout:300];
area["ISO3166-1"="${alpha2}"][admin_level=2]->.country;
node(area.country)[place~"^(city|town|borough|suburb|quarter|neighbourhood)$"];
out body;
(
  way(area.country)[place~"^(borough|suburb|quarter|neighbourhood)$"];
  relation(area.country)[place~"^(borough|suburb|quarter|neighbourhood)$"];
  relation(area.country)[boundary=administrative][admin_level~"^(6|7|8|9|10)$"];
);
out tags center;`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function download(alpha2, cache) {
  const file = path.join(cache, `${alpha2}.json`);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    // Not asked yet.
  }
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const response = await fetch(SERVER, {
        method: 'POST',
        headers: { 'User-Agent': 'school-geo-build/1.0' },
        body: new URLSearchParams({ data: query(alpha2) }),
        signal: AbortSignal.timeout(400_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const answer = await response.json();
      // A query cut short answers 200 with a remark: not a result to keep.
      if (answer.remark) throw new Error(answer.remark);
      await writeFile(file, JSON.stringify(answer));
      await sleep(5_000);
      return answer;
    } catch (error) {
      console.log(`  ${alpha2} attempt ${attempt}: ${error.message.slice(0, 120)}`);
      await sleep(30_000 * attempt);
    }
  }
  return null;
}

/** French first, as the application is, then the name on the ground. */
const nameOf = (tags) => (tags['name:fr'] ?? tags.name ?? '').trim();

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

/** The city a place belongs to: a city in reach, else the nearest town in reach. */
function ownerOf(place, cities) {
  let best = null;
  for (const city of cities) {
    const distance = distanceKm(place, city);
    if (distance > RADIUS_KM[city.kind]) continue;
    const rank = city.kind === 'city' ? 0 : 1;
    if (!best || rank < best.rank || (rank === best.rank && distance < best.distance)) {
      best = { city, rank, distance };
    }
  }
  return best?.city;
}

/** Accents, case and punctuation aside: how two spellings of one name are told. */
const fold = (name) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '');

/** One spelling per name, the most accented one, in French order. */
function sorted(names) {
  const best = new Map();
  const accents = (name) => name.normalize('NFD').match(/\p{Diacritic}/gu)?.length ?? 0;
  for (const name of names) {
    const kept = best.get(fold(name));
    if (kept === undefined || accents(name) > accents(kept)) best.set(fold(name), name);
  }
  return [...best.values()].sort((a, b) => a.localeCompare(b, 'fr'));
}

function build(elements) {
  const at = (e) => ({ lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon });
  const named = elements.filter((e) => e.tags && nameOf(e.tags) && at(e).lat !== undefined);
  const cities = named
    .filter((e) => e.type === 'node' && ['city', 'town'].includes(e.tags.place))
    .map((e) => ({
      ...at(e),
      kind: e.tags.place,
      name: nameOf(e.tags),
      communes: new Set(),
      quarters: new Set(),
    }));

  for (const element of named) {
    const { place, boundary, admin_level: level } = element.tags;
    if (place === 'city' || place === 'town') continue;
    const name = nameOf(element.tags);
    // Communes and arrondissements sit at levels that differ by country: below
    // level 6, or saying so in their name.
    const isCommune =
      place === 'borough' ||
      (boundary === 'administrative' &&
        (Number(level) >= 7 || /arrondissement|commune/i.test(name)));
    const isQuarter = ['suburb', 'quarter', 'neighbourhood'].includes(place);
    if (!isCommune && !isQuarter) continue;
    const city = ownerOf(at(element), cities);
    if (!city || name === city.name) continue;
    city[isCommune ? 'communes' : 'quarters'].add(name.slice(0, 100));
  }

  // Two places of one name are offered once.
  const byName = new Map();
  for (const city of cities) {
    const same = byName.get(city.name);
    if (!same) {
      byName.set(city.name, city);
      continue;
    }
    city.communes.forEach((name) => same.communes.add(name));
    city.quarters.forEach((name) => same.quarters.add(name));
  }
  return sorted([...byName.keys()]).map((name) => {
    const { communes, quarters } = byName.get(name);
    return {
      name: name.slice(0, 100),
      ...(communes.size && { communes: sorted(communes) }),
      ...(quarters.size && { quarters: sorted(quarters) }),
    };
  });
}

const [cache, ...only] = process.argv.slice(2);
if (!cache) throw new Error('Usage: node scripts/geo/build-places.mjs <cache-dir> [ISO3 ...]');
const countries = JSON.parse(await readFile(path.join(here, 'african-countries.json'), 'utf8'));
await mkdir(cache, { recursive: true });
await mkdir(OUTPUT, { recursive: true });

const failed = [];
for (const [alpha3, [alpha2]] of Object.entries(countries)) {
  if (only.length && !only.includes(alpha3)) continue;
  const answer = await download(alpha2, cache);
  if (!answer) {
    failed.push(alpha3);
    continue;
  }
  const cities = build(answer.elements);
  await writeFile(
    path.join(OUTPUT, `${alpha3}.json`),
    `${JSON.stringify({ country: alpha3, cities })}\n`,
  );
  const total = (key) => cities.reduce((sum, city) => sum + (city[key]?.length ?? 0), 0);
  console.log(
    `${alpha3}: ${cities.length} cities, ${total('communes')} communes, ${total('quarters')} quarters`,
  );
}
console.log(failed.length ? `FAILED: ${failed.join(' ')}` : 'All countries built');
