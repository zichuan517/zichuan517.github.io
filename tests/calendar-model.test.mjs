import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const calendar = require('../diary/calendar-model.js');

test('rejects impossible dates while accepting leap days and nonconsecutive dates', () => {
  for (const date of ['2024-02-29', '2000-02-29', '2026-01-03', '2026-11-29']) {
    assert.equal(calendar.isValidDate(date), true, date);
  }
  for (const date of ['2025-02-29', '1900-02-29', '2026-04-31', '0000-01-01', '2026-1-1', '../2026-01-01']) {
    assert.equal(calendar.isValidDate(date), false, date);
  }
});

test('moves months across years and stops at supported year boundaries', () => {
  assert.equal(calendar.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(calendar.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(calendar.shiftMonth('2026-11', -25), '2024-10');
  assert.throws(() => calendar.shiftMonth('0001-01', -1), RangeError);
  assert.throws(() => calendar.shiftMonth('9999-12', 1), RangeError);
});

test('lays out real weekdays Monday first and includes leap day exactly once', () => {
  const february = calendar.getMonthDays('2024-02');
  assert.deepEqual(february.slice(0, 4), [null, null, null, { date: '2024-02-01', day: 1 }]);
  assert.deepEqual(february[31], { date: '2024-02-29', day: 29 });
  assert.equal(february.filter(Boolean).length, 29);
  assert.equal(february.length % 7, 0);
  const november = calendar.getMonthDays('2026-11');
  assert.deepEqual(november[6], { date: '2026-11-01', day: 1 });
  assert.deepEqual(november[35], { date: '2026-11-30', day: 30 });
  assert.equal(november.filter(Boolean).length, 30);
});

test('formats date-only text without converting it into the previous local day', () => {
  assert.equal(calendar.formatDate('2026-11-29'), 'November 29, 2026');
  assert.equal(calendar.formatDate('2024-02-29'), 'February 29, 2024');
  assert.equal(calendar.monthKey(new Date(2026, 10, 29, 23, 30)), '2026-11');
});
