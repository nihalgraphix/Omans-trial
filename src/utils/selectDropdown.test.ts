import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {
  computeDropdownPlacement,
  findNextEnabledIndex,
  findTypeaheadMatch,
  parseSelectChildren,
} from './selectDropdown';

test('selectDropdown utilities', async (t) => {
  await t.test('parses flat, conditional, and grouped <option> children', () => {
    const tree = [
      React.createElement('option', { key: '1', value: 'default' }, 'Default Order'),
      false,
      React.createElement(
        'optgroup',
        { key: 'g', label: 'Prices' },
        React.createElement('option', { key: '2', value: 'asc' }, 'Low to High'),
        React.createElement('option', { key: '3', value: 'desc', disabled: true }, 'High to Low')
      ),
      React.createElement('option', { key: '4' }, 'Newest'),
    ];

    const parsed = parseSelectChildren(tree);
    assert.deepEqual(parsed, [
      { value: 'default', label: 'Default Order', disabled: false },
      { value: 'asc', label: 'Low to High', disabled: false, group: 'Prices' },
      { value: 'desc', label: 'High to Low', disabled: true, group: 'Prices' },
      { value: 'newest'.replace('n', 'N'), label: 'Newest', disabled: false },
    ]);
  });

  await t.test('opens downward when space is ample and clamps right edge', () => {
    const placement = computeDropdownPlacement({
      anchorTop: 120,
      anchorBottom: 162,
      anchorLeft: 1320,
      anchorWidth: 160,
      viewportWidth: 1440,
      viewportHeight: 900,
      estimatedHeight: 220,
    });
    assert.equal(placement.side, 'bottom');
    assert.equal(placement.top, 168);
    assert.equal(placement.left, 1270);
    assert.equal(placement.transformOrigin, 'top center');
  });

  await t.test('flips upward when near bottom of viewport', () => {
    const placement = computeDropdownPlacement({
      anchorTop: 760,
      anchorBottom: 802,
      anchorLeft: 40,
      anchorWidth: 200,
      viewportWidth: 1440,
      viewportHeight: 840,
      estimatedHeight: 260,
    });
    assert.equal(placement.side, 'top');
    assert.equal(placement.top, 754);
    assert.equal(placement.transformOrigin, 'bottom center');
  });

  await t.test('skips disabled options on keyboard step navigation', () => {
    const opts = [
      { disabled: false },
      { disabled: true },
      { disabled: false },
      { disabled: true },
    ];
    assert.equal(findNextEnabledIndex(opts, 0, 1), 2);
    assert.equal(findNextEnabledIndex(opts, 2, 1), 0);
    assert.equal(findNextEnabledIndex(opts, 0, -1), 2);
  });

  await t.test('matches first enabled option by case-insensitive typeahead prefix', () => {
    const opts = [
      { label: 'Default Order', disabled: false },
      { label: 'Price: Low', disabled: true },
      { label: 'Price: High', disabled: false },
      { label: 'Highest Stock', disabled: false },
    ];
    assert.equal(findTypeaheadMatch(opts, 'pri'), 2);
    assert.equal(findTypeaheadMatch(opts, 'high'), 3);
    assert.equal(findTypeaheadMatch(opts, 'zzz'), -1);
  });
});
