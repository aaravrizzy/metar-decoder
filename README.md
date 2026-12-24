# METAR Decoder

A clean, educational web app that translates raw aviation **METAR** weather reports into plain English, with live airport lookup via `aviationweather.gov` and offline sample fallback.

> **Disclaimer:** This project is an **educational learning tool only — NOT for real flight planning or aviation safety.** Always consult official aviation weather briefings and certified sources before flying.

---

## Example METAR Breakdown

Raw report:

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

**Plain-English Summary:** *"Light easterly wind, moderate visibility, only a few clouds."*  
**Badge:** **YELLOW — Marginal VFR** *(because visibility is 6 km, between 5 and 8 km)*

---

## Flying-Conditions Badge Rules (Simplified)

| Badge | CSS Class | Rules |
| --- | --- | --- |
| **GREEN** (VFR — Good) | `badge-green` | Visibility **> 8 km** (`> 8000 m`, `9999`, `CAVOK`, or `> 5 SM`) **AND** no `BKN`/`OVC`/`VV` ceiling at or below **3,000 ft** |
| **YELLOW** (Marginal VFR) | `badge-yellow` | Visibility **5–8 km** inclusive (`5000–8000 m` or `3–5 SM`), **OR** lowest `BKN`/`OVC`/`VV` ceiling **1,000–3,000 ft** inclusive |
| **RED** (IFR / Low) | `badgered` | Visibility **< 5 km**, **OR** lowest `BKN`/`OVC`/`VV` ceiling **< 1,000 ft** |

---

## How to Run Locally

Requires **Node.js 18+** (uses Node's built-in `fetch`, so `express` is the only dependency).

```bash
npm install
npm start
```

Then open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Project Folder Structure

```text
METAR/
├── public/
│   ├── index.html   # Semantic HTML layout & accessible controls
│   ├── style.css    # Pure CSS aviation-inspired responsive theme
│   ├── decoder.js   # Pure JS METAR decoding engine (window.MetarDecoder)
│   └── app.js       # UI controller, live API fetch, samples, localStorage
├── server.js        # Lightweight Express proxy for /api/metar
├── package.json     # Dependencies and start script
├── .gitignore       # Ignored files for Git
└── README.md        # Project documentation
```

---

## Future Improvement Ideas

- **TAF forecasts** — decode terminal aerodrome forecasts alongside current METARs.
- **Airport map** — plot the selected airport and nearby stations on an interactive map.
- **Dark mode** — toggle between light daytime and cockpit-style dark themes.
- **Wind rose graphic** — visualize wind direction and gusts relative to the runway.
- **Unit toggle** — switch between knots/km/h, Celsius/Fahrenheit, and hPa/inHg.
