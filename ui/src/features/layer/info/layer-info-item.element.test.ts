// @vitest-environment jsdom
import i18next from 'i18next';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Layer, LayerType } from 'src/features/layer/models/layer.model';
import { makeId } from 'src/models/id.model';
import { LayerInfo } from './layer-info.model';
import { LayerInfoItem } from './layer-info-item.element';
import type { LayerService } from '../layer.service';

vi.mock('src/features/core', async () => ({
  CoreElement: (await import('src/features/core/core-element.element'))
    .CoreElement,
}));

vi.mock('src/features/layer', async () => {
  const { createContext } = await import('@lit/context');
  const layerModel = await import('src/features/layer/models/layer.model');
  const context = createContext('layer-info-item-test');
  return {
    ...layerModel,
    LayerService: { context: () => context },
  };
});

beforeAll(async () => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        layers: {
          info_window: {
            zoom_to_object: 'Zoom to object',
          },
        },
      },
    },
  });
});

afterEach(() => document.body.replaceChildren());

describe('LayerInfoItem number formatting', () => {
  it('keeps number grouping except for id, year, version, and code keys', async () => {
    const info: LayerInfo = {
      layerId: makeId('top_omm'),
      title: 'layers:layers.top_omm',
      attributes: [
        { key: 'Name', value: 'Top OMM' },
        { key: 'layers:properties.top_omm.id', value: 82667 },
        { key: 'ID', value: 12345 },
        { key: 'layers:properties.version', value: 2026 },
        { key: 'expressId', value: 98765 },
        { key: 'layers:properties.depth', value: 2500 },
      ],
      select: vi.fn(),
      deselect: vi.fn(),
      destroy: vi.fn(),
      zoomToObject: vi.fn(),
    };
    const layer = {
      id: info.layerId,
      type: LayerType.Tiles3d,
      customProperties: {},
    } as unknown as Layer;
    const item = new LayerInfoItem();
    item.layerService = {
      layer$: () => new BehaviorSubject(layer),
    } as unknown as LayerService;
    item.info = info;
    item.featureAttributes = info.attributes;
    document.body.append(item);
    await item.updateComplete;

    const values = [
      ...item.shadowRoot!.querySelectorAll('.attribute-values > li'),
    ].map((el) => el.textContent?.trim());
    expect(values).toEqual([
      'Top OMM',
      '82667',
      '12345',
      '2026',
      '98765',
      new Intl.NumberFormat('de-CH').format(2500),
    ]);
  });
});
