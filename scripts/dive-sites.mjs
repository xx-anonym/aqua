// Builds public/catalog/divesites.json: named dive sites, reefs and wrecks worldwide from
// OpenStreetMap (ODbL), for the search in "Tauchplatz anlegen". The app searches this file on the
// device, so the search also works offline and depends on no other server.
//
//   node scripts/dive-sites.mjs            (behind a proxy: NODE_USE_ENV_PROXY=1)
//
// Run by hand now and then; not part of the build. Source: the QLever SPARQL service of the
// University of Freiburg, which serves the OpenStreetMap planet.
import { writeFileSync } from 'node:fs';
import { cleanSites } from './dive-sites-clean.mjs';

const ENDPOINT = 'https://qlever.dev/api/osm-planet';
const PREFIX = `PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>`;
const WHICH = `{ ?s osmkey:sport "scuba_diving" } UNION { ?s osmkey:scuba_diving:divespot ?d }
  UNION { ?s osmkey:natural "reef" . ?s osmkey:name ?n } UNION { ?s osmkey:historic "wreck" . ?s osmkey:name ?n }`;

async function query(body) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'text/tab-separated-values', 'User-Agent': 'aqua-dive-log/1.0' },
    body: new URLSearchParams({ query: `${PREFIX}\n${body}` }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return (await res.text()).split('\n').slice(1).filter(Boolean).map((l) => l.split('\t'));
}
const literal = (s) => (/^"(.*)"(@\S+|\^\^\S+)?$/s.exec(s)?.[1] ?? s).replace(/\\(.)/g, '$1');

const [tagRows, geoRows, countryRows] = await Promise.all([
  query(`SELECT DISTINCT ?s ?k ?v WHERE { ${WHICH} ?s ?k ?v . FILTER(STRSTARTS(STR(?k), "https://www.openstreetmap.org/wiki/Key:")) }`),
  query(`SELECT DISTINCT ?s (geof:centroid(?w) AS ?c) WHERE { ${WHICH} ?s geo:hasGeometry/geo:asWKT ?w }`),
  // Country boundaries in OpenStreetMap include the territorial waters.
  query(`SELECT DISTINCT ?s ?iso WHERE { ?c osmkey:ISO3166-1 ?iso . ?c osmkey:boundary "administrative" .
    ?c geo:hasGeometry/geo:asWKT ?cg . { ${WHICH} } ?s geo:hasGeometry/geo:asWKT ?sg . FILTER(geof:sfContains(?cg, ?sg)) }`),
]);

const objects = new Map();
const at = (id) => objects.get(id) ?? objects.set(id, { tags: {}, countries: [] }).get(id);
for (const [s, k, v] of tagRows) at(s).tags[k.split('Key:')[1].replace(/>$/, '')] = literal(v);
for (const [s, c] of geoRows) {
  const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(c);
  if (m) Object.assign(at(s), { lng: Number(m[1]), lat: Number(m[2]) });
}
for (const [s, iso] of countryRows) at(s).countries.push(literal(iso));

const sites = cleanSites([...objects.values()]);
if (sites.length < 5000) throw new Error(`Only ${sites.length} sites: the source looks incomplete, file not written.`);
const file = {
  source: '© OpenStreetMap contributors, ODbL 1.0',
  date: new Date().toISOString().slice(0, 10),
  fields: ['name', 'lat', 'lng', 'diveSite', 'country', 'maxDepthM', 'types'],
  sites,
};
writeFileSync(new URL('../public/catalog/divesites.json', import.meta.url), JSON.stringify(file).replaceAll('],[', '],\n['));
console.log(`${sites.length} entries, ${sites.filter((s) => s[3]).length} of them marked as dive sites`);
