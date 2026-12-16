// @vitest-environment jsdom
import i18next from 'i18next';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Layer, LayerType } from 'src/features/layer/models/layer.model';
import { makeId } from 'src/models/id.model';
import { makeTranslationKey } from 'src/models/translation-key.model';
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
            hidden_properties: 'Hidden properties ({{count}})',
          },
        },
      },
    },
  });
});

afterEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
});

const makeInfo = (
  attributes: LayerInfo['attributes'],
  hiddenAttributes?: LayerInfo['hiddenAttributes'],
): LayerInfo => ({
  layerId: makeId('boreholes_deepwells_path'),
  title: 'layers:layers.boreholes_deepwells_path',
  attributes,
  hiddenAttributes,
  select: vi.fn(),
  deselect: vi.fn(),
  destroy: vi.fn(),
  zoomToObject: vi.fn(),
});

const mount = async (info: LayerInfo) => {
  const layer = {
    id: info.layerId,
    type: LayerType.Tiles3d,
    customProperties: {},
    orderOfProperties: [],
  } as unknown as Layer;
  const layer$ = new BehaviorSubject(layer);
  const item = new LayerInfoItem();
  item.layerService = {
    layer$: () => layer$,
  } as unknown as LayerService;
  item.info = info;
  item.featureAttributes = info.attributes;
  item.hiddenAttributes = info.hiddenAttributes;
  document.body.append(item);
  await item.updateComplete;
  return { item, root: item.shadowRoot! };
};

describe('LayerInfoItem hidden properties dropdown', () => {
  it('hides the dropdown by default even when hidden attributes exist and formats numbers with grouping except for id/version-like keys', async () => {
    const { root } = await mount(
      makeInfo(
        [
          { key: 'Name', value: 'Well 1' },
          { key: 'layers:properties.top_omm.id', value: 82667 },
          { key: 'ID', value: 12345 },
          { key: 'layers:properties.version', value: 2026 },
          { key: 'expressId', value: 98765 },
          { key: 'layers:properties.depth', value: 2500 },
        ],
        [{ key: 'expressId', value: 42 }],
      ),
    );

    expect(root.querySelector('.hidden-attributes')).toBeNull();
    expect(root.querySelector('.hidden-attributes-toggle')).toBeNull();
    const values = [...root.querySelectorAll('.attribute-values > li')].map(
      (el) => el.textContent?.trim(),
    );
    expect(values).toEqual([
      'Well 1',
      '82667',
      '12345',
      '2026',
      '98765',
      new Intl.NumberFormat('de-CH').format(2500),
    ]);
  });

  it('does not show the dropdown with ?debugLayerAttributes when there are no hidden attributes', async () => {
    window.history.replaceState(null, '', '/?debugLayerAttributes');
    const { root } = await mount(
      makeInfo([{ key: 'Name', value: 'Well 1' }], []),
    );

    expect(root.querySelector('.hidden-attributes')).toBeNull();
    expect(root.querySelector('.hidden-attributes-toggle')).toBeNull();
  });

  it('shows a collapsed dropdown with ?debugLayerAttributes when hidden attributes exist and expands on click', async () => {
    window.history.replaceState(null, '', '/?debugLayerAttributes');
    const { item, root } = await mount(
      makeInfo(
        [{ key: 'Name', value: 'Well 1' }],
        [
          { key: 'expressId', value: 42 },
          { key: 'globalId', value: 'abc-123' },
        ],
      ),
    );

    const toggle = root.querySelector<HTMLButtonElement>(
      '.hidden-attributes-toggle',
    )!;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent?.trim()).toContain('Hidden properties (2)');
    expect(root.querySelector('.hidden-attributes .attributes')).toBeNull();

    toggle.click();
    await item.updateComplete;

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const hiddenTable = root.querySelector('.hidden-attributes .attributes')!;
    expect(hiddenTable).not.toBeNull();
    expect(hiddenTable.textContent).toContain('expressId');
    expect(hiddenTable.textContent).toContain('42');
    expect(hiddenTable.textContent).toContain('globalId');
    expect(hiddenTable.textContent).toContain('abc-123');

    // Switching to another picked object collapses the dropdown again.
    const nextInfo = makeInfo(
      [{ key: 'Name', value: 'Well 2' }],
      [{ key: 'extra', value: 'other' }],
    );
    item.info = nextInfo;
    item.featureAttributes = nextInfo.attributes;
    item.hiddenAttributes = nextInfo.hiddenAttributes;
    await item.updateComplete;

    const nextToggle = root.querySelector<HTMLButtonElement>(
      '.hidden-attributes-toggle',
    )!;
    expect(nextToggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('.hidden-attributes .attributes')).toBeNull();
  });
});

describe('LayerInfoItem raw attribute keys', () => {
  const translatedAttributes: LayerInfo['attributes'] = [
    {
      key: makeTranslationKey(
        'layers:properties.top_omm.horizon_modelled',
        'layers:properties.Tiles3d.horizon_modelled',
        'layers:properties.horizon_modelled',
      ),
      value: 'Top OMM',
    },
    { key: 'Name', value: 'Well 1' },
  ];

  beforeAll(() => {
    i18next.addResource(
      'en',
      'layers',
      'properties.horizon_modelled',
      'Horizon',
    );
  });

  const rawKeys = (root: ShadowRoot) =>
    [...root.querySelectorAll('.attribute-names .raw-key')].map((el) =>
      el.textContent?.trim(),
    );

  it('does not show raw keys by default', async () => {
    const { root } = await mount(makeInfo(translatedAttributes));

    expect(rawKeys(root)).toEqual([]);
    expect(root.querySelector('.attribute-names')?.textContent).toContain(
      'Horizon',
    );
  });

  it('shows the raw key below translated labels with ?debugLayerAttributes', async () => {
    window.history.replaceState(null, '', '/?debugLayerAttributes');
    const { root } = await mount(makeInfo(translatedAttributes));

    // `Name` has no translation, so its label already is the raw key.
    expect(rawKeys(root)).toEqual(['horizon_modelled']);
  });
});
