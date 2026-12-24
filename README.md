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
- **Report age warning:** Shows how many minutes ago the report was observed from its UTC day/time and warns if it's more than 60 minutes old.
- **Token-by-token breakdown:** Station, observation time (UTC and IST), wind (knots/km/h, gusts, `VRB`, `00000KT`, shifting ranges like `180V240`), visibility (metres, `9999`, `CAVOK`, US statute miles including fractions like `1 1/2SM`), RVR (`R28/1200FT`), weather phenomena, clouds and vertical visibility (`VV`, plus missing `///` markers like `BKN025///`, `///025`, `VV///`), temperature/dew point (including `M` for minus), pressure (`Q` hPa / `A` inHg), forecast groups (`TEMPO`, `BECMG`), and remarks after `RMK`.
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

- **Red (IFR / Low):** Visibility `< 5 km`, lowest ceiling `< 1,000 ft`, or thunderstorm (`TS`, `+TSRA`, etc.) at the airport.
- **Yellow (Marginal VFR):** Visibility `5–8 km` inclusive (or `3–5 SM` inclusive, including exact `5SM`), lowest ceiling between `1,000` and `3,000 ft`, or nearby thunderstorm (`VCTS`).
- **Grey (Check report):** When not already Red or Yellow, shown if visibility or cloud info is missing (outside `CAVOK`), cloud/VV data contains `///`, or an unrecognized token appears before remarks/forecast groups.
- **Green (VFR — Good):** Visibility `> 8 km` (or `9999`, `CAVOK`, `> 5 SM`) and no `BKN`, `OVC`, or `VV` ceiling at or below `3,000 ft`, with no missing or unrecognized data.

Forecast tokens after `TEMPO` or `BECMG` are labelled **`Forecast`** and do not overwrite current conditions.

---

## Tests

Unit tests use Node's built-in test runner (`node:test`):

```bash
npm test
```

Tests live in `test/decoder.test.js` and cover thunderstorms (`TS`, `+TSRA`, `VCTS`), missing cloud/VV markers (`BKN025///`, `///025`, `VV///`), `TEMPO`/`BECMG` forecast isolation, exact `5SM` visibility, and the grey `Check report` fallback.

You can also paste any of these sample reports directly into the app:

| Airport / Case | Raw METAR | Expected Badge | Why |
| --- | --- | --- | --- |
| `VIDP` (Delhi) | `VIDP 230600Z 27008KT 9999 FEW040 28/16 Q1014` | **Green** | Visibility `9999` (10+ km), only `FEW` clouds at 4,000 ft |
| `KJFK` (US SM / inHg) | `KJFK 240951Z 31015G25KT 10SM FEW250 M02/M14 A3012` | **Green** | Visibility `10SM` (~16.1 km), `FEW250`, negative temp/dew point, `A3012` |
| `VAPO` (visibility) | `VAPO 230530Z 09005KT 6000 FEW030` | **Yellow** | Visibility `6000` (6 km, between 5 and 8 km) |
| `EGLL` (ceiling) | `EGLL 230550Z 22012KT 9999 BKN022 09/06 Q1018` | **Yellow** | Lowest `BKN` ceiling at 2,200 ft (between 1,000 and 3,000 ft) |
| `VABB` (low vis + ceiling) | `VABB 230600Z 24014G22KT 2500 +RA BKN008 OVC020 26/25 Q1006` | **Red** | Visibility 2.5 km (`< 5 km`) and `BKN008` (800 ft) |
| `VIDP` (fog + VV) | `VIDP 240030Z 00000KT 0400 FG VV002 12/12 Q1018` | **Red** | Visibility 400 m, calm wind, fog, vertical visibility 200 ft (`VV002`) |

---

## Live demo & hosting

No public live demo is deployed yet. Because live airport lookups go through `server.js` (an Express proxy), **GitHub Pages alone can't run the backend** — it would only work for the offline samples and raw paste box.

To host the full app so people can try it without installing anything, deploy it to a Node.js host such as **Render**:

- Build command: `npm install`
- Start command: `npm start`
- Environment: Node 18+ (`PORT` is already read from `process.env.PORT || 3000`)

Once deployed, add the live URL here.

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
├── test/
│   └── decoder.test.js
├── server.js        # Express static server + /api/metar proxy
├── package.json     # Scripts and Express dependency
├── .gitignore
├── LICENSE          # MIT License
├── CONTRIBUTING.md
├── METAR_Decoder_User_Manual.pdf
└── README.md
```

There's also a short illustrated walkthrough in [METAR_Decoder_User_Manual.pdf](METAR_Decoder_User_Manual.pdf).

---

## Notes & limitations

- **Live demo:** No public demo is deployed yet — host the Express app on Render (or similar Node 18+ host) so visitors can try live lookups without installing anything.
- **Airport lookup map:** Only 8 common airports have built-in names (`VAPO`, `VIDP`, `VABB`, `VOBL`, `VOMM`, `EGLL`, `KJFK`, `KLAX`); all other valid codes still decode and display as `Airport ICAO code`.
- **Upstream availability:** Live requests depend on `aviationweather.gov` being reachable and having a current report for that station (for example, joint-use airfields like `VAPO` sometimes publish intermittently).

## License

Licensed under the [MIT License](LICENSE). Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
