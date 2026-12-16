import {
  LayerInfoPicker,
  LayerPickData,
} from 'src/features/layer/info/pickers/layer-info-picker';
import { partitionPropertyNames } from 'src/features/layer/info/pickers/order-of-properties';
import { LayerInfo, LayerInfoAttribute } from '../layer-info.model';
import {
  BoundingSphere,
  HeadingPitchRange,
  Math as CesiumMath,
  Viewer,
  VoxelCell,
} from 'cesium';
import { formatCartesian3AsLv95 } from 'src/projection';
import { DRILL_PICK_LENGTH } from 'src/constants';
import NavToolsStore from 'src/store/navTools';
import { VoxelLayerController } from 'src/features/layer/controllers/layer-voxel.controller';
import { Id } from 'src/models/id.model';
import {
  getTranslationKeyForLayerAttributeName,
  VoxelLayer,
  VoxelLayerMappingType,
} from 'src/features/layer';

export class LayerInfoPickerForVoxels implements LayerInfoPicker {
  constructor(
    private readonly controller: VoxelLayerController,
    private readonly viewer: Viewer,
  ) {}

  get layerId(): Id<VoxelLayer> {
    return this.controller.layer.id;
  }

  async pick(pick: LayerPickData): Promise<LayerInfo[]> {
    if (
      !this.controller.layer.isVisible ||
      this.controller.layer.opacity === 0
    ) {
      return [];
    }
    const cell = this.viewer.scene.pickVoxel(
      pick.windowPosition,
      DRILL_PICK_LENGTH,
      DRILL_PICK_LENGTH,
    );
    if (cell === undefined || cell.primitive !== this.controller.primitive) {
      return [];
    }

    const { attributes, hiddenAttributes } = this.extractVoxelAttributes(cell);

    return [
      new LayerInfoForVoxels(this.viewer, {
        cell,
        attributes,
        hiddenAttributes,
        layerId: this.controller.layer.id,
        title: `layers:layers.${this.controller.layer.id}`,
      }),
    ];
  }

  destroy(): void {}

  private extractVoxelAttributes(cell: VoxelCell): {
    attributes: LayerInfoAttribute[];
    hiddenAttributes: LayerInfoAttribute[];
  } {
    const cellCenter = cell.orientedBoundingBox.center;
    const { layer } = this.controller;
    const { visible, hidden } = partitionPropertyNames(
      [...cell.getNames(), 'cell_center'],
      layer.orderOfProperties,
      { sortFallback: false },
    );
    const mapName = (propertyName: string): LayerInfoAttribute => {
      const keyLabels = getTranslationKeyForLayerAttributeName(
        layer,
        propertyName,
      );
      if (propertyName === 'cell_center') {
        return {
          key: keyLabels,
          value: formatCartesian3AsLv95(cellCenter).join(', '),
        };
      }

      const value = cell.getProperty(propertyName)[0] as number;

      const mapping = this.controller.layer.mappings.find(
        (mapping) => mapping.key === propertyName,
      );
      if (
        mapping !== undefined &&
        mapping.type === VoxelLayerMappingType.Item
      ) {
        const valueLabel = mapping.items.find(
          (it) => it.value === value,
        )?.label;
        if (valueLabel !== undefined) {
          return { key: keyLabels, value: valueLabel };
        }
      }

      const valueLabel =
        value === this.controller.layer.values.undefined
          ? getTranslationKeyForLayerAttributeName(
              this.controller.layer,
              'undefined',
            )
          : value;
      return { key: keyLabels, value: valueLabel };
    };
    return {
      attributes: visible.map(mapName),
      hiddenAttributes: hidden.map(mapName),
    };
  }
}

class LayerInfoForVoxels implements LayerInfo {
  public readonly layerId: Id<VoxelLayer>;
  public readonly title: string;
  public readonly attributes: LayerInfoAttribute[];
  public readonly hiddenAttributes: LayerInfoAttribute[];
  public readonly match = 'scene';

  private isSelected = false;

  private readonly cell: VoxelCell;

  constructor(
    private readonly viewer: Viewer,
    data: Pick<
      LayerInfo,
      'layerId' | 'title' | 'attributes' | 'hiddenAttributes'
    > & {
      cell: VoxelCell;
      layerId: Id<VoxelLayer>;
    },
  ) {
    this.cell = data.cell;
    this.layerId = data.layerId;
    this.title = data.title;
    this.attributes = data.attributes;
    this.hiddenAttributes = data.hiddenAttributes ?? [];
  }

  zoomToObject(): void {
    NavToolsStore.hideTargetPoint();
    const boundingSphere = BoundingSphere.fromOrientedBoundingBox(
      this.cell.orientedBoundingBox,
    );
    const zoomHeadingPitchRange = new HeadingPitchRange(
      0,
      CesiumMath.toRadians(-90.0),
      boundingSphere.radius * 3,
    );
    this.viewer.scene.camera.flyToBoundingSphere(boundingSphere, {
      duration: 0,
      offset: zoomHeadingPitchRange,
    });
  }

  select(): void {
    if (this.isSelected || this.cell.primitive.isDestroyed()) {
      return;
    }
    const { customShader } = this.cell.primitive;
    customShader.setUniform('u_selectedTile', this.cell.tileIndex);
    customShader.setUniform('u_selectedSample', this.cell.sampleIndex);
    this.isSelected = true;
  }

  deselect(): void {
    if (!this.isSelected) {
      return;
    }
    this.isSelected = false;
    if (this.cell.primitive.isDestroyed()) {
      return;
    }
    const { customShader } = this.cell.primitive;
    if (
      customShader.uniforms['u_selectedTile'].value !== this.cell.tileIndex ||
      customShader.uniforms['u_selectedSample'].value !== this.cell.sampleIndex
    ) {
      return;
    }
    customShader.setUniform('u_selectedTile', -1);
    customShader.setUniform('u_selectedSample', -1);
  }

  destroy(): void {
    this.deselect();
  }
}
