import { CallbackProperty, Color, JulianDate, Property } from 'cesium';
import { OBJECT_HIGHLIGHT_COLOR } from 'src/constants';

export class HighlightBillboardColorProperty extends CallbackProperty {
  constructor(private unhighlightedColor: Property | undefined) {
    super(
      (time, result) => this.getHighlightColor(time, result),
      unhighlightedColor?.isConstant ?? true,
    );
  }

  get baseColor(): Property | undefined {
    return this.unhighlightedColor;
  }

  setBaseColor(color: Property): void {
    this.unhighlightedColor = color;
    this.setCallback(
      (time, result) => this.getHighlightColor(time, result),
      color.isConstant,
    );
  }

  private getHighlightColor(
    time: JulianDate | undefined,
    result?: Color,
  ): Color {
    return OBJECT_HIGHLIGHT_COLOR.withAlpha(
      this.unhighlightedColor?.getValue(time)?.alpha ?? 1,
      result,
    );
  }
}
