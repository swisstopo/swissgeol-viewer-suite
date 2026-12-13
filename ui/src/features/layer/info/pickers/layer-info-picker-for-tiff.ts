import {
  LayerInfoPicker,
  LayerPickData,
} from 'src/features/layer/info/pickers/layer-info-picker';
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  Ellipsoid,
  EllipsoidGeodesic,
  Entity,
  HeightReference,
  JulianDate,
  Math as CesiumMath,
  PolygonHierarchy,
  Resource,
  Viewer,
} from 'cesium';
import {
  getTranslationKeyForLayerAttributeName,
  mapLayerSourceToResource,
  TiffLayer,
} from 'src/features/layer';
import i18next from 'i18next';
import {
  LayerInfo,
  LayerInfoAttribute,
} from 'src/features/layer/info/layer-info.model';
import { OBJECT_HIGHLIGHT_COLOR, TITILER_BY_PAGE_HOST } from 'src/constants';
import { TiffLayerController } from 'src/features/layer/controllers/layer-tiff.controller';
import { Id } from 'src/models/id.model';
import proj4 from 'proj4';

const TIFF_HIGHLIGHT_COLOR = OBJECT_HIGHLIGHT_COLOR.withAlpha(0.6);

export class LayerInfoPickerForTiff implements LayerInfoPicker {
  private metadata!: TiffMetadata;

  constructor(
    private readonly controller: TiffLayerController,
    private readonly viewer: Viewer,
  ) {}

  get layerId(): Id<TiffLayer> {
    return this.controller.layer.id;
  }

  async pick(pick: LayerPickData): Promise<LayerInfo[]> {
    if (!this.controller.layer.isVisible) {
      return [];
    }
    const coords = await this.resolvePickCartographic(pick);
    if (coords === null) {
      return [];
    }
    this.metadata ??= await this.fetchMetadata();
    const data = await this.pickViaService(coords);
    if (data === null) {
      return [];
    }
    const { layer } = this.controller;
    const attributes = this.controller.layer.bands.map((band) => {
      return {
        key: getTranslationKeyForLayerAttributeName(layer, band.name),
        get value(): string | number {
          return (
            data.bands[band.index - 1] ?? i18next.t('layers:values.no_data')
          );
        },
      };
    });
    return [
      new LayerInfoForTiff(this.viewer, {
        entity: this.createHighlight(data),
        layerId: this.layerId,
        title: `layers:layers.${this.controller.layer.id}`,
        attributes,
      }),
    ];
  }

  /**
   * A draped TIFF uses the shared click position.
   * One with its own terrain uses the topographic surface while the camera is
   * above a visible basemap, so a translucent terrain cannot redirect the
   * sample onto the model. With the basemap hidden that surface is gone, so
   * the click is taken from the depth buffer, which then shows the model.
   */
  private async resolvePickCartographic(
    pick: LayerPickData,
  ): Promise<Cartographic | null> {
    if (this.controller.layer.terrain == null || this.isCameraUnderground()) {
      return pick.globePosition.cartographic;
    }
    if (!this.isGlobeShown()) {
      const position = this.pickRenderedPosition(pick.windowPosition);
      return position === null ? null : Cartographic.fromCartesian(position);
    }
    return this.pickTopographicSurface(pick);
  }

  private isGlobeShown(): boolean {
    return this.viewer.scene?.globe?.show !== false;
  }

  private isCameraUnderground(): boolean {
    return this.viewer.scene?.cameraUnderground === true;
  }

  private pickTopographicSurface(pick: LayerPickData): Cartographic {
    const scene = this.viewer.scene;
    const ray = scene?.camera?.getPickRay(pick.windowPosition);
    const hit =
      ray !== undefined && scene.globe?.show
        ? scene.globe.pick(ray, scene)
        : undefined;
    return hit === undefined
      ? pick.globePosition.cartographic
      : Cartographic.fromCartesian(hit);
  }

