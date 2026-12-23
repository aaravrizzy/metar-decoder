/**
 * ============================================================================
 * METAR Decoder Backend — server.js (Stage 4)
 * Tiny Node.js + Express proxy that serves public/ and fetches live METAR
 * reports from aviationweather.gov without browser CORS errors.
 * Requires Node.js 18+ (uses built-in fetch).
 * ============================================================================
 */
'use strict';

const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const FETCH_TIMEOUT_MS = 8000;

// Serve static frontend files from the public/ directory
app.use(express.static(path.join(__dirname, 'public')));

/**
 * GET /api/metar?icao=XXXX
 * Proxies a raw METAR lookup to aviationweather.gov.
 */
app.get('/api/metar', async (req, res) => {
  const icao = String(req.query.icao || '').trim().toUpperCase();

  // Validate: ICAO code must be exactly 4 ASCII letters
  if (!/^[A-Z]{4}$/.test(icao)) {
    return res.status(400).json({
      error: 'Invalid ICAO code. Please provide exactly 4 letters (e.g. VAPO).',
    });
  }

  const upstreamUrl = `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(icao)}&format=raw`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'METAR-Decoder-Educational-App/1.0',
      },
    });

    if (!response.ok) {
      return res.status(502).json({
        error: `Upstream weather service returned HTTP ${response.status}.`,
      });
    }

    const raw = (await response.text()).trim();

    if (!raw) {
      return res.status(404).json({
        error: 'No METAR found for this ICAO code',
      });
    }

    return res.status(200).json({
      icao,
      raw,
      source: 'aviationweather.gov',
    });
  } catch (err) {
    const isTimeout = err && err.name === 'AbortError';
    return res.status(502).json({
      error: isTimeout
        ? 'Timed out while contacting aviationweather.gov. Please try again.'
        : 'Unable to reach aviationweather.gov. Check your internet connection and try again.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

app.listen(PORT, () => {
  console.log(`METAR Decoder server running at http://localhost:${PORT}`);
  console.log(`Try live lookup: http://localhost:${PORT}/api/metar?icao=VAPO`);
});
