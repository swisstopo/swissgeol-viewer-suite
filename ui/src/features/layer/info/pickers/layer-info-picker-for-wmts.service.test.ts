// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { LayerType } from 'src/features/layer/models/layer.model';
import { WmtsLayerSource } from 'src/features/layer/models/layer-wmts.model';
import { makeId } from 'src/models/id.model';
import { LayerInfoPickerForWmtsService } from './layer-info-picker-for-wmts.service';

vi.mock('src/features/layer', async () => {
  const layerModel = await import('src/features/layer/models/layer.model');
  const wmtsModel = await import('src/features/layer/models/layer-wmts.model');
  return {
    ...layerModel,
    ...wmtsModel,
    getTranslationKeyForLayerAttributeName: (_layer: unknown, name: string) =>
      name,
  };
});

describe('LayerInfoPickerForWmtsService orderOfProperties', () => {
  const createService = (orderOfProperties: string[] = []) =>
    new LayerInfoPickerForWmtsService({
      id: makeId('test_wmts'),
      type: LayerType.Wmts,
      source: WmtsLayerSource.WMS,
      service: null,
      serviceUrl: null,
      orderOfProperties,
    });

  it('filters and orders GetFeatureInfo properties and tracks hidden attributes', () => {
    const service = createService(['unit', 'age']);
    const result = service.mapFeaturePropertiesToAttributes({
      id: 1,
      age: 'Jurassic',
      unit: 'Malm',
      extra: 'hidden',
    });

    expect(result.attributes).toEqual([
      { key: 'unit', value: 'Malm' },
      { key: 'age', value: 'Jurassic' },
    ]);
    expect(result.hiddenAttributes).toEqual([
      { key: 'id', value: 1 },
      { key: 'extra', value: 'hidden' },
    ]);
  });

  it('returns all GetFeatureInfo properties in original order when orderOfProperties is empty', () => {
    const service = createService([]);
    const result = service.mapFeaturePropertiesToAttributes({
      b: 'two',
      a: 'one',
    });

    expect(result.attributes).toEqual([
      { key: 'b', value: 'two' },
      { key: 'a', value: 'one' },
    ]);
    expect(result.hiddenAttributes).toEqual([]);
  });

  it('filters and orders htmlPopup attributes and tracks hidden attributes', () => {
    const html = `
      <div class="htmlpopup-content">
        <table>
          <tr><td>Alpha</td><td>1</td></tr>
          <tr><td>Beta</td><td>2</td></tr>
          <tr><td>Gamma</td><td>3</td></tr>
        </table>
      </div>
    `;
    const service = createService(['Gamma', 'Alpha']);
    const result = service.extractPopupAttributes(html);

    expect(result.attributes).toEqual([
      { key: 'Gamma', value: '3' },
      { key: 'Alpha', value: '1' },
    ]);
    expect(result.hiddenAttributes).toEqual([{ key: 'Beta', value: '2' }]);
  });
});