  private pickRenderedPosition(windowPosition: Cartesian2): Cartesian3 | null {
    try {
      return this.viewer.scene.pickPosition(windowPosition) ?? null;
    } catch (e) {
      console.warn(
        '[pick] Scene.pickPosition threw; skipping TIFF model pick.',
        e,
      );
      return null;
    }
  }

  private async pickViaService(coords: Cartographic): Promise<PickData | null> {
    const longitude = CesiumMath.toDegrees(coords.longitude);
    const latitude = CesiumMath.toDegrees(coords.latitude);

    interface Json {
      coordinates: [number, number];
      values: Array<number | null>;
      band_names: string[];
    }

    const { layer } = this.controller;
    const resource = await mapLayerSourceToResource(layer.source);
    const url = `${TITILER_BY_PAGE_HOST[globalThis.location.host]}/cog/point/${longitude},${latitude}?url=${resource.url}`;
    const json: Json = await Resource.fetchJson({ url });
    try {
      const activeBandIndex = layer.bands[layer.bandIndex].index;
      const activeValue = json.values[activeBandIndex - 1];
      if (activeValue === null) {
        return null;
      }
      const [cellLongitude, cellLatitude] = this.computeCellCenter(
        longitude,
        latitude,
      );
      return {
        coordinates: Cartesian3.fromDegrees(
          cellLongitude,
          cellLatitude,
          coords.height,
        ),
        bands: json.values,
      };
    } catch (e) {
      console.error(`failed to pick TIFF ${this.layerId}`, e);
      return null;
    }
  }

  /**
   * Given a 2d coordinate, this method calculates in which of the TIFF's cells that coordinate falls.
   *
   * @param lon The coordinate's longitude.
   * @param lat The coordinate's latitude.
   * @return The center longitude/latitude of the cell that contains the given coordinates.
   *
   * @private
   */
  private computeCellCenter(lon: number, lat: number): [number, number] {
    const wgs84 = 'EPSG:4326';

    const [x, y] = proj4(wgs84, this.metadata.crs, [lon, lat]);

    const [originX, _y, _x, originY] = this.metadata.bounds;
    const [cellWidth, cellHeight] = this.metadata.cellDimension;

    const px = Math.floor((x - originX) / cellWidth);
    const py = Math.floor((y - originY) / cellHeight);

    const centerPx = px;
    const centerPy = py;

    const centerX = cellWidth * centerPx + originX + cellWidth / 2;
    const centerY = cellHeight * centerPy + originY + cellHeight / 2;

    const [centerLon, centerLat] = proj4(this.metadata.crs, wgs84, [
      centerX,
      centerY,
    ]);

    return [centerLon, centerLat];
  }

  private async fetchMetadata(): Promise<TiffMetadata> {
    interface Json {
      bounds: [number, number, number, number];
      crs: `http://www.opengis.net/def/crs/EPSG/0/${number}`;
      width: number;
      height: number;
    }

    const resource = await mapLayerSourceToResource(
      this.controller.layer.source,
    );

    const url = `${TITILER_BY_PAGE_HOST[globalThis.location.host]}/cog/info?url=${resource.url}`;
    const json: Json = await Resource.fetchJson({ url });

    const [minX, minY, maxX, maxY] = json.bounds;
    const widthInCrs = maxX - minX;
    const heightInCrs = maxY - minY;

    const cellWidth = widthInCrs / json.width;
    const cellHeight = heightInCrs / json.height;

    return {
      bounds: json.bounds,
      crs: `EPSG:${json.crs.slice(json.crs.lastIndexOf('/') + 1)}`,
      dimension: [json.width, json.height],
      cellDimension: [cellWidth, cellHeight],
    };
  }

