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

  const popupHtml = `
    <div class="htmlpopup-content">
      <table>
        <tr><td>Alpha</td><td>1</td></tr>
        <tr><td>Beta</td><td>2</td></tr>
      </table>
    </div>
  `;

  it('returns all htmlPopup rows unfiltered', () => {
    const result = createService(['Beta']).extractPopupAttributes(popupHtml);

    expect(result.attributes).toEqual([
      { key: 'Alpha', value: '1' },
      { key: 'Beta', value: '2' },
    ]);
    expect(result.hiddenAttributes).toEqual([]);
  });

  it('uses the htmlPopup for identify results when orderOfProperties is empty', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(popupHtml));

    const result = await createService([]).fetchIdentifyAttributes(
      { layerBodId: 'test_wmts', featureId: 1, properties: { alpha: 1 } },
      'de',
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/htmlPopup');
    expect(result.attributes).toEqual([
      { key: 'Alpha', value: '1' },
      { key: 'Beta', value: '2' },
    ]);
    fetchMock.mockRestore();
  });

  it('uses identify properties filtered by orderOfProperties without fetching the htmlPopup', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const result = await createService([
      'genese',
      'rhob_m',
    ]).fetchIdentifyAttributes(
      {
        layerBodId: 'test_wmts',
        featureId: 1,
        properties: {
          rhob_m: 2578,
          genese_de: 'Sedimentgesteine',
          genese_fr: 'Roches sédimentaires',
          name_it: 'only-one-language',
          bgdi_tooltip_color: '#fff',
          label: 'Mergel',
        },
      },
      'fr',
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.attributes).toEqual([
      { key: 'genese', value: 'Roches sédimentaires' },
      { key: 'rhob_m', value: 2578 },
    ]);
    expect(result.hiddenAttributes).toEqual([
      { key: 'name_it', value: 'only-one-language' },
      { key: 'label', value: 'Mergel' },
    ]);
    fetchMock.mockRestore();
  });

  it('falls back to German for language fields missing the current language', async () => {
    const result = await createService(['genese']).fetchIdentifyAttributes(
      {
        layerBodId: 'test_wmts',
        featureId: 1,
        properties: { genese_de: 'Sediment', genese_fr: 'Sédiment' },
      },
      'en',
    );

    expect(result.attributes).toEqual([{ key: 'genese', value: 'Sediment' }]);
  });
});
