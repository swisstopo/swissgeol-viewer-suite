import { describe, expect, it, vi } from 'vitest';
import {
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Cartographic,
  Cesium3DTileContent,
  Cesium3DTileFeature,
  Cesium3DTileset,
  Color,
  ColorMaterialProperty,
  CustomDataSource,
  Entity,
  JulianDate,
  Viewer,
} from 'cesium';
import type { BaseLayerController } from 'src/features/layer/controllers/layer.controller';
import { Layer, LayerType } from 'src/features/layer/models/layer.model';
import type { Tiles3dLayer } from 'src/features/layer/models/layer-tiles3d.model';
import type { GeoJsonLayer } from 'src/features/layer/models/layer-geojson.model';
import type { EarthquakesLayer } from 'src/features/layer/models/layer-earthquakes.model';
import { makeId } from 'src/models/id.model';
import { LayerInfoPickerForTiles3d } from './layer-info-picker-for-tiles3d';
import { LayerInfoPickerForGeoJson } from './layer-info-picker-for-geo-json';
import { LayerInfoPickerForEarthquakes } from './layer-info-picker-for-earthquakes';
import { sortLayerInfos, splitLayerInfos } from '../layer-info-results';
import { LayerPickData } from './layer-info-picker';

vi.mock(
  'src/features/layer',
  async () => import('src/features/layer/models/layer.model'),
);
vi.mock('src/constants', async () => {
  const { Color } = await import('cesium');
  return {
    DRILL_PICK_LIMIT: 16,
    DRILL_PICK_LENGTH: 1,
    GEOMETRY_DATASOURCE_NAME: 'drawings',
    NO_EDIT_GEOMETRY_DATASOURCE_NAME: 'readonly-drawings',
    OBJECT_HIGHLIGHT_COLOR: Color.YELLOW,
    OBJECT_ZOOMTO_RADIUS: 500,
  };
});

const data = (): LayerPickData => ({
  windowPosition: new Cartesian2(10, 20),
  globePosition: {
    cartesian: Cartesian3.fromDegrees(8, 47),
    cartographic: Cartographic.fromDegrees(8, 47),
  },
  distance: 100,
});
const makeViewer = (objects: unknown[], slicer?: CustomDataSource) => {
  const drillPick = vi.fn(() => objects);
  return {
    drillPick,
    viewer: {
      scene: { drillPick },
      dataSources: {
        getByName: (name: string) =>
          name === 'slicer' && slicer ? [slicer] : [],
      },
    } as unknown as Viewer,
  };
};
const makeController = <T extends Layer>(
  id: string,
  type: LayerType,
  objects: Array<Cesium3DTileset | Entity>,
  orderOfProperties: string[] = [],
) =>
  ({
    layer: {
      id: makeId(id),
      type,
      isVisible: true,
      opacity: 1,
      orderOfProperties,
    },
    ownsSceneObject: (object: Cesium3DTileset | Entity) =>
      objects.includes(object),
  }) as unknown as BaseLayerController<T>;

const makeFeature = (
  tileset: Cesium3DTileset,
  nameOrProperties: string | Record<string, unknown>,
  vector: boolean,
) => {
  let color = Color.clone(Color.RED.withAlpha(0.6));
  const properties: Record<string, unknown> =
    typeof nameOrProperties === 'string'
      ? { Name: nameOrProperties }
      : { ...nameOrProperties };
  const api = {
    getPropertyIds: () => Object.keys(properties),
    getProperty: (_id: number, key: string) => properties[key],
    getColor: (_id: number, result: Color) => Color.clone(color, result),
    setColor: (_id: number, value: Color) => {
      color = Color.clone(value);
    },
  };
  if (!vector) {
    return new Cesium3DTileFeature(
      { tileset, batchTable: api } as unknown as Cesium3DTileContent,
      0,
    );
  }
  properties.Hex_color = '#ff0000';
  return {
    tileset,
    addPrimitiveByCollection: () => {},
    get color() {
      return color;
    },
    set color(value: Color) {
      color = Color.clone(value);
    },
    getPropertyIds: api.getPropertyIds,
    getProperty: (key: string) => properties[key],
  };
};

