export interface PartitionedPropertyNames {
  visible: string[];
  hidden: string[];
}

const sortAlphabetically = (names: readonly string[]): string[] =>
  [...names].sort((left, right) => {
    const titleLeft = left.toLowerCase();
    const titleRight = right.toLowerCase();
    if (titleLeft === titleRight) {
      return 0;
    }
    return titleLeft > titleRight ? 1 : -1;
  });

/**
 * Splits and orders property names according to `orderOfProperties`.
 *
 * - When `orderOfProperties` is non-empty:
 *   - `visible` contains only the property names listed in `orderOfProperties`
 *     that exist in `propertyNames`, in the exact configured order (deduplicated).
 *   - `hidden` contains all remaining property names not included in `visible`.
 * - When `orderOfProperties` is empty:
 *   - `visible` contains all `propertyNames`.
 *   - `hidden` is empty.
 *
 * When `sortFallback` is `true` (default), unordered lists (`visible` when
 * `orderOfProperties` is empty, and `hidden`) are sorted case-insensitively
 * alphabetically; otherwise their original order is preserved.
 */
export const partitionPropertyNames = (
  propertyNames: readonly string[],
  orderOfProperties: readonly string[] = [],
  { sortFallback = true }: { sortFallback?: boolean } = {},
): PartitionedPropertyNames => {
  if (orderOfProperties.length > 0) {
    const available = new Set(propertyNames);
    const seen = new Set<string>();
    const visible: string[] = [];
    for (const prop of orderOfProperties) {
      if (available.has(prop) && !seen.has(prop)) {
        seen.add(prop);
        visible.push(prop);
      }
    }
    const remaining = propertyNames.filter((prop) => !seen.has(prop));
    const hidden = sortFallback ? sortAlphabetically(remaining) : remaining;
    return { visible, hidden };
  }

  return {
    visible: sortFallback
      ? sortAlphabetically(propertyNames)
      : [...propertyNames],
    hidden: [],
  };
};
