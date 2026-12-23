/**
 * ============================================================================
 * METAR Decoder UI Controller — public/app.js (Stage 4)
 * Connects DOM events to /api/metar (live) and window.MetarDecoder,
 * with graceful fallback to offline sample data.
 * ============================================================================
 */
(function () {
  'use strict';

  // Sample METAR reports covering all three flying-condition badge colors
  const SAMPLE_METARS = {
    // Yellow — 6 km visibility (between 5 and 8 km)
    VAPO: 'VAPO 230530Z 09005KT 6000 FEW030',
    // Green — 10+ km visibility, few clouds at 4,000 ft
    VIDP: 'VIDP 230600Z 27008KT 9999 FEW040 28/16 Q1014',
    // Red — low visibility (2.5 km), heavy rain, broken ceiling at 800 ft
    VABB: 'VABB 230600Z 24014G22KT 2500 +RA BKN008 OVC020 26/25 Q1006',
    // Yellow — good visibility, but broken ceiling at 2,200 ft (1,000–3,000 ft)
    EGLL: 'EGLL 230550Z 22012KT 9999 BKN022 09/06 Q1018',
    // Green — 10 SM visibility, few clouds at 5,000 ft
    KJFK: 'KJFK 230551Z 31010KT 10SM FEW050 04/M02 A3012',
  };

  // DOM element references
  const icaoForm = document.getElementById('icao-form');
  const icaoInput = document.getElementById('icao-input');
  const decodeBtn = document.getElementById('decode-btn');
  const rawInput = document.getElementById('raw-metar-input');
  const decodeRawBtn = document.getElementById('decode-raw-btn');
  const sampleButtons = document.querySelectorAll('.btn-chip[data-icao]');
  const statusMessage = document.getElementById('status-message');

  const previewPill = document.getElementById('preview-pill');
  const rawOutput = document.getElementById('raw-metar-output');
  const conditionBadge = document.getElementById('condition-badge');
  const conditionCategory = document.getElementById('condition-category');
  const conditionDetail = document.getElementById('condition-detail');
  const summaryText = document.getElementById('summary-text');
  const tableBody = document.getElementById('decoded-table-body');

  /**
   * Shows an inline status/validation message above the results.
   */
  function showStatus(message, isError) {
    statusMessage.textContent = message;
    statusMessage.hidden = false;
    statusMessage.classList.toggle('is-error', Boolean(isError));
  }

  /**
   * Hides the inline status message.
   */
  function clearStatus() {
    statusMessage.textContent = '';
    statusMessage.hidden = true;
    statusMessage.classList.remove('is-error');
  }

  /**
   * Toggles the loading state on the main Decode METAR button.
   */
  function setLoading(isLoading) {
    decodeBtn.disabled = isLoading;
    decodeBtn.textContent = isLoading ? 'Fetching...' : 'Decode METAR';
  }

  /**
   * Safely builds and renders the decoded breakdown table using textContent.
   */
  function renderTable(tokens) {
    tableBody.textContent = '';

    for (const item of tokens) {
      const tr = document.createElement('tr');

      const tdCode = document.createElement('td');
      const codeEl = document.createElement('code');
      codeEl.className = 'token-code';
      codeEl.textContent = item.token;
      tdCode.appendChild(codeEl);

      const tdCategory = document.createElement('td');
      const catEl = document.createElement('span');
      catEl.className = 'cat-tag';
      catEl.textContent = item.category;
      tdCategory.appendChild(catEl);

      const tdMeaning = document.createElement('td');
      tdMeaning.textContent = item.meaning;

      tr.appendChild(tdCode);
      tr.appendChild(tdCategory);
      tr.appendChild(tdMeaning);
      tableBody.appendChild(tr);
    }
  }

  /**
   * Decodes a raw METAR string via window.MetarDecoder and updates the UI.
   */
  function decodeAndRender(rawMetar, sourceLabel) {
    const result = window.MetarDecoder.decode(rawMetar);

    if (previewPill) {
      previewPill.textContent = sourceLabel || 'Sample data';
    }

    // Raw METAR display
    rawOutput.textContent = result.raw;

    // Flying-conditions badge + reason text
    conditionBadge.className = `condition-badge ${result.condition.cssClass}`;
    conditionCategory.textContent = `${result.condition.level} — ${result.condition.label}`;
    conditionDetail.textContent = result.condition.reason;

    // Plain-English summary
    summaryText.textContent = result.summary;

    // Element-by-element breakdown table (XSS-safe textContent only)
    renderTable(result.tokens);
  }

  /**
   * Fallback helper when the live API is unavailable or opened via file://.
   */
  function handleLiveFailure(code, reasonMessage) {
    if (Object.prototype.hasOwnProperty.call(SAMPLE_METARS, code)) {
      decodeAndRender(SAMPLE_METARS[code], 'Sample data');
      showStatus(
        `${reasonMessage} Showing offline sample data for ${code} instead. You can also paste any raw METAR below.`,
        false
      );
      return;
    }

    showStatus(
      `${reasonMessage} Try one of the quick-try sample buttons (VAPO, VIDP, VABB, EGLL, KJFK) or paste a raw METAR string below.`,
      true
    );
  }

  /**
   * Validates ICAO input and fetches a live METAR from /api/metar?icao=XXXX.
   */
  async function handleIcaoLookup(event) {
    event.preventDefault();
    clearStatus();

    const code = icaoInput.value.trim().toUpperCase();
    icaoInput.value = code;

    if (!/^[A-Z]{4}$/.test(code)) {
      showStatus(
        'Please enter a valid 4-letter ICAO airport code (letters only, e.g. VAPO, VIDP, EGLL).',
        true
      );
      icaoInput.focus();
      return;
    }

    // Plain HTML file opened directly from disk (no Node server running)
    if (window.location.protocol === 'file:') {
      handleLiveFailure(
        code,
        'Live fetching requires running the Node server (npm start).'
      );
      return;
    }

    setLoading(true);
    showStatus(`Fetching live METAR for ${code} from aviationweather.gov...`, false);

    try {
      const response = await fetch(`/api/metar?icao=${encodeURIComponent(code)}`);
      let payload = null;
      try {
        payload = await response.json();
      } catch (_) {
        payload = null;
      }

      if (!response.ok) {
        const errMsg =
          (payload && payload.error) ||
          `Could not fetch live METAR (HTTP ${response.status}).`;
        handleLiveFailure(code, errMsg);
        return;
      }

      clearStatus();
      const sourceText =
        payload && payload.source
          ? `Live: ${payload.source}`
          : 'Live: aviationweather.gov';
      decodeAndRender(payload.raw, sourceText);
    } catch (_) {
      handleLiveFailure(
        code,
        'Could not connect to the local backend server (/api/metar).'
      );
    } finally {
      setLoading(false);
    }
  }

  /**
   * Handles quick-try sample buttons: fills ICAO input and decodes immediately.
   */
  function handleSampleClick(event) {
    const code = event.currentTarget.getAttribute('data-icao');
    if (!code || !SAMPLE_METARS[code]) return;

    clearStatus();
    icaoInput.value = code;
    decodeAndRender(SAMPLE_METARS[code], 'Sample data');
  }

  /**
   * Handles decoding any pasted raw METAR string.
   */
  function handleRawDecode() {
    clearStatus();
    const raw = rawInput.value.trim();

    if (!raw) {
      showStatus('Please paste a raw METAR string before clicking "Decode Raw Text".', true);
      rawInput.focus();
      return;
    }

    decodeAndRender(raw, 'Custom raw METAR');
  }

  // Keep typed ICAO code visually uppercase in value as well
  icaoInput.addEventListener('input', () => {
    icaoInput.value = icaoInput.value.toUpperCase();
  });

  // Wire up event listeners
  icaoForm.addEventListener('submit', handleIcaoLookup);
  decodeRawBtn.addEventListener('click', handleRawDecode);
  for (const btn of sampleButtons) {
    btn.addEventListener('click', handleSampleClick);
  }

  // Initial decode so the page opens with real decoded data instead of static HTML
  decodeAndRender(SAMPLE_METARS.VAPO, 'Sample data');
})();
