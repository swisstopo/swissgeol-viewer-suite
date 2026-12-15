import { Cartesian2, Cartesian3, Cartographic } from 'cesium';

import { LayerInfo } from 'src/features/layer/info/layer-info.model';
import { Layer } from 'src/features/layer';
import { Id } from 'src/models/id.model';

export interface LayerInfoPicker {
  readonly layerId: Id<Layer>;

  /**
   * Picks a point on the layer and returns information about any hit objects.
   *
   * @param pick The picked location.
   * @return A promise resolving to an array of {@link LayerInfo} representing the picked objects.
   */
  pick(pick: LayerPickData): Promise<LayerInfo[]>;

  destroy(): void;
}

export interface LayerPickPosition {
  globePosition: {
    cartesian: Cartesian3;
    cartographic: Cartographic;
  };
  distance: number;
}

export interface LayerPickData extends LayerPickPosition {
  windowPosition: Cartesian2;
  // Undefined above ground, null when a click from below misses the terrain.
  undergroundTerrain?: LayerPickPosition | null;
}
