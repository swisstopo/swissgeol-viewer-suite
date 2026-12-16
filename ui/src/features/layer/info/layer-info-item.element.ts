import { customElement, property, state } from 'lit/decorators.js';
import { CoreElement } from 'src/features/core';
import { css, html, nothing, PropertyValues, TemplateResult } from 'lit';
import {
  isLayerInfoLexicTerm,
  isLayerInfoUrl,
  LayerInfo,
  LayerInfoAttribute,
  LayerInfoAttributeValue,
  LayerInfoValue,
} from 'src/features/layer/info/layer-info.model';
import i18next from 'i18next';
import { repeat } from 'lit/directives/repeat.js';
import { applyTypography } from 'src/styles/theme';
import { TranslationKey } from 'src/models/translation-key.model';
import { consume } from '@lit/context';
import {
  getTranslationKeyForLayerAttributeName,
  Layer,
  LayerService,
} from 'src/features/layer';
import { isLexicTermUrl } from 'src/features/lexic/lexic-url';
import { getDebugLayerAttributesParam } from 'src/permalink';

const numberFormat = new Intl.NumberFormat('de-CH', {
  maximumFractionDigits: 20,
});

const ungroupedNumberFormat = new Intl.NumberFormat('de-CH', {
  maximumFractionDigits: 20,
  useGrouping: false,
});

const UNGROUPED_NUMBER_KEY_PATTERN = /(?:^|_)(?:id|year|version)$/i;
const CAMEL_CASE_UNGROUPED_KEY_PATTERN = /[a-z](?:Id|Year|Version)$/;

const ATTRIBUTE_TRANSLATION_PREFIX = 'layers:properties.';

/**
 * Returns the attribute's raw key as used in `order_of_properties`.
 * Translation keys are reduced to their most generic variant (`layers:properties.<key>`).
 */
const getRawAttributeKey = (key: string | TranslationKey): string => {
  const raw = Array.isArray(key) ? (key[key.length - 1] ?? '') : key;
  return raw.startsWith(ATTRIBUTE_TRANSLATION_PREFIX)
    ? raw.slice(ATTRIBUTE_TRANSLATION_PREFIX.length)
    : raw;
};

const shouldDisableNumberGrouping = (key: string | TranslationKey): boolean => {
  const raw = Array.isArray(key) ? (key[key.length - 1] ?? '') : key;
  const withoutNs = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw;
  const lastDot = withoutNs.lastIndexOf('.');
  const name = lastDot === -1 ? withoutNs : withoutNs.slice(lastDot + 1);
  return (
    UNGROUPED_NUMBER_KEY_PATTERN.test(name) ||
    CAMEL_CASE_UNGROUPED_KEY_PATTERN.test(name)
  );
};

@customElement('ngm-layer-info-item')
export class LayerInfoItem extends CoreElement {
  @property({ type: Object })
  accessor info!: LayerInfo;

  @property({ attribute: false })
  accessor featureAttributes: readonly LayerInfoAttribute[] | undefined;

  @property({ attribute: false })
  accessor hiddenAttributes: readonly LayerInfoAttribute[] | undefined;

  @state()
  accessor layer!: Layer;

  @state()
  private accessor isHiddenExpanded = false;

  private dragAnchorX: number | null = null;

  @consume({ context: LayerService.context() })
  accessor layerService!: LayerService;

  connectedCallback(): void {
    super.connectedCallback();

    this.register(
      this.layerService.layer$(this.info.layerId).subscribe((layer) => {
        this.layer = layer;
      }),
    );

    document.addEventListener('mouseup', this.stopResizing);
    this.register(() =>
      document.removeEventListener('mouseup', this.stopResizing),
    );

    document.addEventListener('mousemove', this.drag);
    this.register(() => document.removeEventListener('mousemove', this.drag));
  }

  willUpdate(changedProperties: PropertyValues<this>): void {
    super.willUpdate(changedProperties);
    if (changedProperties.has('info')) {
      this.isHiddenExpanded = false;
    }
  }

  private readonly zoomToObject = (): void => {
    this.info.zoomToObject();
  };

  private readonly toggleHiddenAttributes = (): void => {
    this.isHiddenExpanded = !this.isHiddenExpanded;
  };

