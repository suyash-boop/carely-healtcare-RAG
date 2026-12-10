import { useId } from 'react';

/**
 * A unique, SVG-safe id prefix for gradients, patterns and clip paths, so two copies of the
 * same icon on one screen don't share (and overwrite) each other's definitions.
 */
export function useSvgId(prefix: string): string {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}
