import type { Id } from 'src/models/id.model';
import type { Model } from 'src/models/model.model';
import type {
  BackgroundLayer,
  EarthquakesLayer,
  TiffLayer,
  WmtsLayer,
} from 'src/features/layer';
import { Tiles3dLayer } from 'src/features/layer/models/layer-tiles3d.model';
import { VoxelLayer } from 'src/features/layer/models/layer-voxel.model';
import { TranslatedString } from 'src/models/translated-string.model';
import i18next from 'i18next';
import {
  makeTranslationKey,
  TranslationKey,
} from 'src/models/translation-key.model';
import { KmlLayer } from 'src/features/layer/models/layer-kml.model';
import { GeoJsonLayer } from 'src/features/layer/models/layer-geojson.model';

export type Layer =
  | WmtsLayer
  | Tiles3dLayer
  | VoxelLayer
  | TiffLayer
  | KmlLayer
  | GeoJsonLayer
  | EarthquakesLayer;

export type AnyLayer = Layer | BackgroundLayer;

export interface BaseLayer extends Model {
  type: LayerType | 'Background';

  /**
   * A unique identifier for the layer. Will also be used as part of the translation key for the layer's display name.
   */
  id: Id<this>;

  /**
   * A fixed name for this label.
   *
   * This value is mainly set for layers that are imported by the user,
   * and thus do not have a translated name available.
   *
   * Note that if there are locale-dependent versions of this value,
   * it is the responsibility of whatever part of the application that has
   * imported the layer to ensure that the value gets updated when the language changes.
   */
  label: string | null;

  /**
   * The layer's opacity, ranging from 0 to 1.
   *
   * If the value is 0, {@link BaseLayer.isVisible isVisible} will be  `false`.
   * If the layer {@link BaseLayer.canUpdateOpacity does not support opacity changes}, this value can only be 0 or 1.
   */
  opacity: number;

  /**
   * Whether this layer's opacity can be changed.
   * If `false`, {@link BaseLayer.opacity opacity} will always be `1`.
   */
  canUpdateOpacity: boolean;

  /**
   * Whether the layer is currently visible on the viewer's map.
   * This value will always be `false` when {@link BaseLayer.opacity opacity} is 0.
   *
   * Note that "visibility" does not indicate the layer being active or not (i.e. selected by the user),
   * although inactive layers generally have a visibility of `false.
   * Layer activeness is not displayed on the layer object itself.
   */
  isVisible: boolean;

  /**
   * The id of this layer on https://geocat.ch, if available.
   */
  geocatId: string | null;

  /**
   * An url from which a representation of the layer can be downloaded.
   */
  downloadUrl: TranslatedString | null;

  /**
   * Configuration for the layer's info box.
   *
   * If `null`, the layer has no info box.
   */
  infoBox: InfoBox | null;

  /**
   * A mapping of custom properties that should be appended to each pick info on the layer.
   */
  customProperties: Record<string, string>;

  /**
   * The properties to display when picking this layer, in the given order.
   * When empty, all properties are displayed in default order.
   */
  orderOfProperties: string[];

  /**
   * Whether the layer is local-only, i.e. relies on the current browser or client.
   * If this is `true`, it indicates that the layer should not be shared via permalinks and the likes.
   */
  isLocal?: boolean;
}

export enum LayerType {
  Wmts = 'Wmts',
  Tiles3d = 'Tiles3d',
  Voxel = 'Voxel',
  Tiff = 'Tiff',
  Kml = 'Kml',
  Earthquakes = 'Earthquakes',
  GeoJson = 'GeoJson',
}

/**
 * TIFF and GeoJSON layers that bring their own terrain tileset.
 * They are a 3D surface of their own, not a drape on the basemap globe.
 */
const hasOwnTerrain = (layer: AnyLayer): boolean =>
  (layer.type === LayerType.Tiff || layer.type === LayerType.GeoJson) &&
  layer.terrain !== null;

/**
 * Layers drawn as real 3D content. These keep a "3D" chip and stay
 * available when the basemap is hidden.
 *
 * A TIFF or GeoJSON counts when it is draped on its own terrain tileset.
 */
export const is3dLayer = (layer: AnyLayer): boolean =>
  layer.type === LayerType.Tiles3d ||
  layer.type === LayerType.Voxel ||
  layer.type === LayerType.Earthquakes ||
  hasOwnTerrain(layer);

/**
 * Layers draped on the basemap globe. Their eye and opacity are locked while
 * the basemap is hidden, and they reappear with their stored visibility afterwards.
 *
 * Unclamped KML, and TIFF or GeoJSON on their own terrain, stay unlocked.
 */
export const isBasemapLockedLayer = (layer: AnyLayer): boolean => {
  switch (layer.type) {
    case LayerType.Wmts:
      return true;
    case LayerType.Tiff:
    case LayerType.GeoJson:
      return layer.terrain === null;
    case LayerType.Kml:
      return layer.shouldClampToGround;
    default:
      return false;
  }
};

/** Whether a layer is rendered, including suppression by the hidden basemap. */
export const isLayerEffectivelyVisible = (
  layer: AnyLayer,
  isBackgroundVisible: boolean,
): boolean =>
  layer.isVisible &&
  layer.opacity > 0 &&
  (isBackgroundVisible || !isBasemapLockedLayer(layer));

/**
 * Draped layers that stay in the scene when the globe is hidden, so the
 * controller has to hide them without writing {@link BaseLayer.isVisible}.
 *
 * WMTS and TIFFs on the globe disappear with `globe.show`.
 * TIFF and GeoJSON on their own terrain are 3D and are left alone.
 */
export const needsBasemapSuppression = (layer: AnyLayer): boolean => {
  switch (layer.type) {
    case LayerType.GeoJson:
      return layer.terrain === null;
    case LayerType.Kml:
      return layer.shouldClampToGround;
    default:
      return false;
  }
};

/**
 * Configuration for the layer's info box.
 *
 * Two modes are available:
 *
 * - `api3.geo.admin.ch`: The legend is fetched as HTML from `api3.geo.admin.ch` via the layer's id.
 * - `custom`: Displays translated info text (derived from the layer id), an optional URL,
 *   and optional `information` entries.
 */
export type InfoBox = InfoBoxApi3GeoAdminCh | InfoBoxCustom;

export interface InfoBoxApi3GeoAdminCh {
  source: 'api3.geo.admin.ch';
}

/**
 * A value in the info box's information table.
 *
 * - If a `string` starting with `http://` or `https://`, it is rendered as a clickable link.
 * - If a plain `string`, it is used as a translation key to resolve a localized label.
 * - If a `{ key, url }` object, it is rendered as a link whose label is the translation of `key`.
 */
export type InformationValue = string | { key: string; url: string };

export interface InformationEntry {
  labelKey: string;
  value: InformationValue;
}

export interface InfoBoxCustom {
  source: 'custom';
  legendUrl?: string;
  information?: InformationEntry[];
}

export const getLayerLabel = (layer: AnyLayer): string =>
  layer.label ?? i18next.t(`layers:layers.${layer.id}`);

export const getLayerAttributeName = (
  layer: Pick<AnyLayer, 'id' | 'type'>,
  attribute: string,
): string =>
  i18next.t(getTranslationKeyForLayerAttributeName(layer, attribute));

export const getTranslationKeyForLayerAttributeName = (
  layer: Pick<AnyLayer, 'id' | 'type'>,
  attribute: string,
): TranslationKey =>
  makeTranslationKey(
    `layers:properties.${layer.id}.${attribute}`,
    `layers:properties.${layer.type}.${attribute}`,
    `layers:properties.${attribute}`,
  );
