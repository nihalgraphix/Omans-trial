import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSelection,
  getSelectedVisibleIds,
  getSelectionState,
  pruneSelection,
  runBulkDelete,
  selectAllIds,
  toggleSelectAllVisible,
  toggleSelectionId,
} from './bulkSelection.ts';

test('toggleSelectionId adds and removes IDs without mutating original set', () => {
  const base = new Set(['a']);
  const added = toggleSelectionId(base, 'b');
  assert.deepEqual(Array.from(base), ['a']);
  assert.deepEqual(Array.from(added).sort(), ['a', 'b']);

  const removed = toggleSelectionId(added, 'a');
  assert.deepEqual(Array.from(removed), ['b']);
});

test('toggleSelectAllVisible selects all visible IDs and deselects them when already full', () => {
  const visible = ['1', '2', '3'];
  const selected = new Set(['1', 'outside']);

  const all = toggleSelectAllVisible(selected, visible);
  assert.deepEqual(Array.from(all).sort(), ['1', '2', '3', 'outside']);

  const clearedVisible = toggleSelectAllVisible(all, visible);
  assert.deepEqual(Array.from(clearedVisible), ['outside']);
});

test('toggleSelectAllVisible handles empty visible list safely', () => {
  const result = toggleSelectAllVisible(new Set(['a']), []);
  assert.equal(result.size, 0);
});

test('selectAllIds and clearSelection return expected sets', () => {
  assert.deepEqual(Array.from(selectAllIds(['x', 'y'])), ['x', 'y']);
  assert.equal(clearSelection().size, 0);
});

test('pruneSelection drops stale IDs and preserves reference when unchanged', () => {
  const initial = new Set(['a', 'b']);
  const unchanged = pruneSelection(initial, ['a', 'b', 'c']);
  assert.equal(unchanged, initial);

  const pruned = pruneSelection(initial, ['b', 'c']);
  assert.deepEqual(Array.from(pruned), ['b']);
});

test('getSelectionState reports count, allVisibleSelected, and someVisibleSelected', () => {
  const visible = ['a', 'b', 'c'];
  assert.deepEqual(getSelectionState(new Set(), visible), {
    count: 0,
    allVisibleSelected: false,
    someVisibleSelected: false,
  });
  assert.deepEqual(getSelectionState(new Set(['a']), visible), {
    count: 1,
    allVisibleSelected: false,
    someVisibleSelected: true,
  });
  assert.deepEqual(getSelectionState(new Set(['a', 'b', 'c', 'd']), visible), {
    count: 4,
    allVisibleSelected: true,
    someVisibleSelected: false,
  });
});

test('getSelectedVisibleIds preserves visible ordering and excludes hidden IDs', () => {
  const ordered = getSelectedVisibleIds(new Set(['c', 'hidden', 'a']), ['a', 'b', 'c']);
  assert.deepEqual(ordered, ['a', 'c']);
});

test('runBulkDelete deduplicates IDs, continues past failures, and reports errors', async () => {
  const seen: string[] = [];
  const result = await runBulkDelete(['1', '2', '1', '3'], async (id) => {
    seen.push(id);
    if (id === '2') {
      throw new Error('Permission denied');
    }
  });

  assert.deepEqual(seen, ['1', '2', '3']);
  assert.deepEqual(result.deletedIds, ['1', '3']);
  assert.deepEqual(result.failedIds, ['2']);
  assert.equal(result.succeeded, 2);
  assert.equal(result.failed, 1);
  assert.equal(result.errors[0]?.message, 'Permission denied');
});