describe('layer scene picking', () => {
  it.each([false, true])(
    'preserves feature attributes and highlights only the selected feature (vector=%s)',
    async (vector) => {
      const tileset = { isDestroyed: () => false } as Cesium3DTileset;
      const first = makeFeature(tileset, 'upper unit', vector);
      const second = makeFeature(tileset, 'lower unit', vector);
      const original = Color.clone(first.color);
      const f = makeViewer([first]);
      const controller = makeController<Tiles3dLayer>(
        'geology',
        LayerType.Tiles3d,
        [tileset],
      );
      const picker = new LayerInfoPickerForTiles3d(controller, f.viewer);
      const [info] = await picker.pick(data());
      expect(info.layerId).toBe('geology');
      expect(info.match).toBe('scene');
      expect(info.featureLabel).toBe('upper unit');
      expect(info.attributes.map((a) => a.value)).toEqual(['upper unit']);
      expect(first.color).toEqual(original);

      f.drillPick.mockReturnValue([second]);
      const [nextInfo] = await picker.pick(data());
      expect(nextInfo.attributes.map((a) => a.value)).toEqual(['lower unit']);
      expect(second.color).toEqual(original);

      info.select();
      info.select();
      expect(first.color).toEqual(Color.YELLOW.withAlpha(0.6));
      expect(second.color).toEqual(original);

      info.deselect();
      nextInfo.select();
      info.destroy();
      expect(first.color).toEqual(original);
      expect(second.color).toEqual(Color.YELLOW.withAlpha(0.6));

      nextInfo.destroy();
      expect(second.color).toEqual(original);
    },
  );

  it.each([false, true])(
    'keeps ordered hits with their owners behind unsupported foreground objects (vector=%s)',
    async (vector) => {
      const frontTileset = { isDestroyed: () => false } as Cesium3DTileset;
      const backTileset = { isDestroyed: () => false } as Cesium3DTileset;
      const front = makeFeature(frontTileset, 'front', vector);
      const back = makeFeature(backTileset, 'back', vector);
      const originalBack = Color.clone(back.color);
      const f = makeViewer([{ primitive: {} }, front, back]);
      const frontPicker = new LayerInfoPickerForTiles3d(
        makeController<Tiles3dLayer>('front-layer', LayerType.Tiles3d, [
          frontTileset,
        ]),
        f.viewer,
      );
      const backPicker = new LayerInfoPickerForTiles3d(
        makeController<Tiles3dLayer>('back-layer', LayerType.Tiles3d, [
          backTileset,
        ]),
        f.viewer,
      );
      const click = data();
      const frontInfos = await frontPicker.pick(click);
      const backInfos = await backPicker.pick(click);
      expect(frontInfos.map((info) => info.featureLabel)).toEqual(['front']);
      expect(backInfos.map((info) => info.featureLabel)).toEqual(['back']);
      expect(f.drillPick).toHaveBeenCalledExactlyOnceWith(
        click.windowPosition,
        16,
        1,
        1,
      );
      const terrain = {
        ...frontInfos[0],
        layerId: makeId<Layer>('terrain'),
        match: 'direct' as const,
      };
      const ordered = sortLayerInfos(
        [terrain, ...backInfos, ...frontInfos],
        [terrain.layerId, backInfos[0].layerId, frontInfos[0].layerId],
      );
      expect(splitLayerInfos(ordered)).toEqual({
        exact: frontInfos[0],
        samePosition: [backInfos[0], terrain],
        nearby: [],
      });
      expect(back.color).toEqual(originalBack);
      [...frontInfos, ...backInfos].forEach((info) => info.destroy());
    },
  );

  it('matches metadata-only model hits to their own tileset', async () => {
    const setUniform = vi.fn();
    const tileset = {
      metadata: {
        getPropertyIds: () => ['Name'],
        getProperty: () => ['model metadata'],
      },
      customShader: { setUniform },
      isDestroyed: () => false,
    } as unknown as Cesium3DTileset;
    const model = { content: { tileset: tileset } };
    const f = makeViewer([model]);
    const owned = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('owner', LayerType.Tiles3d, [tileset]),
      f.viewer,
    );
    const unrelated = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('other', LayerType.Tiles3d, [
        {} as Cesium3DTileset,
      ]),
      f.viewer,
    );
    expect(await unrelated.pick(data())).toEqual([]);
    expect(setUniform).not.toHaveBeenCalled();
    const [info] = await owned.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual(['model metadata']);
    expect(setUniform).not.toHaveBeenCalled();
    info.select();
    info.select();
    info.deselect();
    info.destroy();
    expect(setUniform.mock.calls).toEqual([
      ['u_isHighlighted', true],
      ['u_isHighlighted', false],
    ]);
  });

  it('resolves scalar metadata from an ancestor tile when tileset.metadata is absent', async () => {
    const properties: Record<string, unknown> = {
      Color: { x: 0.75, y: 0.75, z: 0.54, w: 1 },
      chrono: 'Kaenozoikum',
      geometry_name: '03-TOMM',
      horizon_modelled: 'Top OMM',
      id: 82667n,
      kind: 'Festgestein',
      model_feature: '',
      oname: '03-TOMM',
      source: 'GeoMol',
      version: 2026,
    };
    const tileset = { isDestroyed: () => false } as unknown as Cesium3DTileset;
    const ancestorTile = {
      metadata: {
        getPropertyIds: () => Object.keys(properties),
        getProperty: (id: string) => properties[id],
      },
    };
    const leafTile = { parent: { parent: ancestorTile } };
    const { viewer } = makeViewer([
      { content: { tileset, tile: leafTile } },
    ]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('top_omm', LayerType.Tiles3d, [tileset]),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual([
      'Kaenozoikum',
      '03-TOMM',
      'Top OMM',
      82667,
      'Festgestein',
      'GeoMol',
      2026,
    ]);
  });

  it('recognizes any owned tileset, including a non-first seismic axis', async () => {
    const firstAxis = {} as Cesium3DTileset;
    const secondAxis = { isDestroyed: () => false } as Cesium3DTileset;
    const feature = makeFeature(secondAxis, 'second axis feature', false);
    const f = makeViewer([feature]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('seismic', LayerType.Tiles3d, [
        firstAxis,
        secondAxis,
      ]),
      f.viewer,
    );
    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual([
      'second axis feature',
    ]);
    info.destroy();
  });

  it('skips slicing helpers without skipping the frontmost actual feature', async () => {
    const slicer = new CustomDataSource('slicer');
    const helper = slicer.entities.add(new Entity());
    const tileset = { isDestroyed: () => false } as Cesium3DTileset;
    const feature = makeFeature(tileset, 'visible', false);
    const f = makeViewer([{ id: helper }, feature], slicer);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('layer', LayerType.Tiles3d, [tileset]),
      f.viewer,
    );
    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual(['visible']);
    info.destroy();
  });

  it.each(['geojson', 'earthquakes'] as const)(
    'keeps both %s entities with their owner and skips duplicate hits',
    async (format) => {
      const propKey = format === 'geojson' ? 'Name' : 'EventLocationName';
      const front = new Entity({
        properties: { [propKey]: 'front feature' },
        polygon: { material: Color.BLUE },
      });
      const back = new Entity({
        properties: { [propKey]: 'back feature' },
        polygon: { material: Color.RED },
      });
      const f = makeViewer([
        { id: front, primitive: {} },
        { id: back, primitive: {} },
        { id: back, primitive: {} },
      ]);
      const buildPicker = (id: string, objects: Entity[]) =>
        format === 'geojson'
          ? new LayerInfoPickerForGeoJson(
              makeController<GeoJsonLayer>(id, LayerType.GeoJson, objects),
              f.viewer,
            )
          : new LayerInfoPickerForEarthquakes(
              makeController<EarthquakesLayer>(
                id,
                LayerType.Earthquakes,
                objects,
              ),
              f.viewer,
            );
      const picker = buildPicker('owner', [front, back]);
      expect(await buildPicker('unrelated', []).pick(data())).toEqual([]);
      const infos = await picker.pick(data());
      expect(infos.map((info) => info.featureLabel)).toEqual([
        'front feature',
        'back feature',
      ]);
      const [info] = infos;
      expect(info.layerId).toBe('owner');
      expect(info.attributes.map((a) => a.value)).toEqual(['front feature']);
      info.destroy();
      f.drillPick.mockReturnValue([{ id: back, primitive: {} }]);
      const [nextInfo] = await picker.pick(data());
      expect(nextInfo.attributes.map((a) => a.value)).toEqual(['back feature']);
      nextInfo.destroy();
    },
  );

  it('restores the original dynamic material after deselecting an entity', async () => {
    const early = JulianDate.fromIso8601('2026-01-01');
    const late = JulianDate.fromIso8601('2026-02-01');
    const original = new ColorMaterialProperty(
      new CallbackProperty(
        (time) =>
          Color.RED.withAlpha(JulianDate.equals(time, early) ? 0.4 : 0.9),
        false,
      ),
    );
    const entity = new Entity({
      properties: { EventLocationName: 'Bern' },
      ellipsoid: { material: original },
    });
    const { viewer } = makeViewer([{ id: entity, primitive: {} }]);
    const picker = new LayerInfoPickerForEarthquakes(
      makeController<EarthquakesLayer>('quakes', LayerType.Earthquakes, [
        entity,
      ]),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.featureLabel).toBe('Bern');
    expect(entity.ellipsoid!.material).toBe(original);
    info.select();
    expect(entity.ellipsoid!.material!.getValue(early).color).toEqual(
      Color.YELLOW.withAlpha(0.4),
    );
    expect(entity.ellipsoid!.material!.getValue(late).color).toEqual(
      Color.YELLOW.withAlpha(0.9),
    );
    info.deselect();
    expect(entity.ellipsoid!.material).toBe(original);
  });

  it('highlights a selected GeoJSON billboard and restores its styling', async () => {
    const icon = new Entity({
      name: 'Brunnen',
      properties: { category: 'Station' },
      billboard: { color: Color.WHITE.withAlpha(0.7) },
    });
    const original = icon.billboard!.color;
    const { viewer } = makeViewer([{ id: icon, primitive: {} }]);
    const picker = new LayerInfoPickerForGeoJson(
      makeController<GeoJsonLayer>('stations', LayerType.GeoJson, [icon]),
      viewer,
    );
    const [info] = await picker.pick(data());

    expect(info.featureLabel).toBe('Brunnen');
    expect(icon.billboard!.color).toBe(original);
    info.select();
    expect(icon.billboard!.color!.getValue()).toEqual(
      Color.YELLOW.withAlpha(0.7),
    );
    info.destroy();
    expect(icon.billboard!.color).toBe(original);
  });

  it.each([
    { isVisible: false, opacity: 1 },
    { isVisible: true, opacity: 0 },
  ])('does not pick or highlight a hidden layer (%j)', async (visibility) => {
    const tileset = { isDestroyed: () => false } as Cesium3DTileset;
    const feature = makeFeature(tileset, 'hidden', false);
    const original = Color.clone(feature.color);
    const f = makeViewer([feature]);
    const controller = makeController<Tiles3dLayer>(
      'hidden',
      LayerType.Tiles3d,
      [tileset],
    );
    Object.assign(controller.layer, visibility);
    expect(
      await new LayerInfoPickerForTiles3d(controller, f.viewer).pick(data()),
    ).toEqual([]);
    expect(f.drillPick).not.toHaveBeenCalled();
    expect(feature.color).toEqual(original);
  });

  it('does not restore feature colors after the owning tileset has been destroyed', async () => {
    const isDestroyed = vi.fn(() => false);
    const tileset = { isDestroyed } as unknown as Cesium3DTileset;
    const feature = makeFeature(tileset, 'removed feature', false);
    const f = makeViewer([feature]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('layer', LayerType.Tiles3d, [tileset]),
      f.viewer,
    );
    const [info] = await picker.pick(data());
    info.select();
    isDestroyed.mockReturnValue(true);
    const colorSetter = vi.spyOn(feature, 'color', 'set');
    expect(() => info.destroy()).not.toThrow();
    expect(colorSetter).not.toHaveBeenCalled();
  });

  it('does not restore a feature color after its tile content unloads', async () => {
    const tileset = { isDestroyed: () => false } as Cesium3DTileset;
    const feature = makeFeature(tileset, 'unloaded feature', false);
    const isDestroyed = vi.fn(() => false);
    Object.defineProperty(feature, 'content', { value: { isDestroyed } });
    const { viewer } = makeViewer([feature]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('layer', LayerType.Tiles3d, [tileset]),
      viewer,
    );
    const [info] = await picker.pick(data());
    info.select();
    isDestroyed.mockReturnValue(true);
    const colorSetter = vi.spyOn(feature, 'color', 'set');
    info.deselect();
    info.select();
    expect(colorSetter).not.toHaveBeenCalled();
  });

  it('does not leak unowned KML or drawing entities into a layer', async () => {
    const f = makeViewer([
      {
        id: new Entity({ properties: { Name: 'foreign entity' } }),
        primitive: {},
      },
    ]);
    const picker = new LayerInfoPickerForGeoJson(
      makeController<GeoJsonLayer>('geojson', LayerType.GeoJson, []),
      f.viewer,
    );
    expect(await picker.pick(data())).toEqual([]);
  });

  it.each([false, true])(
    'filters and orders 3D Tiles feature attributes by orderOfProperties and tracks hidden attributes (vector=%s)',
    async (vector) => {
      const tileset = { isDestroyed: () => false } as Cesium3DTileset;
      const feature = makeFeature(
        tileset,
        {
          zebra: 'last',
          depth: 0,
          alpha: 'first',
          empty: '',
          extra: 'unlisted',
        },
        vector,
      );
      const { viewer } = makeViewer([feature]);

      const filteredPicker = new LayerInfoPickerForTiles3d(
        makeController<Tiles3dLayer>(
          'boreholes',
          LayerType.Tiles3d,
          [tileset],
          ['zebra', 'missing', 'depth', 'zebra'],
        ),
        viewer,
      );
      const [filtered] = await filteredPicker.pick(data());
      expect(filtered.attributes.map((a) => a.value)).toEqual(['last', 0]);
      expect(filtered.hiddenAttributes?.map((a) => a.value)).toEqual([
        'first',
        'unlisted',
      ]);

      const unfilteredPicker = new LayerInfoPickerForTiles3d(
        makeController<Tiles3dLayer>('boreholes', LayerType.Tiles3d, [tileset]),
        viewer,
      );
      const [unfiltered] = await unfilteredPicker.pick(data());
      expect(unfiltered.attributes.map((a) => a.value)).toEqual([
        'first',
        0,
        'unlisted',
        'last',
      ]);
      expect(unfiltered.hiddenAttributes).toEqual([]);
    },
  );

  it('shows the info card with empty attributes when orderOfProperties matches nothing on a 3D feature', async () => {
    const tileset = { isDestroyed: () => false } as Cesium3DTileset;
    const feature = makeFeature(tileset, { onlyProp: 'value' }, false);
    const { viewer } = makeViewer([feature]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>(
        'geomol',
        LayerType.Tiles3d,
        [tileset],
        ['nonExistent'],
      ),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.attributes).toEqual([]);
    expect(info.hiddenAttributes?.map((a) => a.value)).toEqual(['value']);
  });

  it('filters tileset metadata attributes by orderOfProperties and tracks hidden attributes', async () => {
    const properties: Record<string, unknown[]> = {
      source: ['GeoMol'],
      horizon_modelled: ['Top OMM'],
      version: [2026],
      oname: ['03-TOMM'],
      geometry_name: ['03-TOMM'],
    };
    const tileset = {
      metadata: {
        getPropertyIds: () => Object.keys(properties),
        getProperty: (id: string) => properties[id],
      },
      isDestroyed: () => false,
    } as unknown as Cesium3DTileset;
    const { viewer } = makeViewer([{ content: { tileset: tileset } }]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>(
        'top_omm',
        LayerType.Tiles3d,
        [tileset],
        ['horizon_modelled', 'version'],
      ),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual(['Top OMM', 2026]);
    // `oname` is excluded by PROPERTIES_TO_EXCLUDE; `geometry_name` and `source` are hidden.
    expect(info.hiddenAttributes?.map((a) => a.value)).toEqual([
      '03-TOMM',
      'GeoMol',
    ]);
  });

  it('filters scalar metadata from an ancestor tile by orderOfProperties', async () => {
    const properties: Record<string, unknown> = {
      Color: { x: 0.75, y: 0.75, z: 0.54, w: 1 },
      chrono: 'Kaenozoikum',
      geometry_name: '03-TOMM',
      horizon_modelled: 'Top OMM',
      id: 82667n,
      kind: 'Festgestein',
      model_feature: '',
      oname: '03-TOMM',
      source: 'GeoMol',
      version: 2026,
    };
    const tileset = { isDestroyed: () => false } as unknown as Cesium3DTileset;
    const ancestorTile = {
      metadata: {
        getPropertyIds: () => Object.keys(properties),
        getProperty: (id: string) => properties[id],
      },
    };
    const leafTile = { parent: { parent: ancestorTile } };
    const { viewer } = makeViewer([
      { content: { tileset: tileset, tile: leafTile } },
    ]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>(
        'top_omm',
        LayerType.Tiles3d,
        [tileset],
        ['horizon_modelled', 'chrono', 'kind', 'source', 'version', 'id'],
      ),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual([
      'Top OMM',
      'Kaenozoikum',
      'Festgestein',
      'GeoMol',
      2026,
      82667,
    ]);
    expect(info.hiddenAttributes?.map((a) => a.value)).toEqual(['03-TOMM']);
  });

  it('prefers content metadata over tile and tileset metadata', async () => {
    const makeMetadata = (name: string) => ({
      getPropertyIds: () => ['Name'],
      getProperty: () => [name],
    });
    const tileset = {
      metadata: makeMetadata('tileset'),
      isDestroyed: () => false,
    } as unknown as Cesium3DTileset;
    const { viewer } = makeViewer([
      {
        content: {
          tileset,
          metadata: makeMetadata('content'),
          tile: { metadata: makeMetadata('tile') },
        },
      },
    ]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('owner', LayerType.Tiles3d, [tileset]),
      viewer,
    );

    const [info] = await picker.pick(data());
    expect(info.attributes.map((a) => a.value)).toEqual(['content']);
  });

  it('returns no info for tileset hits without any metadata', async () => {
    const tileset = { isDestroyed: () => false } as unknown as Cesium3DTileset;
    const { viewer } = makeViewer([{ content: { tileset, tile: {} } }]);
    const picker = new LayerInfoPickerForTiles3d(
      makeController<Tiles3dLayer>('owner', LayerType.Tiles3d, [tileset]),
      viewer,
    );

    expect(await picker.pick(data())).toEqual([]);
  });

  it('filters GeoJSON and Earthquakes entity attributes by orderOfProperties', async () => {
    const entity = new Entity({
      properties: {
        Magnitude: '3.2 MLhc',
        Time: '2026-01-01',
        Extra: 'hidden-val',
      },
    });
    const { viewer } = makeViewer([{ id: entity, primitive: {} }]);

    const quakePicker = new LayerInfoPickerForEarthquakes(
      makeController<EarthquakesLayer>('quakes', LayerType.Earthquakes, [
        entity,
      ]),
      viewer,
    );
    const [quakeInfo] = await quakePicker.pick(data());
    expect(quakeInfo.attributes).toEqual([
      { key: 'Time', value: '2026-01-01' },
      { key: 'Magnitude', value: '3.2 MLhc' },
    ]);
    expect(quakeInfo.hiddenAttributes).toEqual([
      { key: 'Extra', value: 'hidden-val' },
    ]);

    const customQuakePicker = new LayerInfoPickerForEarthquakes(
      makeController<EarthquakesLayer>(
        'quakes',
        LayerType.Earthquakes,
        [entity],
        ['Extra'],
      ),
      viewer,
    );
    const [customInfo] = await customQuakePicker.pick(data());
    expect(customInfo.attributes).toEqual([
      { key: 'Extra', value: 'hidden-val' },
    ]);
    expect(customInfo.hiddenAttributes).toEqual([
      { key: 'Magnitude', value: '3.2 MLhc' },
      { key: 'Time', value: '2026-01-01' },
    ]);
  });
});