  private createHighlight(data: PickData): Entity {
    const centerCarto = Cartographic.fromCartesian(data.coordinates);
    const geodesic = new EllipsoidGeodesic();

    // A hidden globe cannot clamp a ground polygon, so sit the cell on the model.
    const modelHeight =
      this.controller.layer.terrain != null && !this.isGlobeShown()
        ? centerCarto.height + 1
        : undefined;

    function offsetPosition(
      carto: Cartographic,
      dNorth: number,
      dEast: number,
    ) {
      const delta = CesiumMath.toRadians(0.00001);

      geodesic.setEndPoints(
        carto,
        new Cartographic(carto.longitude, carto.latitude + delta),
      );
      const meterPerLat = geodesic.surfaceDistance / delta;

      geodesic.setEndPoints(
        carto,
        new Cartographic(carto.longitude + delta, carto.latitude),
      );
      const meterPerLon = geodesic.surfaceDistance / delta;

      const dLat = dNorth / meterPerLat;
      const dLon = dEast / meterPerLon;

      return Ellipsoid.WGS84.cartographicToCartesian(
        new Cartographic(
          carto.longitude + dLon,
          carto.latitude + dLat,
          modelHeight,
        ),
      );
    }

    const offset = this.controller.layer.cellSize / 2;

    // Calculate corners of a 10x10 rectangle, adjusted for the current projection.
    const positions = [
      offsetPosition(centerCarto, -offset, -offset),
      offsetPosition(centerCarto, -offset, offset),
      offsetPosition(centerCarto, offset, offset),
      offsetPosition(centerCarto, offset, -offset),
    ];

    return new Entity({
      position: data.coordinates,
      polygon: {
        hierarchy: new PolygonHierarchy(positions),
        material: TIFF_HIGHLIGHT_COLOR,
        heightReference:
          modelHeight === undefined
            ? HeightReference.CLAMP_TO_GROUND
            : HeightReference.NONE,
        perPositionHeight: modelHeight !== undefined,
      },
    });
  }

  destroy(): void {}
}

class LayerInfoForTiff implements LayerInfo {
  public readonly layerId: Id<TiffLayer>;
  public readonly title: string;
  public readonly attributes: LayerInfoAttribute[];
  public readonly match = 'direct';

  private isSelected = false;
  private readonly entity: Entity;

  constructor(
    private readonly viewer: Viewer,
    data: Pick<LayerInfo, 'layerId' | 'title' | 'attributes'> & {
      entity: Entity;
      layerId: Id<TiffLayer>;
    },
  ) {
    this.entity = data.entity;
    this.layerId = data.layerId;
    this.title = data.title;
    this.attributes = data.attributes;
  }

  zoomToObject(): void {
    const coords = this.entity.position!.getValue(JulianDate.now())!;
    const position = Cartographic.fromCartesian(coords);

    this.viewer.camera.setView({
      destination: Cartesian3.fromRadians(
        position.longitude,
        position.latitude,
        position.height + 1000,
      ),
    });
  }

  select(): void {
    if (this.isSelected || this.viewer.isDestroyed()) {
      return;
    }
    this.viewer.entities.add(this.entity);
    this.isSelected = true;
  }

  deselect(): void {
    if (!this.isSelected) {
      return;
    }
    this.isSelected = false;
    if (!this.viewer.isDestroyed()) {
      this.viewer.entities.remove(this.entity);
    }
  }

  destroy(): void {
    this.deselect();
  }
}

interface PickData {
  coordinates: Cartesian3;
  bands: Array<number | null>;
}

interface TiffMetadata {
  /**
   * The TIFF's coordinate system (e.g. "EPSG:4326").
   */
  crs: string;

  /**
   * The TIFF's bounding rectangle in the format `[minX, minY, maxX, maxY]`.
   * The units correspond to the TIFF's {@link crs coordinate system}.
   */
  bounds: [number, number, number, number];

  /**
   * The amount of cells (i.e. pixels) the TIFF contains on its x- and y-axis, respectively.
   */
  dimension: [number, number];

  /**
   * The size of each of the TIFF's cells (i.e. pixels) inside the TIFF's {@link crs coordinate system}.
   */
  cellDimension: [number, number];
}
