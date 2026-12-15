// @vitest-environment jsdom
import i18next from 'i18next';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  BACKGROUND_LAYER,
  BackgroundLayer,
  TRANSPARENT_BACKGROUND,
} from 'src/features/layer/models/layer-background.model';
import { makeId } from 'src/models/id.model';
import type { LayerService } from 'src/features/layer/layer.service';

vi.mock('src/features/core', async () => ({
  CoreElement: (await import('src/features/core/core-element.element'))
    .CoreElement,
  CoreWindow: { open: vi.fn() },
  dropdown: () => '',
  tooltip: () => '',
}));

vi.mock('src/features/core/core-tooltip.element', () => ({
  CoreTooltip: class CoreTooltip {},
}));

vi.mock('src/features/layer/layer.service', async () => {
  const { createContext } = await import('@lit/context');
  const context = createContext('catalog-display-list-item-test');
  return {
    LayerService: {
      context: () => context,
      inject: () =>
        Promise.resolve({
          layerDeactivated$: new Subject(),
        }),
    },
  };
});

vi.mock('src/features/layer', async () => {
  const layerModel = await import('src/features/layer/models/layer.model');
  const bgModel =
    await import('src/features/layer/models/layer-background.model');
  return {
    ...layerModel,
    ...bgModel,
    Tiles3dLayerController: class Tiles3dLayerController {},
  };
});

import { CatalogDisplayListItem } from './catalog-display-list-item.element';

beforeAll(async () => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        catalog: {
          display: {
            background: 'Background',
            opacity: 'Opacity',
          },
        },
        layers: {
          backgrounds: {
            'ch.swisstopo.pixelkarte-grau': 'Grey Map',
            'ch.swisstopo.swissimage': 'Aerial Imagery',
            lakes_rivers_map: 'Lakes & Rivers',
            transparent: 'Transparent',
          },
        },
      },
    },
  });
});

afterEach(() => document.body.replaceChildren());

const createBackgroundItem = async (initial: Partial<BackgroundLayer> = {}) => {
  const background$ = new BehaviorSubject<BackgroundLayer>({
    ...BACKGROUND_LAYER,
    isVisible: true,
    ...initial,
  });

  const item = new CatalogDisplayListItem();
  item.layerId = BACKGROUND_LAYER.id;
  item.layerService = {
    layer$: () => background$.asObservable(),
    controller: () => null,
    update: vi.fn(),
  } as unknown as LayerService;

  document.body.append(item);
  await item.updateComplete;
  return { item, background$ };
};

describe('CatalogDisplayListItem background opacity badge', () => {
  it('shows the 50% opacity badge for default grey basemap', async () => {
    const { item } = await createBackgroundItem();
    const badge = item.shadowRoot!.querySelector('[data-cy="opacity"]');
    expect(badge).not.toBeNull();
    expect(badge!.textContent?.trim()).toBe('50%');
  });

  it('shows the opacity badge for satellite and lakes_rivers_map basemaps', async () => {
    const { item, background$ } = await createBackgroundItem({
      activeVariantId: makeId('ch.swisstopo.swissimage'),
    });
    expect(
      item.shadowRoot!.querySelector('[data-cy="opacity"]'),
    ).not.toBeNull();

    background$.next({
      ...background$.value,
      activeVariantId: makeId('lakes_rivers_map'),
    });
    await item.updateComplete;
    expect(
      item.shadowRoot!.querySelector('[data-cy="opacity"]'),
    ).not.toBeNull();
  });

  it('hides the opacity badge and tooltip when the Transparent basemap is selected', async () => {
    const { item } = await createBackgroundItem({
      activeVariantId: TRANSPARENT_BACKGROUND.id,
    });
    expect(item.shadowRoot!.querySelector('[data-cy="opacity"]')).toBeNull();
    expect(item.shadowRoot!.querySelector('.opacity-tip')).toBeNull();
  });

  it('closes an open opacity slider when switching to Transparent and restores badge when switching back', async () => {
    const { item, background$ } = await createBackgroundItem();
    const badge = item.shadowRoot!.querySelector(
      '[data-cy="opacity"]',
    ) as HTMLElement;
    badge.click();
    await item.updateComplete;
    expect(item.shadowRoot!.querySelector('.opacity')).not.toBeNull();

    background$.next({
      ...background$.value,
      activeVariantId: TRANSPARENT_BACKGROUND.id,
    });
    await item.updateComplete;
    expect(item.shadowRoot!.querySelector('[data-cy="opacity"]')).toBeNull();
    expect(item.shadowRoot!.querySelector('.opacity')).toBeNull();
    expect(item.classList.contains('has-active-opacity')).toBe(false);

    background$.next({
      ...background$.value,
      activeVariantId: makeId('ch.swisstopo.pixelkarte-grau'),
    });
    await item.updateComplete;
    expect(
      item.shadowRoot!.querySelector('[data-cy="opacity"]'),
    ).not.toBeNull();
  });
});
