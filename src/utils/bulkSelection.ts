export interface SelectionState {
  count: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
}

export interface BulkDeleteResult {
  deletedIds: string[];
  failedIds: string[];
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; message: string }>;
}

/**
 * Toggles a single ID in a selection set without mutating the original set.
 */
export function toggleSelectionId(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

/**
 * Adds all visible IDs to the selection set, or clears them if all visible IDs are already selected.
 */
export function toggleSelectAllVisible(
  selected: Set<string>,
  visibleIds: readonly string[],
): Set<string> {
  if (visibleIds.length === 0) return new Set();
  const next = new Set(selected);
  const allSelected = visibleIds.every((id) => next.has(id));
  if (allSelected) {
    for (const id of visibleIds) {
      next.delete(id);
    }
  } else {
    for (const id of visibleIds) {
      next.add(id);
    }
  }
  return next;
}

/**
 * Selects only the provided visible IDs.
 */
export function selectAllIds(visibleIds: readonly string[]): Set<string> {
  return new Set(visibleIds);
}

/**
 * Returns an empty selection set.
 */
export function clearSelection(): Set<string> {
  return new Set();
}

/**
 * Removes IDs that are no longer present in the valid/available ID list.
 */
export function pruneSelection(
  selected: Set<string>,
  validIds: readonly string[],
): Set<string> {
  if (selected.size === 0) return selected;
  const validSet = new Set(validIds);
  let changed = false;
  const next = new Set<string>();
  for (const id of selected) {
    if (validSet.has(id)) {
      next.add(id);
    } else {
      changed = true;
    }
  }
  return changed ? next : selected;
}

/**
 * Computes summary selection flags relative to the currently visible rows.
 */
export function getSelectionState(
  selected: Set<string>,
  visibleIds: readonly string[],
): SelectionState {
  if (visibleIds.length === 0) {
    return { count: selected.size, allVisibleSelected: false, someVisibleSelected: false };
  }
  let visibleSelectedCount = 0;
  for (const id of visibleIds) {
    if (selected.has(id)) visibleSelectedCount += 1;
  }
  return {
    count: selected.size,
    allVisibleSelected: visibleSelectedCount === visibleIds.length,
    someVisibleSelected: visibleSelectedCount > 0 && visibleSelectedCount < visibleIds.length,
  };
}

/**
 * Returns only the selected IDs that are also present in the visible list, preserving visible order.
 */
export function getSelectedVisibleIds(
  selected: Set<string>,
  visibleIds: readonly string[],
): string[] {
  return visibleIds.filter((id) => selected.has(id));
}

/**
 * Runs a single-item delete callback safely across many IDs and summarizes successes/failures.
 * Sequential execution avoids overwhelming Firestore write streams or triggering race conditions.
 */
export async function runBulkDelete(
  ids: readonly string[],
  deleteOne: (id: string) => Promise<void> | void,
): Promise<BulkDeleteResult> {
  const uniqueIds = Array.from(new Set(ids));
  const deletedIds: string[] = [];
  const failedIds: string[] = [];
  const errors: Array<{ id: string; message: string }> = [];

  for (const id of uniqueIds) {
    try {
      await deleteOne(id);
      deletedIds.push(id);
    } catch (err) {
      failedIds.push(id);
      errors.push({
        id,
        message: err instanceof Error ? err.message : 'Unable to delete item.',
      });
    }
  }

  return {
    deletedIds,
    failedIds,
    succeeded: deletedIds.length,
    failed: failedIds.length,
    errors,
  };
}
