import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  EntityCollection,
  HeightReference,
  Math as CesiumMath,
  Resource,
  Viewer,
} from 'cesium';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TiffLayer, TiffLayerController } from 'src/features/layer';
import { makeId } from 'src/models/id.model';
import { LayerInfoPickerForTiff } from './layer-info-picker-for-tiff';

vi.mock('src/features/layer', () => ({
  getTranslationKeyForLayerAttributeName: (_layer: unknown, name: string) =>
    name,
  mapLayerSourceToResource: () => ({
    url: 'https://example.invalid/test.tiff',
  }),
}));
vi.mock('src/constants', async () => ({
  OBJECT_HIGHLIGHT_COLOR: (await import('cesium')).Color.YELLOW,
  TITILER_BY_PAGE_HOST: { localhost: 'https://example.invalid' },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TIFF Info highlights', () => {
  it('returns a direct sample without adding a marker before selection', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    vi.spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockResolvedValueOnce({ values: [12] });
    const entities = new EntityCollection();
    const viewer = {
      entities,
      isDestroyed: () => false,
    } as unknown as Viewer;
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [{ index: 1, name: 'sample' }],
        bandIndex: 0,
        cellSize: 10,
      },
    } as unknown as TiffLayerController;
    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: Cartesian3.fromDegrees(8, 47),
        cartographic: Cartographic.fromDegrees(8, 47),
      },
      distance: 100,
    });

    expect(info.match).toBe('direct');
    expect(info.attributes.map((attribute) => attribute.value)).toEqual([12]);
    expect(entities.values).toEqual([]);
    info.select();
    info.select();
    expect(entities.values).toHaveLength(1);
    expect(entities.values[0].polygon!.material!.getValue().color).toEqual(
      Color.YELLOW.withAlpha(0.6),
    );
    info.deselect();
    expect(entities.values).toEqual([]);
    info.select();
    info.destroy();
    expect(entities.values).toEqual([]);
  });

  it('samples the topographic surface when the depth buffer hits the bedrock', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    const fetchJson = vi
      .spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockResolvedValueOnce({ values: [12] });
    const terrainPosition = Cartesian3.fromDegrees(7.5, 46.5, 800);
    const bedrockPosition = Cartesian3.fromDegrees(8.2, 46.7, -400);
    const entities = new EntityCollection();
    const viewer = {
      entities,
      isDestroyed: () => false,
      scene: {
        camera: { getPickRay: () => ({}) },
        cameraUnderground: false,
        globe: { show: true, pick: () => terrainPosition },
      },
    } as unknown as Viewer;
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [{ index: 1, name: 'sample' }],
        bandIndex: 0,
        cellSize: 10,
        terrain: { type: 'CesiumIon', assetId: 1 },
      },
    } as unknown as TiffLayerController;
    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: bedrockPosition,
        cartographic: Cartographic.fromCartesian(bedrockPosition),
      },
      distance: 100,
    });

    const terrain = Cartographic.fromCartesian(terrainPosition);
    expect(String(fetchJson.mock.calls[1][0].url)).toContain(
      `${CesiumMath.toDegrees(terrain.longitude)},${CesiumMath.toDegrees(terrain.latitude)}`,
    );
    info.select();
    expect(entities.values[0].polygon!.perPositionHeight!.getValue()).toBe(
      false,
    );
    expect(entities.values[0].polygon!.heightReference!.getValue()).toBe(
      HeightReference.CLAMP_TO_GROUND,
    );
    info.destroy();
  });

  it('samples the rendered model when the basemap globe is hidden', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    const fetchJson = vi
      .spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockResolvedValueOnce({ values: [12] });
    const modelPosition = Cartesian3.fromDegrees(8.2, 46.7, -400);
    const entities = new EntityCollection();
    const viewer = {
      entities,
      isDestroyed: () => false,
      scene: {
        cameraUnderground: false,
        globe: { show: false },
        pickPosition: () => modelPosition,
      },
    } as unknown as Viewer;
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [{ index: 1, name: 'sample' }],
        bandIndex: 0,
        cellSize: 10,
        terrain: { type: 'CesiumIon', assetId: 1 },
      },
    } as unknown as TiffLayerController;
    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: Cartesian3.fromDegrees(8, 47),
        cartographic: Cartographic.fromDegrees(8, 47),
      },
      distance: 100,
    });

    const model = Cartographic.fromCartesian(modelPosition);
    expect(String(fetchJson.mock.calls[1][0].url)).toContain(
      `${CesiumMath.toDegrees(model.longitude)},${CesiumMath.toDegrees(model.latitude)}`,
    );
    info.select();
    expect(entities.values[0].polygon!.perPositionHeight!.getValue()).toBe(
      true,
    );
    expect(entities.values[0].polygon!.heightReference!.getValue()).toBe(
      HeightReference.NONE,
    );
    const cornerHeight = Cartographic.fromCartesian(
      entities.values[0].polygon!.hierarchy!.getValue().positions[0],
    ).height;
    expect(cornerHeight).toBeCloseTo(model.height + 1, 5);
    info.destroy();
  });

  it('keeps the surface chosen at pick time if the globe is toggled mid-pick', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    const terrainPosition = Cartesian3.fromDegrees(7.5, 46.5, 800);
    const entities = new EntityCollection();
    const globe = { show: true, pick: () => terrainPosition };
    const viewer = {
      entities,
      isDestroyed: () => false,
      scene: {
        camera: { getPickRay: () => ({}) },
        cameraUnderground: false,
        globe,
      },
    } as unknown as Viewer;
    vi.spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockImplementationOnce(async () => {
        globe.show = false;
        return { values: [12] };
      });
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [{ index: 1, name: 'sample' }],
        bandIndex: 0,
        cellSize: 10,
        terrain: { type: 'CesiumIon', assetId: 1 },
      },
    } as unknown as TiffLayerController;
    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: terrainPosition,
        cartographic: Cartographic.fromCartesian(terrainPosition),
      },
      distance: 100,
    });

    info.select();
    expect(entities.values[0].polygon!.perPositionHeight!.getValue()).toBe(
      false,
    );
    expect(entities.values[0].polygon!.heightReference!.getValue()).toBe(
      HeightReference.CLAMP_TO_GROUND,
    );
    info.destroy();
  });

  it('samples the rendered model when the globe is hidden even if the camera is below terrain height', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    const fetchJson = vi
      .spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockResolvedValueOnce({ values: [12] });
    const modelPosition = Cartesian3.fromDegrees(8.2, 46.7, -400);
    const entities = new EntityCollection();
    const viewer = {
      entities,
      isDestroyed: () => false,
      scene: {
        cameraUnderground: true,
        globe: { show: false },
        pickPosition: () => modelPosition,
      },
    } as unknown as Viewer;
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [{ index: 1, name: 'sample' }],
        bandIndex: 0,
        cellSize: 10,
        terrain: { type: 'CesiumIon', assetId: 1 },
      },
    } as unknown as TiffLayerController;
    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: Cartesian3.fromDegrees(8, 47),
        cartographic: Cartographic.fromDegrees(8, 47),
      },
      distance: 100,
    });

    const model = Cartographic.fromCartesian(modelPosition);
    expect(String(fetchJson.mock.calls[1][0].url)).toContain(
      `${CesiumMath.toDegrees(model.longitude)},${CesiumMath.toDegrees(model.latitude)}`,
    );
    info.select();
    expect(entities.values[0].polygon!.perPositionHeight!.getValue()).toBe(
      true,
    );
    expect(entities.values[0].polygon!.heightReference!.getValue()).toBe(
      HeightReference.NONE,
    );
    info.destroy();
  });

  it('filters and orders TIFF band attributes by orderOfProperties and tracks hidden attributes', async () => {
    vi.stubGlobal('location', { host: 'localhost' });
    vi.spyOn(Resource, 'fetchJson')
      .mockResolvedValueOnce({
        crs: 'http://www.opengis.net/def/crs/EPSG/0/4326',
        bounds: [6, 45, 10, 48],
        width: 40,
        height: 30,
      })
      .mockResolvedValueOnce({ values: [12, 34, 56] });
    const viewer = {
      entities: new EntityCollection(),
      isDestroyed: () => false,
    } as unknown as Viewer;
    const controller = {
      layer: {
        id: makeId<TiffLayer>('raster'),
        isVisible: true,
        bands: [
          { index: 1, name: 'first' },
          { index: 2, name: 'second' },
          { index: 3, name: 'third' },
        ],
        bandIndex: 0,
        cellSize: 10,
        orderOfProperties: ['third', 'first'],
      },
    } as unknown as TiffLayerController;

    const [info] = await new LayerInfoPickerForTiff(controller, viewer).pick({
      windowPosition: new Cartesian2(12, 24),
      globePosition: {
        cartesian: Cartesian3.fromDegrees(8, 47),
        cartographic: Cartographic.fromDegrees(8, 47),
      },
      distance: 100,
    });

    expect(info.attributes.map((a) => [a.key, a.value])).toEqual([
      ['third', 56],
      ['first', 12],
    ]);
    expect(info.hiddenAttributes?.map((a) => [a.key, a.value])).toEqual([
      ['second', 34],
    ]);
  });
});
