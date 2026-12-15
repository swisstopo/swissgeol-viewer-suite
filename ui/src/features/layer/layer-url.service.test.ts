// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import {
  BACKGROUND_LAYER,
  BackgroundLayer,
  DEFAULT_BACKGROUND_OPACITY,
  DEFAULT_BACKGROUND_VARIANT,
  TRANSPARENT_BACKGROUND,
} from 'src/features/layer/models/layer-background.model';
import { makeId } from 'src/models/id.model';
import type { LayerService } from './layer.service';

const layerServiceInject = vi.fn();
const ionServiceInject = vi.fn();

vi.mock('src/features/layer/layer.service', () => ({
  LayerService: {
    inject: () => layerServiceInject(),
  },
}));

vi.mock('src/services/ion.service', () => ({
  IonService: {
    inject: () => ionServiceInject(),
  },
}));

vi.mock('src/context', () => ({
  clientConfigContext: Symbol('clientConfigContext'),
}));

vi.mock('src/services/base.service', () => ({
  BaseService: class BaseService {
    static get() {
      return { ionDefaultAccessToken: '' };
    }
  },
}));

import {
  LayerUrlService,
  parseBackgroundOpacity,
  writeBackgroundParamsToUrl,
} from './layer-url.service';

describe('background default opacity & URL handling', () => {
  it('defaults BACKGROUND_LAYER opacity to 50%', () => {
    expect(DEFAULT_BACKGROUND_OPACITY).toBe(0.5);
    expect(BACKGROUND_LAYER.opacity).toBe(0.5);
  });

  describe('parseBackgroundOpacity', () => {
    it('returns default 0.5 when URL parameter is absent or empty', () => {
      expect(parseBackgroundOpacity(null)).toBe(0.5);
      expect(parseBackgroundOpacity('')).toBe(0.5);
      expect(parseBackgroundOpacity('   ')).toBe(0.5);
    });

    it('gives precedence to explicit URL map_transparency values including 0', () => {
      expect(parseBackgroundOpacity('0')).toBe(1);
      expect(parseBackgroundOpacity('0.00')).toBe(1);
      expect(parseBackgroundOpacity('0.25')).toBe(0.75);
      expect(parseBackgroundOpacity('0.5')).toBe(0.5);
      expect(parseBackgroundOpacity('1')).toBe(0);
    });

    it('falls back to default for invalid values and clamps out-of-range values', () => {
      expect(parseBackgroundOpacity('not-a-number')).toBe(0.5);
      expect(parseBackgroundOpacity('-0.2')).toBe(1);
      expect(parseBackgroundOpacity('1.5')).toBe(0);
    });
  });

  describe('writeBackgroundParamsToUrl', () => {
    it('omits map_transparency when opacity equals the 50% default', () => {
      const url = new URL('https://viewer.swissgeol.ch/?map_transparency=0.20');
      writeBackgroundParamsToUrl(
        {
          map: DEFAULT_BACKGROUND_VARIANT.id,
          opacity: 0.5,
        },
        url,
      );
      expect(url.searchParams.has('map_transparency')).toBe(false);
      expect(url.searchParams.has('map')).toBe(false);
    });

    it('persists map_transparency=0.00 when opacity is set to 100%', () => {
      const url = new URL('https://viewer.swissgeol.ch/');
      writeBackgroundParamsToUrl(
        {
          map: DEFAULT_BACKGROUND_VARIANT.id,
          opacity: 1,
        },
        url,
      );
      expect(url.searchParams.get('map_transparency')).toBe('0.00');
    });

    it('persists non-default map and opacity values as map_transparency', () => {
      const url = new URL('https://viewer.swissgeol.ch/');
      writeBackgroundParamsToUrl(
        {
          map: makeId('ch.swisstopo.swissimage'),
          opacity: 0.75,
        },
        url,
      );
      expect(url.searchParams.get('map')).toBe('ch.swisstopo.swissimage');
      expect(url.searchParams.get('map_transparency')).toBe('0.25');
    });
  });

  describe('LayerUrlService initial background sync', () => {
    let background$: BehaviorSubject<BackgroundLayer>;
    let updateSpy: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      background$ = new BehaviorSubject<BackgroundLayer>({
        ...BACKGROUND_LAYER,
        isVisible: true,
      });
      updateSpy = vi.fn();

      layerServiceInject.mockResolvedValue({
        ready: Promise.resolve(),
        activeLayerIds$: new BehaviorSubject([]),
        layer$: () => background$.asObservable(),
        update: updateSpy,
      } as unknown as LayerService);

      ionServiceInject.mockResolvedValue({
        accessToken: null,
      });
    });

    const initWithSearch = async (search: string) => {
      window.history.replaceState(null, '', `/${search}`);
      new LayerUrlService();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    };

    it('loads default basemap at 50% when no URL transparency is set', async () => {
      await initWithSearch('');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: DEFAULT_BACKGROUND_VARIANT.id,
        opacity: 0.5,
        isVisible: true,
      });
    });

    it('loads any basemap variant at 50% when no URL transparency is set', async () => {
      await initWithSearch('?map=ch.swisstopo.swissimage');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: 'ch.swisstopo.swissimage',
        opacity: 0.5,
        isVisible: true,
      });
    });

    it('loads lakes_rivers_map at 50% when no URL transparency is set', async () => {
      await initWithSearch('?map=lakes_rivers_map');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: 'lakes_rivers_map',
        opacity: 0.5,
        isVisible: true,
      });
    });

    it('loads transparent basemap at 50% when no URL transparency is set', async () => {
      await initWithSearch(`?map=${TRANSPARENT_BACKGROUND.id}`);
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: TRANSPARENT_BACKGROUND.id,
        opacity: 0.5,
        isVisible: true,
      });
    });

    it('respects URL map_transparency=0 (100% opacity) over default', async () => {
      await initWithSearch('?map=ch.swisstopo.swissimage&map_transparency=0');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: 'ch.swisstopo.swissimage',
        opacity: 1,
        isVisible: true,
      });
    });

    it('respects custom URL map_transparency over default', async () => {
      await initWithSearch('?map_transparency=0.2');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: DEFAULT_BACKGROUND_VARIANT.id,
        opacity: 0.8,
        isVisible: true,
      });
    });

    it('respects URL map_transparency=1 by setting opacity 0 and hidden', async () => {
      await initWithSearch('?map_transparency=1');
      expect(updateSpy).toHaveBeenCalledWith(BACKGROUND_LAYER.id, {
        activeVariantId: DEFAULT_BACKGROUND_VARIANT.id,
        opacity: 0,
        isVisible: false,
      });
    });
  });
});
