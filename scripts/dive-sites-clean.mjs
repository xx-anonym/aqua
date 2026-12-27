// Turns OpenStreetMap objects into the compact rows of public/catalog/divesites.json.

const BUSINESS_KEYS = [
  'shop', 'office', 'amenity', 'tourism', 'club', 'craft', 'building', 'addr:street', 'addr:housenumber', 'phone',
  'contact:phone', 'email', 'contact:email', 'contact:website', 'opening_hours', 'scuba_diving:courses',
  'scuba_diving:rental', 'scuba_diving:filling', 'scuba_diving:air_filling', 'scuba_diving:repair',
];
const INDOOR = new Set(['sports_centre', 'swimming_pool', 'water_park', 'fitness_centre']);
const BUSINESS_NAME =
  /\b(dive|diving|scuba)[\s-]*(cent(er|re)|school|club|shop|resort|base|college|academy)\b|tauch(schule|center|club|shop|verein|zentrum)|(club|centre|école|ecole) (de |international de )?plong|(club|centro|escuela).* de buceo|e\.\s?v\.$/i;
/** Names that say nothing: the entry would only be noise in the list. */
const GENERIC = /^(dive ?(site|spot|base|point|center|centre)|diving( (site|spot|centre|center))?|scuba( diving)?|reef|riff|wreck|wrack|shipwreck|épave|test|dfh)$/i;

const latin = (s) => s && /\p{Script=Latin}/u.test(s);

/** The German or English name where the local one is written in another script. */
export function siteName(t) {
  const local = t.name ?? t['scuba_diving:name'];
  const candidates = latin(local) ? [local] : [t['name:de'], t['name:en'], t.int_name, t['scuba_diving:name'], t['name:fr'], local];
  return (candidates.find(Boolean) ?? '').replace(/\s*\((dive ?site|tauchplatz|unmarked site)\)$/i, '').replace(/\s+/g, ' ').trim();
}

/** "30", "30 m", "18-30 m" → 30; feet and free text → null. */
export function depth(v) {
  const m = /^(?:\d+(?:[.,]\d+)?\s*-\s*)?(\d+(?:[.,]\d+)?)\s*(m|meter|metres?|meters)?$/i.exec((v ?? '').trim());
  const d = m ? Math.round(Number(m[1].replace(',', '.'))) : 0;
  return d > 0 && d <= 200 ? d : null;
}

function types(t) {
  const out = new Set();
  const text = Object.entries(t)
    .filter(([k, v]) => k === 'scuba_diving:type' || (k.startsWith('scuba_diving:type:') && v !== 'no'))
    .map(([k, v]) => (k === 'scuba_diving:type' ? v : k.split(':')[2]))
    .join(';');
  if (t.historic === 'wreck' || t['seamark:type'] === 'wreck' || /wreck/.test(text)) out.add('Wreck');
  if (t.natural === 'reef' || /reef/.test(text)) out.add('Reef');
  if (/wall/.test(text)) out.add('Wall');
  if (/drift/.test(text)) out.add('Drift');
  if (t.natural === 'cave_entrance' || /cave/.test(text)) out.add('Cave');
  if ((t.natural === 'water' && t.water !== 'river') || /\blake\b/.test(text)) out.add('Lake');
  return [...out];
}

const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111320, (a[2] - b[2]) * 111320 * Math.cos((a[1] * Math.PI) / 180));

export function cleanSites(objects) {
  const perCountry = new Map();
  for (const o of objects) for (const c of o.countries) perCountry.set(c, (perCountry.get(c) ?? 0) + 1);
  const rows = [];
  for (const { tags: t, lat, lng, countries } of objects) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const spot = t['scuba_diving:divespot'];
    const marked = spot != null && spot !== 'no';
    const scuba = marked || t.sport === 'scuba_diving';
    const feature = t.natural === 'reef' || t.historic === 'wreck';
    const name = siteName(t);
    if (!name || !latin(name) || GENERIC.test(name)) continue;
    const business = BUSINESS_KEYS.some((k) => t[k]) || INDOOR.has(t.leisure) || BUSINESS_NAME.test(name);
    if (!marked && !feature && (spot === 'no' || business)) continue;
    if (marked && BUSINESS_NAME.test(name) && BUSINESS_KEYS.some((k) => t[k])) continue;
    // Overseas territories lie inside their state's boundary too: the rarer code is the more exact one.
    const country = [...countries].sort((a, b) => perCountry.get(a) - perCountry.get(b))[0] ?? null;
    const row = [name, Number(lat.toFixed(5)), Number(lng.toFixed(5)), scuba ? 1 : 0, country, depth(t['scuba_diving:maxdepth']), types(t)];
    rows.push(row);
  }
  // The same place is often mapped twice (reef area and dive spot): keep the dive site.
  rows.sort((a, b) => b[3] - a[3] || (b[5] ?? 0) - (a[5] ?? 0) || a[0].localeCompare(b[0], 'en') || a[1] - b[1] || a[2] - b[2]);
  const seen = new Map();
  const kept = rows.filter((r) => {
    const key = r[0].toLowerCase();
    const same = seen.get(key) ?? seen.set(key, []).get(key);
    if (same.some((o) => metres(o, r) < 500)) return false;
    same.push(r);
    return true;
  });
  return kept.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
}
