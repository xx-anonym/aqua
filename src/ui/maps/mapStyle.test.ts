import type { StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import liberty from './liberty.json';
import { labelIn, localizeStyle } from './mapStyle';

const textFields = (s: StyleSpecification) =>
  s.layers.flatMap((l) => (l.type === 'symbol' && l.layout?.['text-field'] ? [[l.id, l.layout['text-field']] as const] : []));

describe('map style', () => {
  const de = localizeStyle(liberty as unknown as StyleSpecification, 'de');

  it('labels every country, city and sea in the app language only', () => {
    const fields = new Map(textFields(de));
    for (const id of ['label_country_1', 'label_country_2', 'label_country_3', 'label_state', 'label_city', 'label_city_capital', 'label_town', 'water_name_point_label'])
      expect(fields.get(id), id).toEqual(labelIn('de'));
    expect(JSON.stringify([...fields.values()])).not.toContain('nonlatin');
  });

  it('leaves road numbers alone', () => {
    expect(new Map(textFields(de)).get('highway-shield-non-us')).toEqual(['to-string', ['get', 'ref']]);
  });
});
