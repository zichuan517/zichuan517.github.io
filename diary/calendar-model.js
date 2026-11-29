(function (root) {
  'use strict';

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const pad = value => String(value).padStart(2, '0');

  function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= lengths[month - 1];
  }

  function validMonth(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value) || !isValidDate(value + '-01')) {
      throw new RangeError('Expected a month between 0001-01 and 9999-12.');
    }
    return value.split('-').map(Number);
  }

  function monthKey(date) {
    return String(date.getFullYear()).padStart(4, '0') + '-' + pad(date.getMonth() + 1);
  }

  function shiftMonth(value, offset) {
    const [year, month] = validMonth(value);
    if (!Number.isInteger(offset)) throw new RangeError('Month offset must be an integer.');
    const index = (year - 1) * 12 + month - 1 + offset;
    if (index < 0 || index >= 9999 * 12) throw new RangeError('Month is outside the supported range.');
    return String(Math.floor(index / 12) + 1).padStart(4, '0') + '-' + pad(index % 12 + 1);
  }

  function getMonthDays(value) {
    validMonth(value);
    const first = new Date(value + '-01T12:00:00Z');
    const offset = (first.getUTCDay() + 6) % 7;
    const days = Array(42).fill(null);
    for (let day = 1; day <= 31; day++) {
      const date = value + '-' + pad(day);
      if (!isValidDate(date)) break;
      days[offset + day - 1] = { date, day };
    }
    return days;
  }

  function formatDate(value) {
    if (!isValidDate(value)) throw new RangeError('Invalid diary date: ' + value);
    const [year, month, day] = value.split('-').map(Number);
    return months[month - 1] + ' ' + day + ', ' + year;
  }

  const api = Object.freeze({ isValidDate, monthKey, shiftMonth, getMonthDays, formatDate });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DiaryCalendar = api;
})(globalThis);
