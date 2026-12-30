import React from 'react';

export interface ParsedSelectOption {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

export interface DropdownPlacementInput {
  anchorTop: number;
  anchorBottom: number;
  anchorLeft: number;
  anchorWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  estimatedHeight: number;
  minWidth?: number;
  edgePadding?: number;
  gap?: number;
}

export interface DropdownPlacement {
  side: 'bottom' | 'top';
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  transformOrigin: string;
}

/**
 * Extracts plain text from simple ReactNode option labels.
 */
function nodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return nodeText(props.children);
  }
  return '';
}

/**
 * Parses standard JSX <option> and <optgroup> children into flat option records
 * while preserving group headers and ignoring falsy conditional children.
 */
export function parseSelectChildren(
  children: React.ReactNode,
  currentGroup?: string
): ParsedSelectOption[] {
  const result: ParsedSelectOption[] = [];

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;

    if (child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode };
      result.push(...parseSelectChildren(props.children, currentGroup));
      return;
    }

    if (child.type === 'optgroup') {
      const props = child.props as { label?: string; disabled?: boolean; children?: React.ReactNode };
      const groupLabel = typeof props.label === 'string' ? props.label : undefined;
      const groupOptions = parseSelectChildren(props.children, groupLabel);
      if (props.disabled) {
        result.push(...groupOptions.map((opt) => ({ ...opt, disabled: true })));
      } else {
        result.push(...groupOptions);
      }
      return;
    }

    if (child.type === 'option') {
      const props = child.props as {
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const label = nodeText(props.children);
      const rawValue =
        props.value !== undefined
          ? Array.isArray(props.value)
            ? String(props.value[0] ?? '')
            : String(props.value)
          : label;

      result.push({
        value: rawValue,
        label: label || rawValue,
        disabled: Boolean(props.disabled),
        ...(currentGroup ? { group: currentGroup } : {}),
      });
    }
  });

  return result;
}

/**
 * Computes viewport-safe floating dropdown menu coordinates and flips upward
 * when insufficient space exists below the trigger.
 */
export function computeDropdownPlacement(input: DropdownPlacementInput): DropdownPlacement {
  const edgePadding = input.edgePadding ?? 10;
  const gap = input.gap ?? 6;
  const minWidth = input.minWidth ?? 160;
  const maxAllowedHeight = 320;
  const minFlipThreshold = 176;

  const availableBelow = Math.max(0, input.viewportHeight - input.anchorBottom - edgePadding - gap);
  const availableAbove = Math.max(0, input.anchorTop - edgePadding - gap);

  const openUpward =
    availableBelow < Math.min(input.estimatedHeight, minFlipThreshold) &&
    availableAbove > availableBelow;

  const side: 'bottom' | 'top' = openUpward ? 'top' : 'bottom';
  const spaceForMenu = side === 'top' ? availableAbove : availableBelow;
  const maxHeight = Math.max(120, Math.min(maxAllowedHeight, Math.floor(spaceForMenu || maxAllowedHeight)));

  const maxViewportWidth = Math.max(120, input.viewportWidth - edgePadding * 2);
  const width = Math.min(Math.max(Math.round(input.anchorWidth), minWidth), maxViewportWidth);

  const rawLeft = Math.round(input.anchorLeft);
  const maxLeft = Math.max(edgePadding, input.viewportWidth - width - edgePadding);
  const left = Math.min(Math.max(rawLeft, edgePadding), maxLeft);

  const top =
    side === 'bottom'
      ? Math.round(input.anchorBottom + gap)
      : Math.max(edgePadding, Math.round(input.anchorTop - gap));

  return {
    side,
    top,
    left,
    width,
    maxHeight,
    transformOrigin: side === 'bottom' ? 'top center' : 'bottom center',
  };
}

/**
 * Finds the next enabled option index moving forward (+1) or backward (-1), wrapping cleanly.
 */
export function findNextEnabledIndex(
  options: Pick<ParsedSelectOption, 'disabled'>[],
  startIndex: number,
  step: 1 | -1
): number {
  if (options.length === 0) return -1;
  let idx = startIndex;
  for (let i = 0; i < options.length; i += 1) {
    idx = (idx + step + options.length) % options.length;
    if (!options[idx].disabled) return idx;
  }
  return -1;
}

/**
 * Finds the first enabled option whose label starts with the typed query (case-insensitive).
 */
export function findTypeaheadMatch(
  options: Pick<ParsedSelectOption, 'label' | 'disabled'>[],
  query: string
): number {
  const clean = query.trim().toLowerCase();
  if (!clean) return -1;
  return options.findIndex(
    (opt) => !opt.disabled && opt.label.trim().toLowerCase().startsWith(clean)
  );
}
