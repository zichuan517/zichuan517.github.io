(function (root) {
  'use strict';

  function mount({ hasEntry, onNavigate }) {
    const calendar = root.DiaryCalendar;
    const crypto = root.DiaryCrypto;
    const calendarView = document.getElementById('calendar-view');
    const entryView = document.getElementById('entry-view');
    const form = document.getElementById('unlock-form');
    const input = document.getElementById('diary-password');
    const button = document.getElementById('unlock-button');
    const lockButton = document.getElementById('lock-diary');
    const heading = document.getElementById('entry-heading');
    const prose = document.querySelector('.entry-prose');
    const message = document.getElementById('unlock-message');
    const back = document.getElementById('back-to-calendar');
    let key = null;
    let archive = null;
    let date = null;
    let generation = 0;
    let controller = null;

    function clearContent() {
      heading.textContent = 'Encrypted entry';
      prose.replaceChildren();
      prose.hidden = true;
      input.value = '';
      message.textContent = '';
      button.disabled = false;
    }
    function invalidate() {
      generation++;
      controller?.abort();
      controller = null;
      clearContent();
    }
    async function loadArchive(signal) {
      if (archive) return archive;
      if (location.protocol === 'file:' || !root.crypto?.subtle) throw new Error('preview-required');
      const response = await fetch('encrypted.json', { signal, cache: 'no-store', credentials: 'omit' });
      if (!response.ok) throw new Error('Archive unavailable');
      const result = await response.json();
      crypto.validateArchive(result);
      // Only public ciphertext/configuration is cached, never decrypted text.
      archive = result;
      return archive;
    }
    function display(value) {
      heading.textContent = value.title;
      prose.innerHTML = root.DOMPurify.sanitize(value.html, {
        USE_PROFILES: { html: true }, SANITIZE_NAMED_PROPS: true,
        FORBID_TAGS: ['img', 'form', 'input', 'button', 'style', 'iframe', 'object', 'embed'],
        FORBID_ATTR: ['style', 'srcset'],
      });
      prose.hidden = false;
      form.hidden = true;
      message.textContent = '';
      lockButton.hidden = false;
    }
    async function reveal(password) {
      const token = ++generation;
      controller?.abort();
      controller = new AbortController();
      const requestedDate = date;
      button.disabled = true;
      message.textContent = 'Unlocking…';
      try {
        const data = await loadArchive(controller.signal);
        const payload = data.entries.find(item => item.date === requestedDate);
        if (!payload) throw new Error('Entry unavailable');
        const candidate = password === undefined ? key : await crypto.deriveKey(password, data.config);
        password = undefined;
        const plaintext = await crypto.decryptEntry(payload, candidate, requestedDate);
        if (generation !== token || date !== requestedDate) return;
        key = candidate;
        display(plaintext);
      } catch (error) {
        if (generation !== token) return;
        key = null;
        lockButton.hidden = true;
        form.hidden = false;
        heading.textContent = 'Encrypted entry';
        prose.replaceChildren();
        prose.hidden = true;
        message.textContent = error.message === 'preview-required'
          ? 'To unlock, use HTTPS or start the local preview with npm run preview.'
          : 'Unable to unlock this entry. Check your password or the published files.';
      } finally {
        password = undefined;
        if (generation === token) button.disabled = false;
      }
    }
    function show(requestedDate) {
      invalidate();
      date = requestedDate;
      calendarView.hidden = Boolean(date);
      entryView.hidden = !date;
      if (!date) return;
      if (!calendar.isValidDate(date) || !hasEntry(date)) {
        form.hidden = true;
        document.getElementById('entry-date').textContent = '';
        message.textContent = 'No entry for this date.';
        return;
      }
      const time = document.getElementById('entry-date');
      time.dateTime = date;
      time.textContent = calendar.formatDate(date);
      back.href = 'index.html?month=' + date.slice(0, 7);
      form.hidden = Boolean(key);
      if (key) void reveal();
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!date || button.disabled) return;
      const password = input.value;
      input.value = '';
      void reveal(password);
    });
    back.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      onNavigate(back.href);
    });
    lockButton.addEventListener('click', () => {
      key = null;
      lockButton.hidden = true;
      show(date);
    });
    window.addEventListener('pagehide', () => {
      key = null;
      lockButton.hidden = true;
      invalidate();
      form.hidden = false;
    });
    return Object.freeze({ show });
  }
  root.DiaryReader = Object.freeze({ mount });
})(globalThis);
