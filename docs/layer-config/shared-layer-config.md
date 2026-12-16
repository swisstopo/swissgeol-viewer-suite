# Shared Layer Configs

The following is an overview of the properties that are available to all layer configurations,
independent of their layer type.

```json5
{
  // The layer's type.
  // This defines the layer's format, as well as additional configuration properties.
  //
  // @type 'Wmts' | 'Tiles3d' | 'Voxel' | 'Tiff' | 'Earthquakes'
  // @required
  type: '{required}',

  // The layer's id.
  // This must be unique across all configured layer.
  //
  // @type string
  // @required
  id: 'the-layer-id',

  // A value from 0 to 1 that defines the layer's default opacity.
  // Can be set to `Disabled` to fix the layer at an opacity of 1.
  //
  // @type 0..1 | 'Disabled'
  // @default 1
  opacity: 1,

  // The id of the layer on https://geocat.ch, if available.
  // If left out, then the layer will not link to geocat.
  //
  // @type string | null
  // @default null
  geocat_id: null,

  // The url at which the layer (or a representation of it) can be downloaded.
  // If left out, no such download will be available.
  //
  // @type string | { de: string, en: string, fr: string, it: string } | null
  // @default null
  download_url: null,

  // Configuration for the layer's info box.
  //
  // Two modes are supported:
  // - `api3.geo.admin.ch`: The legend is fetched as HTML from api3.geo.admin.ch via the layer's id.
  // - `custom`: Displays translated info text (key: `layers:infoBox.{layerId}`),
  //   an optional URL, and optional `information` entries.
  //   `information` is an ordered array of `{ label_key, value }` entries.
  //   The information `value` can be:
  //   - a plain string.
  //   - a `{ key, url }` object, rendered as a link whose label is translated from `key`. The url can be:
  //      - a URL string (starting with `http://` or `https://`)
  //      - a plain string used as a translation key to resolve a localized url.
  //
  // If left out, no info box will be available for the layer.
  //
  // @type { source: 'api3.geo.admin.ch' } | { source: 'custom', legend_url?: string, information?: Array<{ label_key: string, value: string | { key: string, url: string } }> } | null
  // @default null
  info_box: null,

  // A JSON object containing custom properties.
  // These properties are appended to the layer's normal properties when picking.
  //
  // @type { [key: string]: string }
  // @default null
  custom_properties: {},

  // The properties to display in the object info when picking this layer, in the given order.
  // When omitted or empty, all properties are displayed in default order.
  // When non-empty, only the listed properties are displayed in the given order
  // (raw keys and remaining properties can be inspected via the `?debugLayerAttributes` debug URL parameter).
  // Can also be a string referencing a shared top-level `order_of_properties` entry.
  //
  // For geo.admin WMTS layers, setting this switches the object info from geo.admin's
  // translated popup to the raw feature properties. Labels are then translated via
  // `layers:properties.<layer_id>.<property>` in `ui/locales/layers/*`. Language-specific
  // fields (e.g. `genese_de`, `genese_fr`) are merged into one property (`genese`).
  //
  // @type string[] | string
  // @default []
  order_of_properties: [],

  // A JSON object defining who has access to this layer.
  // If left out, the layer is publicly available.
  //
  // @default null
  access: {
    // A list of cognito groups.
    // Access is granted if the current user belongs to at least one of these groups.
    // If empty, no group is required.
    //
    // @type string[]
    // @default []
    groups: [],

    // A list of environment names.
    // Access is granted if the app is running within one of these environments.
    // If empty, the layer is shown an all environments.
    //
    // @type Array<'local' | 'dev' | 'int' | 'prod'>
    // @default []
    env: [],
  },
}
```
