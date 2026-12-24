# Contributing to METAR Decoder

Thank you for helping improve **METAR Decoder**! This is a beginner-friendly educational project built with plain HTML, CSS, JavaScript, and a minimal Express proxy.

> **Reminder:** METAR Decoder is an educational learning tool only — NOT for real flight planning or aviation safety.

## Getting Started

Requires **Node.js 18+**.

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser.

## Running Tests

We use Node's built-in test runner:

```bash
npm test
```

## Making Changes

1. Fork the repository and create a new branch for your fix or feature.
2. Keep frontend code in plain HTML, CSS, and JavaScript (no frameworks or external UI libraries).
3. Add or update tests in `test/decoder.test.js` for any changes to `public/decoder.js`.
4. Run `npm test` to confirm all tests pass.
5. Open a pull request with a clear description of what changed and why.
