import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';

/**
 * The label in the app's language only, instead of "Ägypten / مصر". Where OpenStreetMap has no
 * name in that language: the Latin spelling, and only without one the local name.
 */
export const labelIn = (lang: 'de' | 'en'): ExpressionSpecification => [
  'coalesce',
  ['get', `name:${lang}`],
  ['get', `name_${lang}`],
  ['get', 'name:latin'],
  ['get', 'name'],
];

/** The map style with every place, water and street label in the given language. */
export function localizeStyle(style: StyleSpecification, lang: 'de' | 'en'): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) =>
      layer.type === 'symbol' && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')
        ? { ...layer, layout: { ...layer.layout, 'text-field': labelIn(lang) } }
        : layer,
    ),
  };
}
