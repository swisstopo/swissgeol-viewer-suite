import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  DataSourceCollection,
  Viewer,
} from 'cesium';
import type { WmtsLayerController } from 'src/features/layer/controllers/layer-wmts.controller';
import type { WmtsLayer } from 'src/features/layer/models/layer-wmts.model';
import { makeId } from 'src/models/id.model';
import { radiansToLv95 } from 'src/projection';
import type { LayerPickPosition } from './layer-info-picker';
import { LayerInfoPickerForWmts } from './layer-info-picker-for-wmts';
import type { IdentifiedGeometry } from './layer-info-picker-for-wmts.service';
import {
  distanceToWmtsGeometry,
  isDirectWmtsMatch,
} from './layer-info-wmts-geometry';

const service = vi.hoisted(() => ({
  shouldUseGeoAdminIdentify: vi.fn(),
  fetchIdentifyResults: vi.fn(),
  fetchServiceFeatureInfo: vi.fn(),
  fetchHtmlPopup: vi.fn(),
  extractPopupAttributes: vi.fn(),
  mapFeaturePropertiesToAttributes: vi.fn(),
}));

vi.mock('./layer-info-picker-for-wmts.service', () => ({
  LayerInfoPickerForWmtsService: class {
    constructor() {
      return service;
    }
  },
}));

const ring = (x: number, y: number, size: number) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];

const createPicker = (metersPerPixel = 1) => {
  const dataSources = new DataSourceCollection();
  const zoomTo = vi.fn().mockResolvedValue(true);
  const getPixelSize = vi.fn(() => metersPerPixel);
  const viewer = {
    dataSources,
    scene: {
      requestRender: vi.fn(),
      camera: { getPixelSize },
      drawingBufferWidth: 800,
      drawingBufferHeight: 600,
    },
    zoomTo,
  } as unknown as Viewer;
  const controller = {
    layer: { id: makeId<WmtsLayer>('geocover'), isVisible: true },
  } as WmtsLayerController;
  const picker = new LayerInfoPickerForWmts(controller, viewer);
  const cartographic = Cartographic.fromDegrees(7, 46);
  const [x, y] = radiansToLv95([cartographic.longitude, cartographic.latitude]);
  return {
    dataSources,
    picker,
    x,
    y,
    zoomTo,
    getPixelSize,
    pick: (undergroundTerrain?: LayerPickPosition | null) =>
      picker.pick({
        undergroundTerrain,
        distance: 8000,
        globePosition: {
          cartographic,
          cartesian: Cartesian3.fromRadians(
            cartographic.longitude,
            cartographic.latitude,
          ),
        },
        windowPosition: Cartesian2.ZERO,
      }),
  };
};

beforeEach(() => {
  vi.resetAllMocks();
  service.shouldUseGeoAdminIdentify.mockReturnValue(true);
  service.fetchHtmlPopup.mockResolvedValue('');
  service.extractPopupAttributes.mockReturnValue({
    attributes: [],
    hiddenAttributes: [],
  });
  service.mapFeaturePropertiesToAttributes.mockReturnValue({
    attributes: [],
    hiddenAttributes: [],
  });
});

