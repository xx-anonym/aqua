import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain script without type declarations
import { cleanSites, depth, siteName } from '../../scripts/dive-sites-clean.mjs';
import { areaSearchable, countryName, distanceKm, sitesInArea, sitesNear, tidySiteName, type DirectoryRow } from './diveSiteDirectory';

const list: DirectoryRow[] = [
  ['Careless Reef', 27.348, 33.837, 1, 'EG', 60, ['Reef']],
  ['El Mina', 27.2252, 33.8472, 1, 'EG', null, ['Wreck']],
  ['Some Reef', 27.26, 33.84, 0, 'EG', null, ['Reef']],
  ['Rainbow Reef', -16.8, 179.95, 1, 'FJ', null, []],
];
const shipped = (JSON.parse(readFileSync('public/catalog/divesites.json', 'utf8')) as { sites: DirectoryRow[] }).sites;

describe('dive site search', () => {
  it('finds sites around a point, nearest first', () => {
    const { sites, total } = sitesNear(list, 27.25, 33.84, 30);
    expect(sites.map((s) => s.name)).toEqual(['Some Reef', 'El Mina', 'Careless Reef']);
    expect(total).toBe(3);
    expect(sites[2]).toMatchObject({ country: 'EG', maxDepthM: 60, diveSite: true, types: ['Reef'] });
    expect(sites[2].distanceKm).toBeCloseTo(10.9, 0);
    expect(sitesNear(list, 27.25, 33.84, 5).sites).toHaveLength(2);
    expect(distanceKm(0, 0, 0, 1)).toBeCloseTo(111.2, 0);
  });

  it('finds sites in a map area, marked dive sites first', () => {
    const { sites } = sitesInArea(list, { north: 27.5, south: 27, east: 34, west: 33.6 });
    expect(sites.map((s) => s.name)).toEqual(['El Mina', 'Careless Reef', 'Some Reef']);
    expect(sitesInArea(list, { north: 10, south: 9, east: 34, west: 33 })).toEqual({ sites: [], total: 0 });
  });

  it('searches across the date line, also when the map was panned past it', () => {
    expect(sitesInArea(list, { north: -16, south: -18, east: 181, west: 179 }).sites).toHaveLength(1);
    expect(sitesInArea(list, { north: -16, south: -18, east: -179, west: -181 }).sites).toHaveLength(1);
  });

  it('shows at most 100 sites and says how many there are', () => {
    const many = Array.from({ length: 150 }, (_, i): DirectoryRow => [`S${i}`, 10 + i / 1000, 10, 1, null, null, []]);
    const r = sitesNear(many, 10, 10, 30);
    expect(r.sites).toHaveLength(100);
    expect(r.total).toBe(150);
  });

  it('accepts map areas up to the size limit', () => {
    expect(areaSearchable({ north: 27.6, south: 26.9, east: 34.2, west: 33.6 })).toBe(true);
    expect(areaSearchable({ north: 40, south: 20, east: 40, west: 30 })).toBe(false);
  });

  it('tidies all-caps names and names countries in the UI language', () => {
    expect(tidySiteName('ANCIENT SITE CIOVO NORTH')).toBe('Ancient Site Ciovo North');
    expect(tidySiteName('El Mina wreck')).toBe('El Mina wreck');
    expect(countryName('EG', 'de')).toBe('Ägypten');
    expect(countryName(null, 'de')).toBe('');
  });
});

describe('dive site list', () => {
  const object = (tags: Record<string, string>, lat = 27, lng = 34, countries = ['EG']) => ({ tags, lat, lng, countries });

  it('keeps dive sites, reefs and wrecks, but no shops, pools or meaningless names', () => {
    const rows = cleanSites([
      object({ name: 'Blue Hole', sport: 'scuba_diving', 'scuba_diving:divespot': 'yes', 'scuba_diving:maxdepth': '30 m' }),
      object({ name: 'Blue Hole', natural: 'reef' }, 27.001),
      object({ name: 'Red Sea Diving Center', sport: 'scuba_diving' }, 28),
      object({ name: 'Aqua', sport: 'scuba_diving', shop: 'scuba_diving' }, 28),
      object({ name: 'Hallenbad', sport: 'scuba_diving', leisure: 'swimming_pool' }, 28),
      object({ name: 'Dive Site', sport: 'scuba_diving' }, 28),
      object({ name: 'خليج القرش', sport: 'scuba_diving' }, 28),
      object({ name: 'Thistlegorm', historic: 'wreck' }, 29),
    ]);
    expect(rows).toEqual([
      ['Blue Hole', 27, 34, 1, 'EG', 30, []],
      ['Thistlegorm', 29, 34, 0, 'EG', null, ['Wreck']],
    ]);
  });

  it('reads names and depths', () => {
    expect(siteName({ name: 'خليج القرش', 'name:en': 'Shark Bay' })).toBe('Shark Bay');
    expect(siteName({ name: 'Bari Reef (dive site)' })).toBe('Bari Reef');
    expect([depth('30'), depth('18-30 m'), depth('12,5'), depth('100 ft'), depth('tief'), depth(undefined)]).toEqual([30, 30, 13, null, null, null]);
  });

  it('ships a complete, valid file', () => {
    expect(shipped.length).toBeGreaterThan(8000);
    for (const [name, lat, lng, spot, country, max, types] of shipped) {
      expect(name && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (spot === 0 || spot === 1) && Array.isArray(types)).toBe(true);
      expect(country === null || /^[A-Z]{2}$/.test(country)).toBe(true);
      expect(max === null || max > 0).toBe(true);
    }
    const marsaAlam = sitesInArea(shipped, { north: 26.9, south: 24.2, east: 37.3, west: 33.9 }).sites.map((s) => s.name);
    expect(marsaAlam).toContain('Elphinstone Reef');
  });
});
