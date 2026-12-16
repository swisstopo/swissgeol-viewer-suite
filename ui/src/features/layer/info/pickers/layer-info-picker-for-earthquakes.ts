import { EarthquakesLayer } from 'src/features/layer';
import { LayerInfoDrillPicker } from 'src/features/layer/info/pickers/layer-drill-picker';

const DEFAULT_EARTHQUAKE_ORDER_OF_PROPERTIES = [
  'Time',
  'Magnitude',
  'Depthkm',
  'EventLocationName',
  'Latitude',
  'Longitude',
  'Details',
];

export class LayerInfoPickerForEarthquakes extends LayerInfoDrillPicker<EarthquakesLayer> {
  get orderOfProperties(): string[] {
    return this.layer.orderOfProperties?.length
      ? this.layer.orderOfProperties
      : DEFAULT_EARTHQUAKE_ORDER_OF_PROPERTIES;
  }
}