describe('WMTS info features', () => {
  it('uses the underground terrain hit for the lookup and symbol scale', async () => {
    const f = createPicker();
    const cartographic = Cartographic.fromDegrees(8, 47, 1500);
    const cartesian = Cartographic.toCartesian(cartographic);
    const coordinates = radiansToLv95([
      cartographic.longitude,
      cartographic.latitude,
    ]);
    service.fetchIdentifyResults.mockResolvedValue([
      {
        featureId: 1,
        geometry: { type: 'Point', coordinates },
      },
    ]);

    const results = await f.pick({
      globePosition: { cartographic, cartesian },
      distance: 1500,
    });

    expect(service.fetchIdentifyResults).toHaveBeenCalledTimes(1);
    expect(service.fetchIdentifyResults.mock.calls[0].slice(0, 2)).toEqual([
      coordinates,
      20,
    ]);
    expect(f.getPixelSize).toHaveBeenCalledWith(
      expect.objectContaining({ center: cartesian }),
      800,
      600,
    );
    expect(results).toEqual([expect.objectContaining({ match: 'direct' })]);
  });

  it('skips both WMTS lookups when an underground click misses the terrain', async () => {
    const f = createPicker();

    expect(await f.pick(null)).toEqual([]);
    expect(service.fetchIdentifyResults).not.toHaveBeenCalled();
    expect(service.fetchServiceFeatureInfo).not.toHaveBeenCalled();
  });

  it('keeps overlapping direct features and separates nearby features regardless of API order', async () => {
    const f = createPicker();
    service.fetchIdentifyResults.mockResolvedValue([
      {
        featureId: 3,
        properties: { label: 'Niederterrasse' },
        geometry: { type: 'Polygon', coordinates: [ring(f.x + 8, f.y - 2, 4)] },
      },
      {
        featureId: 2,
        properties: { label: 'Gümmenen-Fm.' },
        geometry: { type: 'Polygon', coordinates: [ring(f.x - 3, f.y - 3, 6)] },
      },
      {
        featureId: 1,
        properties: { label: 'Niederterrasse' },
        geometry: { type: 'Polygon', coordinates: [ring(f.x - 4, f.y - 4, 8)] },
      },
      {
        featureId: 4,
        properties: { label: '-' },
        geometry: { type: 'Point', coordinates: [f.x + 6, f.y] },
      },
    ]);

    const results = await f.pick();
    expect(
      results.map(({ featureLabel, match, distance }) => [
        featureLabel,
        match,
        distance,
      ]),
    ).toEqual([
      ['Gümmenen-Fm.', 'direct', 0],
      ['Niederterrasse (#1)', 'direct', 0],
      ['#4', 'nearby', 6],
      ['Niederterrasse (#3)', 'nearby', 8],
    ]);
  });

  it.each([
    [0.5, 'nearby'],
    [2, 'direct'],
  ])(
    'uses the pixel scale for identify symbols (%s m/px)',
    async (metersPerPixel, expected) => {
      const f = createPicker(metersPerPixel);
      service.fetchIdentifyResults.mockResolvedValue([
        {
          featureId: 1,
          geometry: { type: 'Point', coordinates: [f.x + 4, f.y] },
        },
        {
          featureId: 2,
          geometry: {
            type: 'LineString',
            coordinates: [
              [f.x - 2, f.y + 5],
              [f.x + 2, f.y + 5],
            ],
          },
        },
        {
          featureId: 3,
          geometry: {
            type: 'Polygon',
            coordinates: [ring(f.x + 6, f.y - 2, 4)],
          },
        },
        {
          featureId: 4,
          geometry: { type: 'Point', coordinates: [f.x + 20, f.y] },
        },
      ]);

      expect((await f.pick()).map((hit) => hit.match)).toEqual([
        expected,
        expected,
        'nearby',
        'nearby',
      ]);
    },
  );

  it('adds full WMTS geometry only when selected, and removes it on deselect or destroy', async () => {
    const f = createPicker();
    service.fetchIdentifyResults.mockResolvedValue([
      {
        featureId: 1,
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [ring(f.x - 10, f.y - 10, 20), ring(f.x + 1, f.y + 1, 5)],
            [ring(f.x + 10, f.y + 10, 20)],
          ],
        },
      },
      {
        featureId: 2,
        geometry: { type: 'Point', coordinates: [f.x + 8, f.y] },
      },
    ]);
    const [polygon, point] = await f.pick();
    const collection = f.dataSources.get(0).entities;
    expect(collection.values).toHaveLength(0);

    polygon.select();
    expect(collection.values).toHaveLength(2);
    expect(
      collection.values[0].polygon?.hierarchy?.getValue().holes,
    ).toHaveLength(1);
    polygon.select();
    expect(collection.values).toHaveLength(2);

    polygon.zoomToObject();
    expect(f.zoomTo).toHaveBeenCalledWith(collection.values);

    polygon.deselect();
    point.select();
    expect(collection.values).toHaveLength(1);
    expect(collection.values[0].point).toBeDefined();

    point.destroy();
    expect(collection.values).toHaveLength(0);
  });

  it('preserves a GetFeatureInfo hit when its point geometry differs from the queried pixel', async () => {
    const f = createPicker();
    service.shouldUseGeoAdminIdentify.mockReturnValue(false);
    service.fetchServiceFeatureInfo.mockResolvedValue([
      {
        id: 'marker',
        geometry: { type: 'Point', coordinates: [f.x + 12, f.y] },
      },
    ]);

    expect(await f.pick()).toMatchObject([{ match: 'direct', distance: 12 }]);
  });

  it('treats geometry-less GetFeatureInfo hits as results at the queried WMS pixel', async () => {
    const f = createPicker();
    service.shouldUseGeoAdminIdentify.mockReturnValue(false);
    service.fetchServiceFeatureInfo.mockResolvedValue([
      { id: 'raster.value', properties: { name: 'Inclination' } },
    ]);

    const [result] = await f.pick();
    expect(result).toMatchObject({
      featureLabel: 'Inclination',
      match: 'direct',
      distance: 0,
    });
    expect(f.dataSources.get(0).entities.values).toHaveLength(0);
    result.select();
    expect(f.dataSources.get(0).entities.values[0].point).toBeDefined();
    result.destroy();
  });
});