  private readonly startResizing = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    const baseOffsetPx = this.style.getPropertyValue('--divider-offset');
    const baseOffset =
      baseOffsetPx.length === 0 ? 0 : parseInt(baseOffsetPx.slice(0, -2));
    this.dragAnchorX = event.clientX + baseOffset;
  };

  private readonly stopResizing = () => {
    this.dragAnchorX = null;
  };

  private readonly drag = (event: MouseEvent) => {
    if (this.dragAnchorX === null) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const offset = this.dragAnchorX - event.clientX;
    this.style.setProperty('--divider-offset', `${offset}px`);
  };

  private formatValue(
    value: LayerInfoValue,
    key: string | TranslationKey,
  ): string | TemplateResult {
    if (typeof value === 'number') {
      return shouldDisableNumberGrouping(key)
        ? ungroupedNumberFormat.format(value)
        : numberFormat.format(value);
    }
    if (typeof value === 'string' || Array.isArray(value)) {
      return translate(value);
    }
    return value;
  }

  private makeCustomAttributes(): LayerInfoAttribute[] {
    return Object.entries(this.layer.customProperties).map(([key, value]) => ({
      key: getTranslationKeyForLayerAttributeName(this.layer, key),
      value,
    }));
  }

  private hasLexicService(layer: Layer): boolean {
    return 'service' in layer && layer.service === 'lexic';
  }

  private normalizeAttributeValue(
    value: LayerInfoAttributeValue,
  ): LayerInfoAttributeValue {
    if (typeof value === 'string') {
      if (isLexicTermUrl(value)) {
        return { type: 'lexic-term', termUrl: value };
      }
      if (value.startsWith('https://') || value.startsWith('http://')) {
        return { url: value };
      }
    }
    return value;
  }

  private isLinkedAttribute(attribute: LayerInfoAttribute): boolean {
    const normalized = this.normalizeAttributeValue(attribute.value);
    return isLayerInfoUrl(normalized) || isLayerInfoLexicTerm(normalized);
  }

  readonly render = () => {
    const attributes = [
      ...(this.featureAttributes ?? this.info.attributes),
      ...this.makeCustomAttributes(),
    ];
    const isDebug = getDebugLayerAttributesParam();
    const rawHiddenAttributes = isDebug
      ? (this.hiddenAttributes ?? this.info.hiddenAttributes ?? [])
      : [];
    const isLexic = this.hasLexicService(this.layer);
    const visibleAttributes = isLexic
      ? attributes.filter((attribute) => this.isLinkedAttribute(attribute))
      : attributes;
    const visibleHiddenAttributes = isLexic
      ? rawHiddenAttributes.filter((attribute) =>
          this.isLinkedAttribute(attribute),
        )
      : rawHiddenAttributes;

    return html`
      <div class="content">
        <sgc-button color="secondary" @click="${this.zoomToObject}">
          ${i18next.t('layers:info_window.zoom_to_object')}
          <ngm-core-icon icon="zoomPlus"></ngm-core-icon>
        </sgc-button>
        ${
          visibleAttributes.length > 0
            ? this.renderAttributeTable(visibleAttributes, isDebug)
            : nothing
        }
        ${
          visibleHiddenAttributes.length > 0
            ? html`
                <div class="hidden-attributes">
                  <button
                    type="button"
                    class="hidden-attributes-toggle"
                    aria-expanded=${this.isHiddenExpanded}
                    @click=${this.toggleHiddenAttributes}
                  >
                    <span>
                      ${i18next.t('layers:info_window.hidden_properties', {
                        count: visibleHiddenAttributes.length,
                      })}
                    </span>
                    <sgc-icon name="chevronDown" aria-hidden="true"></sgc-icon>
                  </button>
                  ${
                    this.isHiddenExpanded
                      ? this.renderAttributeTable(
                          visibleHiddenAttributes,
                          isDebug,
                        )
                      : nothing
                  }
                </div>
              `
            : nothing
        }
      </div>
    `;
  };

  private renderAttributeTable(
    attributes: readonly LayerInfoAttribute[],
    isDebug: boolean,
  ) {
    return html`
      <div class="attributes ${isDebug ? 'is-debug' : ''}">
        <ul class="attribute-names">
          ${repeat(
            attributes,
            (it, index) => `${index}-${String(it.key)}`,
            (it) => {
              const translatedKey = translate(it.key);
              const rawKey = isDebug ? getRawAttributeKey(it.key) : null;
              if (rawKey === null || rawKey === translatedKey) {
                return html` <li title="${translatedKey}">
                  ${translatedKey}
                </li>`;
              }
              return html` <li title="${translatedKey} (${rawKey})">
                <span class="label">${translatedKey}</span>
                <span class="raw-key">${rawKey}</span>
              </li>`;
            },
          )}
        </ul>
        <div class="divider" @mousedown="${this.startResizing}"></div>
        <ul class="attribute-values">
          ${repeat(
            attributes,
            (it, index) => `${index}-${String(it.key)}`,
            (it) => {
              const value = this.normalizeAttributeValue(it.value);
              if (isLayerInfoLexicTerm(value)) {
                return html`
                  <li>
                    <ngm-lexic-term-link
                      .termUrl=${value.termUrl}
                    ></ngm-lexic-term-link>
                  </li>
                `;
              }
              if (isLayerInfoUrl(value)) {
                return html`
                  <li>
                    <a
                      href="${value.url}"
                      title="${value.url}"
                      rel="external noopener nofollow"
                      target="_blank"
                      >${value.name ?? value.url}</a
                    >
                  </li>
                `;
              }
              const formatted = this.formatValue(value, it.key);
              return html` <li title="${formatted}">${formatted}</li>`;
            },
          )}
        </ul>
      </div>
    `;
  }

  static readonly styles = css`
    :host,
    :host * {
      box-sizing: border-box;
    }

    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    /* content */

    .content {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-inline: 12px;
    }

    /* attributes */

    .attributes {
      position: relative;
      display: grid;

      --divider-padding: 40px;

      grid-template-columns:
        clamp(
          var(--divider-padding),
          calc(50% - var(--divider-offset, 0px)),
          calc(100% - var(--divider-padding))
        )
        clamp(
          var(--divider-padding),
          calc(50% + var(--divider-offset, 0px)),
          calc(100% - var(--divider-padding))
        );
    }

    .attributes > .divider {
      position: absolute;
      cursor: col-resize;
      width: 10px;
      height: 100%;

      left: clamp(
        var(--divider-padding),
        calc(50% - 5px - var(--divider-offset, 0px)),
        calc(100% - var(--divider-padding))
      );

      &::before {
        position: absolute;
        content: ' ';
        display: block;
        width: 1px;
        height: 100%;

        left: 0;
        right: 0;
        margin-inline: auto;

        background-color: #337083;
      }
    }

    .attributes > ul {
      display: block;
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .attributes > ul > li {
      display: flex;
      align-items: center;
      padding: 12px 0;
      min-height: 44px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      max-width: 100%;

      &:not(:last-child) {
        border-bottom: 1px solid var(--sgc-color-border--default);
      }
    }

    .attributes > ul.attribute-names {
      ${applyTypography('body-2-bold')}
    }

    .attributes > ul.attribute-values {
      ${applyTypography('body-2')}
    }

    .attributes > ul.attribute-values > li {
      padding-left: 16px;
    }

    /* In debug mode, all rows get the same height so names and values stay aligned. */
    .attributes.is-debug > ul > li {
      min-height: 56px;
    }

    .attributes.is-debug > ul.attribute-names > li {
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      padding: 6px 0;
    }

    .attributes.is-debug .label,
    .attributes.is-debug .raw-key {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .attributes .raw-key {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: normal;
      color: var(--sgc-color-text--disabled, #6b7280);
      user-select: all;
    }

    .hidden-attributes {
      border-top: 1px solid var(--sgc-color-border--default);
      padding-top: 8px;
    }

    .hidden-attributes-toggle {
      width: 100%;
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border: 0;
      border-radius: 4px;
      color: var(--sgc-color-primary);
      background: transparent;
      cursor: pointer;
      text-align: start;
      ${applyTypography('body-2-bold')}

      &:hover,
      &[aria-expanded='true'] {
        background-color: var(--sgc-color-bg--grey);
      }

      &:focus-visible {
        outline: 2px solid var(--sgc-color-primary);
        outline-offset: -2px;
      }

      &[aria-expanded='true'] sgc-icon {
        transform: rotate(180deg);
      }
    }
  `;
}

const translate = (key: string | TranslationKey) => {
  const keys = Array.isArray(key) ? [...key].reverse() : [key];
  return keys.reduce((prev, key) => {
    if (/^\w+:/.test(key)) {
      // Translation keys with spaces can't be translated with the `ns:key` syntax.
      // Do support them, we split the namespace from the key and pass it in the options object.
      const [ns, actualKey] = key.split(':', 2);
      return i18next.t(actualKey, { ns, defaultValue: prev });
    }
    return i18next.t(key, { defaultValue: prev });
  }, keys[0]);
};
