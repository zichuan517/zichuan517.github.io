(function () {
  'use strict';

  const calendar = globalThis.DiaryCalendar;
  const entries = new Map((globalThis.DIARY_ENTRIES || []).map(entry => [entry.date, entry]));
  const heading = document.getElementById('month-heading');
  const tbody = document.getElementById('calendar-days');
  const previous = document.getElementById('previous-month');
  const next = document.getElementById('next-month');
  const surface = document.querySelector('.calendar-surface');
  let displayedMonth;
  const reader = globalThis.DiaryReader.mount({ hasEntry: date => entries.has(date), onNavigate: navigateUrl });

  function currentDate() {
    const now = new Date();
    return calendar.monthKey(now) + '-' + String(now.getDate()).padStart(2, '0');
  }

  function readMonth() {
    const requested = new URL(location.href).searchParams.get('month');
    return requested && calendar.isValidDate(requested + '-01')
      ? requested : calendar.monthKey(new Date());
  }

  function renderMonth(month) {
    displayedMonth = month;
    const label = calendar.formatDate(month + '-01').replace(' 1,', '');
    heading.textContent = label;
    previous.disabled = month === '0001-01';
    next.disabled = month === '9999-12';
    const today = currentDate();
    const rows = document.createDocumentFragment();
    let row;
    let count = 0;

    calendar.getMonthDays(month).forEach((day, index) => {
      if (index % 7 === 0) {
        row = document.createElement('tr');
        rows.append(row);
      }
      const cell = document.createElement('td');
      row.append(cell);
      if (!day) {
        cell.className = 'calendar-blank';
        cell.setAttribute('aria-hidden', 'true');
        return;
      }
      const entry = entries.get(day.date);
      const element = document.createElement(entry ? 'a' : 'span');
      element.className = 'calendar-day' + (entry ? ' has-entry' : '');
      element.dataset.date = day.date;
      if (day.date === today) element.setAttribute('aria-current', 'date');
      if (entry) {
        element.href = entry.url;
        element.setAttribute('aria-label', calendar.formatDate(day.date) + ' — Encrypted diary entry');
        count++;
      }
      const number = document.createElement('span');
      number.className = 'day-number';
      number.textContent = day.day;
      element.append(number);
      if (entry) {
        const dot = document.createElement('span');
        dot.className = 'entry-dot';
        dot.setAttribute('aria-hidden', 'true');
        element.append(dot);
      }
      cell.append(element);
    });
    tbody.replaceChildren(rows);
    document.getElementById('month-note').textContent = count
      ? count + (count === 1 ? ' entry this month' : ' entries this month')
      : 'No entries this month.';
    document.getElementById('empty-state').hidden = entries.size !== 0;
  }

  function navigate(month) {
    if (month === displayedMonth) return;
    const url = new URL(location.href);
    url.searchParams.set('month', month);
    url.searchParams.delete('entry');
    navigateUrl(url);
  }

  function renderRoute() {
    const url = new URL(location.href);
    const date = url.searchParams.get('entry');
    renderMonth(readMonth());
    reader.show(date);
  }

  function navigateUrl(value) {
    const url = new URL(value, location.href);
    history.pushState(null, '', url);
    renderRoute();
  }

  function move(offset) {
    if ((offset < 0 && previous.disabled) || (offset > 0 && next.disabled)) return;
    navigate(calendar.shiftMonth(displayedMonth, offset));
  }

  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  document.getElementById('today-button').addEventListener('click', () => navigate(calendar.monthKey(new Date())));
  window.addEventListener('popstate', renderRoute);
  tbody.addEventListener('click', event => {
    const link = event.target.closest('a.has-entry');
    if (!link || suppressClick || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigateUrl(link.href);
  });
  // Refresh today's marker after leaving the tab open overnight.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderMonth(displayedMonth);
  });

  let start = null;
  let suppressClick = false;
  surface.addEventListener('pointerdown', event => {
    start = event.isPrimary && event.pointerType === 'touch'
      ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
  });
  surface.addEventListener('pointercancel', () => { start = null; });
  surface.addEventListener('pointerup', event => {
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressClick = true;
      move(dx < 0 ? 1 : -1);
      // A swipe that started on a date must not also activate that link.
      setTimeout(() => { suppressClick = false; }, 0);
    }
  });
  surface.addEventListener('click', event => {
    if (suppressClick) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  renderRoute();
})();
