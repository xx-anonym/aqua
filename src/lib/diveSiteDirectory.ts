/**
 * Dive sites, reefs and wrecks from OpenStreetMap, searched on the device. The list is part of the
 * app (public/catalog/divesites.json, built by scripts/dive-sites.mjs) and precached by the service
 * worker, so the search works offline too.
 */
export interface DirectorySite {
  id: number;
  name: string;
  lat: number;
  lng: number;
  /** Marked as a dive site; otherwise a named reef or wreck, which may or may not be dived. */
  diveSite: boolean;
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  maxDepthM: number | null;
  types: string[];
  distanceKm: number;
}

/** One line of divesites.json: name, lat, lng, dive site (1/0), country, depth, types. */
export type DirectoryRow = [string, number, number, 0 | 1, string | null, number | null, string[]];

export class DirectoryError extends Error {
  constructor(readonly code: 'offline' | 'failed' | 'too_large') {
    super(code);
  }
}

/** PADI's own dive site map, opened in the browser to look a site up. */
export const PADI_SITES_URL = 'https://www.padi.com/dive-sites/all/';

export const DIRECTORY_RADIUS_KM = 30;
/** Largest map area that can be searched, in degrees per side (roughly 450 km). */
export const DIRECTORY_MAX_SPAN_DEG = 4;
const MAX_SITES = 100;

export interface MapArea {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface DirectoryResult {
  sites: DirectorySite[];
  /** All matches; more than `sites.length` means only part is shown. */
  total: number;
}

let rows: Promise<DirectoryRow[]> | null = null;

function loadRows(): Promise<DirectoryRow[]> {
  rows ??= fetch('/catalog/divesites.json')
    .then(async (res) => {
      if (!res.ok) throw new DirectoryError('failed');
      return ((await res.json()) as { sites: DirectoryRow[] }).sites;
    })
    .catch(() => {
      rows = null; // the next search tries again
      throw new DirectoryError(navigator.onLine ? 'failed' : 'offline');
    });
  return rows;
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const toSite = (row: DirectoryRow, id: number, lat: number, lng: number): DirectorySite => ({
  id,
  name: row[0],
  lat: row[1],
  lng: row[2],
  diveSite: row[3] === 1,
  country: row[4],
  maxDepthM: row[5],
  types: row[6],
  distanceKm: distanceKm(lat, lng, row[1], row[2]),
});

/** Sites within `km` of a point, nearest first. */
export function sitesNear(list: DirectoryRow[], lat: number, lng: number, km: number): DirectoryResult {
  const sites = list
    .map((r, i) => (Math.abs(r[1] - lat) * 111 > km + 1 ? null : toSite(r, i, lat, lng)))
    .filter((s): s is DirectorySite => s != null && s.distanceKm <= km)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  return { sites: sites.slice(0, MAX_SITES), total: sites.length };
}

/** Sites inside a map area: marked dive sites first, then reefs and wrecks, from the centre outwards. */
export function sitesInArea(list: DirectoryRow[], a: MapArea): DirectoryResult {
  const lat = (a.north + a.south) / 2;
  const mid = (a.east + a.west) / 2;
  const half = (a.east - a.west) / 2;
  // The map can be panned past the date line: compare the shorter way round.
  const offset = (lng: number) => Math.abs(((((lng - mid) % 360) + 540) % 360) - 180);
  const sites = list
    .map((r, i) => (r[1] <= a.north && r[1] >= a.south && offset(r[2]) <= half ? toSite(r, i, lat, mid) : null))
    .filter((s): s is DirectorySite => s != null)
    .sort((x, y) => Number(y.diveSite) - Number(x.diveSite) || x.distanceKm - y.distanceKm);
  return { sites: sites.slice(0, MAX_SITES), total: sites.length };
}

/** Sites around a point (the pin or the current position). */
export async function nearbyDiveSites(lat: number, lng: number, km = DIRECTORY_RADIUS_KM): Promise<DirectoryResult> {
  return sitesNear(await loadRows(), lat, lng, km);
}

/** Whether a map area is small enough to be searched. */
export const areaSearchable = (a: MapArea) =>
  a.north - a.south <= DIRECTORY_MAX_SPAN_DEG && a.east - a.west <= DIRECTORY_MAX_SPAN_DEG;

/** Sites inside the visible map area. */
export async function diveSitesInArea(a: MapArea): Promise<DirectoryResult> {
  if (!areaSearchable(a)) throw new DirectoryError('too_large');
  return sitesInArea(await loadRows(), a);
}

/** "ANCIENT SITE CIOVO NORTH" → "Ancient Site Ciovo North"; mixed-case names stay as they are. */
export function tidySiteName(name: string): string {
  if (name !== name.toUpperCase() || !/[A-Z]{2}/.test(name)) return name;
  return name.toLowerCase().replace(/(^|[\s\-(/'])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Country name in the UI language, e.g. "EG" → "Ägypten". */
export function countryName(code: string | null, lang: string): string {
  if (!code) return '';
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
