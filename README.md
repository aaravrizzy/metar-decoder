# METAR Decoder

A small web app that takes raw aviation METAR weather reports and translates them into plain English. It fetches live reports through a tiny Express proxy (so the browser doesn't hit CORS issues) and decodes everything client-side with plain HTML, CSS, and JavaScript.

> **Disclaimer:** For learning and experimentation only. Do **not** use this app for flight planning, dispatch, or aviation safety decisions.

---

## Screenshots

![METAR Decoder main view showing VAPO Pune sample report](docs/screenshot-main.png)

*Default view with the `VAPO` (Pune) sample decoded into a Yellow (Marginal VFR) badge.*

![METAR Decoder raw paste mode decoding BGBW](docs/screenshot-raw.png)

*Expanded raw paste mode decoding a winter report for `BGBW` (Narsarsuaq, Greenland).*

---

## How it works

The browser can't call `aviationweather.gov` directly because of CORS, so a small Express server proxies the lookup while all parsing happens locally in `decoder.js`.

```mermaid
flowchart LR
    UI["Browser UI\n(index.html + style.css + app.js)"] -->|"GET /api/metar?icao=XXXX"| Server["Express Proxy\n(server.js)"]
    Server -->|"fetch raw text"| API["aviationweather.gov"]
    API -->|"raw METAR"| Server
    Server -->|"JSON response"| UI
    UI -->|"window.MetarDecoder.decode()"| Decoder["Local Parser\n(decoder.js)"]
    Decoder -->|"tokens, badge, summary"| UI
```

---

## Running it locally

Requires **Node.js 18+** (uses the built-in `fetch` API, so `express` is the only dependency).

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser.

To run on a different port:

```bash
PORT=8080 npm start
```

If you open `public/index.html` directly from disk (`file://`) without starting the server, live lookups won't work, but the sample airport buttons and the raw METAR paste box still decode locally.

---

## What it does

- **Live airport lookup:** `GET /api/metar?icao=XXXX` proxies `aviationweather.gov` and returns the raw METAR string.
- **Raw paste mode:** Expand *"Or paste a raw METAR string"* to decode any custom or historical report offline.
- **Sample presets:** Quick-try buttons for `VAPO` (Pune), `VIDP` (Delhi), `VABB` (Mumbai), `EGLL` (London), and `KJFK` (New York) covering Green, Yellow, and Red conditions.
- **Recent searches:** Stores your last 5 valid ICAO codes in `localStorage`.
- **Token-by-token breakdown:** Station, observation time (UTC and IST), wind (knots/km/h, gusts, `VRB`, `00000KT`, shifting ranges like `180V240`), visibility (metres, `9999`, `CAVOK`, US statute miles including fractions like `1 1/2SM`), RVR (`R28/1200FT`), weather phenomena, clouds and vertical visibility (`VV`), temperature/dew point (including `M` for minus), pressure (`Q` hPa / `A` inHg), and remarks after `RMK`.
- **Summary & copy:** Generates a short plain-English sentence with a copy button.

---

## Example

Input:

```text
VAPO 230530Z 09005KT 6000 FEW030
```

| Code | Category | Meaning |
| --- | --- | --- |
| `VAPO` | Station | Pune Airport (VAPO) |
| `230530Z` | Observation Time | 23rd of the month, 05:30 UTC (11:00 AM IST) |
| `09005KT` | Wind | From the east (090°) at 5 knots (~9 km/h) |
| `6000` | Visibility | 6,000 m (6 km) |
| `FEW030` | Clouds | A few clouds at 3,000 feet above the airport |

Summary: *"Light easterly wind, moderate visibility, only a few clouds."*  
Badge: **YELLOW — Marginal VFR** (visibility is 6 km, between 5 and 8 km).

---

## Flying-conditions badge rules

Simplified rules used for learning:

- **Green (VFR — Good):** Visibility `> 8 km` (or `9999`, `CAVOK`, `> 5 SM`) and no `BKN`, `OVC`, or `VV` ceiling at or below `3,000 ft`.
- **Yellow (Marginal VFR):** Visibility `5–8 km` inclusive (or `3–5 SM`), or lowest ceiling between `1,000` and `3,000 ft`.
- **Red (IFR / Low):** Visibility `< 5 km`, or lowest ceiling `< 1,000 ft`.

---

## API endpoint

`GET /api/metar?icao=XXXX`

- `200` — `{ "icao": "VAPO", "raw": "...", "source": "aviationweather.gov" }`
- `400` — `icao` query param is not 4 letters
- `404` — upstream returned an empty response
- `502` — upstream error, network failure, or 8-second timeout

---

## Project layout

```text
METAR/
├── docs/
│   ├── screenshot-main.png
│   └── screenshot-raw.png
├── public/
│   ├── index.html   # Page markup
│   ├── style.css    # Layout and theme (no frameworks)
│   ├── decoder.js   # METAR tokenizer and parser (window.MetarDecoder)
│   └── app.js       # DOM wiring, API calls, samples, localStorage
├── server.js        # Express static server + /api/metar proxy
├── package.json     # Scripts and Express dependency
├── .gitignore
├── METAR_Decoder_User_Manual.pdf
└── README.md
```

There's also a short illustrated walkthrough in [METAR_Decoder_User_Manual.pdf](METAR_Decoder_User_Manual.pdf).

---

## Notes & limitations

- The airport name map only includes 8 common airports (`VAPO`, `VIDP`, `VABB`, `VOBL`, `VOMM`, `EGLL`, `KJFK`, `KLAX`); everything else still decodes and displays as `Airport ICAO code`.
- Unrecognized tokens and anything after `RMK` are labelled `Extra / Remarks` rather than failing.
- Live requests depend on `aviationweather.gov` being reachable.