describe('WMTS geometry distance', () => {
  it('counts a polygon hole as nearby and its boundary as direct', () => {
    const geometry: IdentifiedGeometry = {
      type: 'Polygon',
      coordinates: [ring(0, 0, 40), ring(10, 10, 20)],
    };
    expect(distanceToWmtsGeometry([4, 4], geometry)).toBe(0);
    expect(distanceToWmtsGeometry([18, 20], geometry)).toBe(8);
    expect(
      isDirectWmtsMatch(
        distanceToWmtsGeometry([18, 20], geometry),
        geometry.type,
        0,
      ),
    ).toBe(false);
    expect(
      isDirectWmtsMatch(
        distanceToWmtsGeometry([10, 20], geometry),
        geometry.type,
        0,
      ),
    ).toBe(true);
  });

  it('uses the closest part of a multipolygon', () => {
    const geometry: IdentifiedGeometry = {
      type: 'MultiPolygon',
      coordinates: [[ring(0, 0, 10)], [ring(50, 50, 5)]],
    };
    expect(distanceToWmtsGeometry([51, 51], geometry)).toBe(0);
    expect(distanceToWmtsGeometry([53, 58], geometry)).toBe(3);
  });

  it('measures to the line itself, including the interior of a segment', () => {
    const geometry: IdentifiedGeometry = {
      type: 'MultiLineString',
      coordinates: [
        [
          [0, 0],
          [0, 95],
        ],
        [
          [10, 0],
          [10, 95],
        ],
      ],
    };
    expect(distanceToWmtsGeometry([8, 55], geometry)).toBe(2);
    expect(
      isDirectWmtsMatch(
        distanceToWmtsGeometry([10, 55], geometry),
        geometry.type,
        0,
      ),
    ).toBe(true);
  });

  it('uses the closest point of a multipoint', () => {
    const geometry: IdentifiedGeometry = {
      type: 'MultiPoint',
      coordinates: [
        [0, 0],
        [10, 10],
      ],
    };
    expect(distanceToWmtsGeometry([10, 12], geometry)).toBe(2);
    expect(
      isDirectWmtsMatch(
        distanceToWmtsGeometry([10, 10], geometry),
        geometry.type,
        0,
      ),
    ).toBe(true);
  });
});
