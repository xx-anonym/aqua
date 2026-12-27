import 'maplibre-gl/dist/maplibre-gl.css';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import type { StyleSpecification } from 'maplibre-gl';
import { useEffect } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import { useLang } from '../../catalog/useCatalog';
// The "Liberty" style of OpenFreeMap without points of interest, one-way arrows and 3D buildings.
import liberty from './liberty.json';
import { localizeStyle } from './mapStyle';

const ATTRIBUTION =
  '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

let webgl: boolean | null = null;
function hasWebGL(): boolean {
  if (webgl == null) {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      webgl = gl != null;
      gl?.getExtension('WEBGL_lose_context')?.loseContext(); // browsers allow only a few at a time
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

function VectorMap() {
  const map = useMap();
  const lang = useLang();
  useEffect(() => {
    const layer = maplibreGL({
      style: localizeStyle(liberty as unknown as StyleSpecification, lang),
      attributionControl: { customAttribution: ATTRIBUTION },
    });
    map.attributionControl?.setPrefix(false); // room for the map's own credits on one line
    layer.addTo(map);
    return () => void layer.remove();
  }, [map, lang]);
  return null;
}

/**
 * The map under pins and regions. Drawn on the device from OpenStreetMap data (OpenFreeMap), so the
 * labels follow the app's language; the ready-made images of openstreetmap.org always show the
 * local names and are only used where the browser has no WebGL.
 */
export function BaseMap() {
  if (hasWebGL()) return <VectorMap />;
  return (
    <TileLayer
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    />
  );
}
