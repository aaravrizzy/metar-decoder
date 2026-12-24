/**
 * ============================================================================
 * METAR Decoder Engine — public/decoder.js (Stage 2)
 * Pure browser JavaScript (no bundler or external dependencies required).
 * Exposes a clean API on `window.MetarDecoder`.
 * ============================================================================
 */
(function (global) {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. Lookup Tables
  // --------------------------------------------------------------------------

  /** Well-known ICAO airport lookup map (easy to extend). */
  const AIRPORTS = {
    VAPO: 'Pune',
    VIDP: 'Delhi',
    VABB: 'Mumbai',
    VOBL: 'Bengaluru',
    VOMM: 'Chennai',
    EGLL: 'London Heathrow',
    KJFK: 'New York JFK',
    KLAX: 'Los Angeles',
  };

  /** 8-point compass names with matching adjectives for natural-language summary. */
  const COMPASS_POINTS = [
    { name: 'north', adj: 'northerly' },
    { name: 'northeast', adj: 'northeasterly' },
    { name: 'east', adj: 'easterly' },
    { name: 'southeast', adj: 'southeasterly' },
    { name: 'south', adj: 'southerly' },
    { name: 'southwest', adj: 'southwesterly' },
    { name: 'west', adj: 'westerly' },
    { name: 'northwest', adj: 'northwesterly' },
  ];

  /** Weather phenomenon descriptors (2-letter prefixes modifying a phenomenon). */
  const WX_DESCRIPTORS = {
    MI: 'shallow',
    PR: 'partial',
    BC: 'patches of',
    DR: 'low drifting',
    BL: 'blowing',
    SH: 'showers of',
    TS: 'thunderstorm with',
    FZ: 'freezing',
  };

  /** Common METAR weather phenomena codes. */
  const WX_PHENOMENA = {
    DZ: 'drizzle',
    RA: 'rain',
    SN: 'snow',
    SG: 'snow grains',
    IC: 'ice crystals',
    PL: 'ice pellets',
    GR: 'hail',
    GS: 'small hail',
    UP: 'unknown precipitation',
    BR: 'mist',
    FG: 'fog',
    FU: 'smoke',
    VA: 'volcanic ash',
    DU: 'dust',
    SA: 'sand',
    HZ: 'haze',
    PO: 'dust/sand whirls',
    SQ: 'squalls',
    FC: 'funnel cloud',
    SS: 'sandstorm',
    DS: 'duststorm',
  };

  /** Cloud coverage code descriptions. */
  const CLOUD_COVER = {
    FEW: 'A few clouds',
    SCT: 'Scattered clouds',
    BKN: 'Broken clouds',
    OVC: 'Overcast clouds',
  };

  /** Clear-sky / no-significant-cloud codes. */
  const CLEAR_SKY_CODES = {
    SKC: 'Sky clear (manually reported)',
    CLR: 'No clouds below 12,000 feet (automated)',
    NSC: 'No significant clouds',
    NCD: 'No clouds detected',
  };

  /** Significant cloud type suffixes. */
  const CLOUD_TYPES = {
    CB: 'cumulonimbus (thunderstorm clouds)',
    TCU: 'towering cumulus',
  };

  /** Unit conversion constants. */
  const KT_TO_KMH = 1.852;
  const MPS_TO_KT = 1.94384;
  const SM_TO_KM = 1.60934;

  // --------------------------------------------------------------------------
  // 2. Formatting Helpers
  // --------------------------------------------------------------------------

  /**
   * Returns ordinal suffix for a day number (1 -> "1st", 2 -> "2nd", 23 -> "23rd").
   */
  function getOrdinal(n) {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    switch (n % 10) {
      case 1: return `${n}st`;
      case 2: return `${n}nd`;
      case 3: return `${n}rd`;
      default: return `${n}th`;
    }
  }

  /**
   * Pads a number to 2 digits (e.g. 5 -> "05").
   */
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /**
   * Converts UTC hours & minutes to IST (UTC+05:30) formatted as 12-hour clock.
   * Example: 05:30 UTC -> "11:00 AM IST"
   */
  function formatUtcToIst(utcHour, utcMinute) {
    const totalMinutes = utcHour * 60 + utcMinute + 330; // +5h 30m = +330 min
    const istTotal = totalMinutes % 1440; // wrap around 24 hours (1440 min)
    const istHour24 = Math.floor(istTotal / 60);
    const istMinute = istTotal % 60;
    const period = istHour24 >= 12 ? 'PM' : 'AM';
    const istHour12 = istHour24 % 12 === 0 ? 12 : istHour24 % 12;
    return `${pad2(istHour12)}:${pad2(istMinute)} ${period} IST`;
  }

  /**
   * Converts compass degrees (0-360) to an 8-point compass object.
   * Dividing by 45 degrees slices the circle into 8 equal sectors.
   */
  function degreesToCompass(deg) {
    const index = Math.round((deg % 360) / 45) % 8;
    return COMPASS_POINTS[index];
  }

  /**
   * Parses a METAR temperature string where leading "M" means minus/negative.
   * Example: "M02" -> -2, "28" -> 28
   */
  function parseMetarTemp(tempStr) {
    return tempStr.startsWith('M')
      ? -parseInt(tempStr.slice(1), 10)
      : parseInt(tempStr, 10);
  }

  /**
   * Formats visibility distance in km cleanly without trailing ".0".
   */
  function formatKm(km) {
    return Number.isInteger(km) ? String(km) : km.toFixed(1).replace(/\.0$/, '');
  }

  // --------------------------------------------------------------------------
  // 3. Tokenizer
  // --------------------------------------------------------------------------

  /**
   * Cleans a raw METAR string and splits it into uppercase tokens.
   * Removes an optional leading "METAR" or "SPECI" report type prefix.
   *
   * Regex explanation:
   *   /^(?:METAR|SPECI)\s+/
   *     ^                 -> start of string
   *     (?:METAR|SPECI)   -> non-capturing group matching METAR or SPECI
   *     \s+               -> one or more whitespace characters after it
   *   /\s+/               -> splits on any run of spaces, tabs, or newlines
   */
  function tokenize(rawMetar) {
    if (typeof rawMetar !== 'string') return [];
    const cleaned = rawMetar
      .trim()
      .toUpperCase()
      .replace(/^(?:METAR|SPECI)\s+/, '');
    if (!cleaned) return [];
    return cleaned.split(/\s+/);
  }

  // --------------------------------------------------------------------------
  // 4. Individual Token Decoders (with Regex Explanations)
  // --------------------------------------------------------------------------

  /**
   * Decodes an ICAO airport code (exactly 4 uppercase letters, e.g. VAPO).
   *
   * Regex: /^[A-Z]{4}$/
   *   ^        -> start of token
   *   [A-Z]{4} -> exactly 4 uppercase ASCII letters
   *   $        -> end of token
   */
  function decodeIcao(token, state) {
    if (!/^[A-Z]{4}$/.test(token)) return null;
    const airportName = AIRPORTS[token];
    const meaning = airportName
      ? `${airportName} Airport (${token})`
      : 'Airport ICAO code';
    state.icao = token;
    state.airportName = airportName || token;
    return { token, category: 'Station', meaning };
  }

  /**
   * Decodes observation time in DDHHMMZ format (e.g. 230530Z).
   *
   * Regex: /^(\d{2})(\d{2})(\d{2})Z$/
   *   (\d{2}) -> capture group 1: day of month (01-31)
   *   (\d{2}) -> capture group 2: hour in UTC (00-23)
   *   (\d{2}) -> capture group 3: minute (00-59)
   *   Z       -> literal "Z" for Zulu (UTC) time
   */
  function decodeTime(token, state) {
    const match = token.match(/^(\d{2})(\d{2})(\d{2})Z$/);
    if (!match) return null;
    const day = parseInt(match[1], 10);
    const hour = parseInt(match[2], 10);
    const minute = parseInt(match[3], 10);
    if (state) {
      state.obsTime = { day, hour, minute };
    }
    const ist = formatUtcToIst(hour, minute);
    return {
      token,
      category: 'Observation Time',
      meaning: `${getOrdinal(day)} of the month, ${pad2(hour)}:${pad2(minute)} UTC (${ist})`,
    };
  }

  /**
   * Computes how many minutes ago a METAR DDHHMMZ timestamp was observed.
   * Checks the previous, current, and next UTC months so month boundaries
   * (e.g. observing on the 31st and viewing on the 1st) are handled cleanly.
   */
  function getReportAge(obsTime, nowDate) {
    if (!obsTime) return null;
    const isValidDate =
      nowDate &&
      Object.prototype.toString.call(nowDate) === '[object Date]' &&
      !Number.isNaN(nowDate.getTime());
    const now = isValidDate ? nowDate : new Date();
    const nowMs = now.getTime();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();

    const offsets = [-1, 0, 1];
    let bestMs = null;
    let bestAbsDiff = Infinity;

    for (const offset of offsets) {
      const candidate = new Date(Date.UTC(year, month + offset, obsTime.day, obsTime.hour, obsTime.minute));
      // Skip months that don't have this day (e.g. Feb 31 rolling into March)
      if (candidate.getUTCDate() !== obsTime.day) continue;
      const diff = Math.abs(nowMs - candidate.getTime());
      if (diff < bestAbsDiff) {
        bestAbsDiff = diff;
        bestMs = candidate.getTime();
      }
    }

    if (bestMs === null) return null;

    const rawMinutes = Math.round((nowMs - bestMs) / 60000);
    const minutesAgo = Math.max(0, rawMinutes);
    const isStale = minutesAgo > 60;

    let label;
    if (minutesAgo === 0) {
      label = 'Observed just now';
    } else if (minutesAgo === 1) {
      label = 'Observed 1 minute ago';
    } else {
      label = `Observed ${minutesAgo} minutes ago`;
    }

    return {
      minutesAgo,
      label,
      isStale,
      warning: isStale
        ? 'Warning: This report is over 60 minutes old. Conditions may have changed.'
        : null,
      observedAtIso: new Date(bestMs).toISOString(),
    };
  }

  /**
   * Decodes wind tokens: 09005KT, 24012G22KT, VRB03KT, 00000KT, MPS, KMH.
   *
   * Regex: /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)$/
   *   (\d{3}|VRB)      -> group 1: 3-digit direction OR "VRB" (variable)
   *   (\d{2,3})        -> group 2: 2- or 3-digit sustained wind speed
   *   (?:G(\d{2,3}))?  -> optional gust group: literal "G" + group 3 gust speed
   *   (KT|MPS|KMH)     -> group 4: speed unit (knots, m/s, or km/h)
   */
  function decodeWind(token, state) {
    const match = token.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)$/);
    if (!match) return null;

    const dirRaw = match[1];
    const speed = parseInt(match[2], 10);
    const gust = match[3] ? parseInt(match[3], 10) : null;
    const unit = match[4];

    // Normalize speeds to knots & km/h for consistent human-readable output
    let speedKt = speed;
    let speedKmh = Math.round(speed * KT_TO_KMH);
    let unitLabel = 'knots';

    if (unit === 'MPS') {
      speedKt = Math.round(speed * MPS_TO_KT);
      speedKmh = Math.round(speed * 3.6);
      unitLabel = 'm/s';
    } else if (unit === 'KMH') {
      speedKt = Math.round(speed / KT_TO_KMH);
      speedKmh = speed;
      unitLabel = 'km/h';
    }

    const formatSpeed = (val) => {
      if (unit === 'KT') return `${val} knots (~${Math.round(val * KT_TO_KMH)} km/h)`;
      if (unit === 'MPS') return `${val} m/s (~${Math.round(val * 3.6)} km/h)`;
      return `${val} km/h (~${Math.round(val / KT_TO_KMH)} knots)`;
    };

    // Calm wind special case
    if (dirRaw === '000' && speed === 0) {
      state.wind = { calm: true, variable: false, compass: null, speedKt: 0, gustKt: null };
      return { token, category: 'Wind', meaning: 'Calm wind (0 knots / 0 km/h)' };
    }

    const gustText = gust !== null ? `, gusting to ${formatSpeed(gust)}` : '';

    if (dirRaw === 'VRB') {
      state.wind = {
        calm: false,
        variable: true,
        compass: null,
        speedKt,
        gustKt: gust !== null ? (unit === 'KMH' ? Math.round(gust / KT_TO_KMH) : unit === 'MPS' ? Math.round(gust * MPS_TO_KT) : gust) : null,
      };
      return {
        token,
        category: 'Wind',
        meaning: `Variable direction at ${formatSpeed(speed)}${gustText}`,
      };
    }

    const deg = parseInt(dirRaw, 10);
    const compass = degreesToCompass(deg);
    state.wind = {
      calm: false,
      variable: false,
      deg,
      compass,
      speedKt,
      speedKmh,
      unitLabel,
      gustKt: gust !== null ? (unit === 'KMH' ? Math.round(gust / KT_TO_KMH) : unit === 'MPS' ? Math.round(gust * MPS_TO_KT) : gust) : null,
    };

    return {
      token,
      category: 'Wind',
      meaning: `From the ${compass.name} (${dirRaw}°) at ${formatSpeed(speed)}${gustText}`,
    };
  }

  /**
   * Decodes variable wind direction range like 180V240.
   *
   * Regex: /^(\d{3})V(\d{3})$/
   *   (\d{3}) -> group 1: first boundary degree
   *   V       -> literal "V" ("varying between")
   *   (\d{3}) -> group 2: second boundary degree
   */
  function decodeWindVariation(token) {
    const match = token.match(/^(\d{3})V(\d{3})$/);
    if (!match) return null;
    return {
      token,
      category: 'Wind',
      meaning: `Wind shifting between ${match[1]}° and ${match[2]}°`,
    };
  }

  /**
   * Decodes Runway Visual Range (RVR) tokens such as:
   *   R28/1200FT, R28L/0600V1200FT, R09R/P2000FT, R27/M0050U
   *
   * Regex: /^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?([UDN])?$/
   *   R              -> literal "R" prefix indicating a runway report
   *   (\d{2}[LCR]?)  -> group 1: 2-digit runway number + optional Left/Center/Right
   *   ([PM])?(\d{4}) -> groups 2-3: optional P (more than) / M (less than) + 4-digit distance
   *   (?:V...)?      -> optional variable range upper bound (groups 4-5)
   *   (FT)?          -> group 6: optional "FT" for feet (otherwise metres)
   *   ([UDN])?       -> group 7: optional trend (U = up/improving, D = down, N = no change)
   */
  function decodeRvr(token) {
    const match = token.match(
      /^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?([UDN])?$/
    );
    if (!match) return null;

    const runway = match[1];
    const mod1 = match[2];
    const val1 = parseInt(match[3], 10);
    const mod2 = match[4];
    const val2 = match[5] ? parseInt(match[5], 10) : null;
    const unit = match[6] === 'FT' ? 'ft' : 'm';
    const trend = match[7];

    const fmt = (mod, val) => {
      const prefix = mod === 'P' ? 'more than ' : mod === 'M' ? 'less than ' : '';
      return `${prefix}${val.toLocaleString('en-US')} ${unit}`;
    };

    let meaning = `Runway ${runway} visual range: ${fmt(mod1, val1)}`;
    if (val2 !== null) {
      meaning += ` varying to ${fmt(mod2, val2)}`;
    }
    if (trend === 'U') meaning += ' (improving)';
    else if (trend === 'D') meaning += ' (decreasing)';
    else if (trend === 'N') meaning += ' (steady)';

    return {
      token,
      category: 'Runway Visual Range',
      meaning,
    };
  }

  /**
   * Decodes visibility tokens: CAVOK, 4-digit metres (6000, 9999),
   * and US statute miles (10SM, 1/2SM, 1 1/2SM, P6SM, M1/4SM).
   *
   * Regex 1 (metric): /^\d{4}$/
   *   Matches exactly 4 digits representing visibility in metres.
   *
   * Regex 2 (US statute miles): /^(P|M)?(?:(\d+)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d+))SM$/
   *   (P|M)?                -> optional "P" (greater than) or "M" (less than)
   *   (\d+)\s+(\d+)\/(\d+)  -> mixed fraction like "1 1/2"
   *   |(\d+)\/(\d+)         -> simple fraction like "1/2" or "3/4"
   *   |(\d+)                -> whole number like "10" or "3"
   *   SM                    -> literal "SM" for statute miles
   */
  function decodeVisibility(token, state) {
    if (token === 'CAVOK') {
      state.visibilityKm = 10;
      state.isCavok = true;
      return {
        token,
        category: 'Visibility',
        meaning: 'Ceiling and Visibility OK (visibility 10 km or more, no clouds below 5,000 ft, no significant weather)',
      };
    }

    if (/^\d{4}$/.test(token)) {
      const metres = parseInt(token, 10);
      if (token === '9999') {
        state.visibilityKm = 10;
        return {
          token,
          category: 'Visibility',
          meaning: '10 km or more (unlimited/excellent visibility)',
        };
      }
      const km = metres / 1000;
      state.visibilityKm = km;
      return {
        token,
        category: 'Visibility',
        meaning: `${metres.toLocaleString('en-US')} m (${formatKm(km)} km)`,
      };
    }

    const smMatch = token.match(/^(P|M)?(?:(\d+)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d+))SM$/);
    if (smMatch) {
      const modifier = smMatch[1];
      let miles;
      let label;
      if (smMatch[2] && smMatch[3] && smMatch[4]) {
        const whole = parseInt(smMatch[2], 10);
        const num = parseInt(smMatch[3], 10);
        const den = parseInt(smMatch[4], 10);
        miles = whole + num / den;
        label = `${whole} ${num}/${den}`;
      } else if (smMatch[5] && smMatch[6]) {
        const num = parseInt(smMatch[5], 10);
        const den = parseInt(smMatch[6], 10);
        miles = num / den;
        label = `${num}/${den}`;
      } else {
        miles = parseInt(smMatch[7], 10);
        label = String(miles);
      }

      const km = miles * SM_TO_KM;
      const prefix = modifier === 'P' ? 'More than ' : modifier === 'M' ? 'Less than ' : '';
      // If P6SM, treat as > 9.6 km; if M1/4SM, slightly below value for conservative badge check
      state.visibilityKm = modifier === 'P' ? km + 0.1 : modifier === 'M' ? Math.max(0, km - 0.1) : km;
      state.visibilitySm = modifier === 'P' ? miles + 0.1 : modifier === 'M' ? Math.max(0, miles - 0.1) : miles;

      return {
        token,
        category: 'Visibility',
        meaning: `${prefix}${label} statute ${miles <= 1 ? 'mile' : 'miles'} (~${km.toFixed(1)} km)`,
      };
    }

    return null;
  }

  /**
   * Decodes weather phenomena codes with optional intensity (-, +, VC),
   * descriptor (SH, TS, FZ, etc.), and one or more phenomena (RA, DZ, SN, BR, FG, HZ, DU, etc.).
   *
   * Regex: /^(-|\+|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+)$/
   *   (-|\+|VC)?  -> optional intensity: light (-), heavy (+), or in the vicinity (VC)
   *   (MI|...|FZ)?-> optional 2-letter descriptor prefix
   *   ((?:...)+)  -> one or more valid 2-letter weather phenomenon codes
   */
  function decodeWeather(token, state) {
    // Special case: standalone thunderstorm "TS" (with optional -/+/VC)
    const tsOnly = token.match(/^(-|\+|VC)?TS$/);
    if (tsOnly) {
      const intensity = tsOnly[1] === '-' ? 'Light ' : tsOnly[1] === '+' ? 'Heavy ' : tsOnly[1] === 'VC' ? 'Nearby ' : '';
      const text = `${intensity}thunderstorm`.trim();
      state.weather.push(text.toLowerCase());
      if (tsOnly[1] === 'VC') {
        state.hasNearbyThunderstorm = true;
      } else {
        state.hasThunderstorm = true;
      }
      return { token, category: 'Weather', meaning: text };
    }

    const wxRegex = /^(-|\+|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+)$/;
    const match = token.match(wxRegex);
    if (!match) return null;

    const intensityRaw = match[1];
    const descriptorRaw = match[2];
    const codesStr = match[3];

    if (descriptorRaw === 'TS') {
      if (intensityRaw === 'VC') {
        state.hasNearbyThunderstorm = true;
      } else {
        state.hasThunderstorm = true;
      }
    }

    const parts = [];
    if (intensityRaw === '-') parts.push('Light');
    else if (intensityRaw === '+') parts.push('Heavy');
    else if (intensityRaw === 'VC') parts.push('In the vicinity:');

    if (descriptorRaw && WX_DESCRIPTORS[descriptorRaw]) {
      parts.push(WX_DESCRIPTORS[descriptorRaw]);
    }

    // Split the remaining phenomena string into 2-letter chunks
    const phenomenaNames = [];
    for (let i = 0; i < codesStr.length; i += 2) {
      const code = codesStr.slice(i, i + 2);
      if (WX_PHENOMENA[code]) phenomenaNames.push(WX_PHENOMENA[code]);
    }
    if (phenomenaNames.length > 0) {
      parts.push(phenomenaNames.join(' and '));
    }

    const rawSentence = parts.join(' ');
    const meaning = rawSentence.charAt(0).toUpperCase() + rawSentence.slice(1);
    state.weather.push(rawSentence.toLowerCase());

    return { token, category: 'Weather', meaning };
  }

  /**
   * Decodes cloud layers, missing cloud data (///), vertical visibility, and clear-sky indicators:
   *   FEW030, SCT025CB, BKN012TCU, OVC008, BKN025///, ///025, //////, VV002, VV///, NSC, SKC, CLR, NCD
   *
   * Regex: /^(FEW|SCT|BKN|OVC|\/\/\/)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/
   *   (FEW|SCT|BKN|OVC|\/\/\/) -> group 1: cloud coverage amount (or /// if unavailable)
   *   (\d{3}|\/\/\/)           -> group 2: height in hundreds of feet (or /// if unavailable)
   *   (CB|TCU|\/\/\/)?         -> group 3 (optional): CB/TCU cloud type (or /// if unavailable)
   */
  function decodeClouds(token, state) {
    if (CLEAR_SKY_CODES[token]) {
      state.clouds.push({ cover: token, heightFt: null, type: null });
      return { token, category: 'Clouds', meaning: CLEAR_SKY_CODES[token] };
    }

    // Vertical visibility (e.g. VV002 -> obscured sky at 200 ft, VV/// -> unavailable)
    const vvMatch = token.match(/^VV(\d{3}|\/\/\/)$/);
    if (vvMatch) {
      if (vvMatch[1] === '///') {
        state.clouds.push({ cover: 'VV', heightFt: null, type: null });
        state.hasMissingData = true;
        return {
          token,
          category: 'Clouds',
          meaning: 'Vertical visibility not reported (missing data)',
        };
      }
      const heightFt = parseInt(vvMatch[1], 10) * 100;
      state.clouds.push({ cover: 'VV', heightFt, type: null });
      return {
        token,
        category: 'Clouds',
        meaning: `Vertical visibility ${heightFt.toLocaleString('en-US')} feet (sky obscured)`,
      };
    }

    const match = token.match(/^(FEW|SCT|BKN|OVC|\/\/\/)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/);
    if (!match) return null;

    const cover = match[1];
    const heightRaw = match[2];
    const type = match[3] || null;
    const heightFt = heightRaw === '///' ? null : parseInt(heightRaw, 10) * 100;

    if (cover === '///' || heightRaw === '///' || type === '///') {
      state.hasMissingData = true;
    }

    state.clouds.push({ cover, heightFt, type });

    const coverText = cover === '///' ? 'Cloud amount not reported' : CLOUD_COVER[cover];
    let meaning;
    if (heightFt === null) {
      meaning = `${coverText} (height not reported)`;
    } else {
      meaning = `${coverText} at ${heightFt.toLocaleString('en-US')} feet above the airport`;
    }

    if (type === '///') {
      meaning += ' — cloud type not reported';
    } else if (type && CLOUD_TYPES[type]) {
      meaning += ` — ${CLOUD_TYPES[type]}`;
    }

    return { token, category: 'Clouds', meaning };
  }

  /**
   * Decodes temperature and dew point pairs: 28/18, M02/M05, 04/M01.
   *
   * Regex: /^(M?\d{2})\/(M?\d{2})$/
   *   (M?\d{2}) -> group 1: optional "M" (minus) + 2-digit temperature in °C
   *   \/        -> literal slash "/" separating temp and dew point
   *   (M?\d{2}) -> group 2: optional "M" (minus) + 2-digit dew point in °C
   */
  function decodeTempDew(token, state) {
    const match = token.match(/^(M?\d{2})\/(M?\d{2})$/);
    if (!match) return null;
    const tempC = parseMetarTemp(match[1]);
    const dewC = parseMetarTemp(match[2]);
    state.tempC = tempC;
    state.dewC = dewC;
    return {
      token,
      category: 'Temp / Dew Point',
      meaning: `Temperature ${tempC}°C, dew point ${dewC}°C`,
    };
  }

  /**
   * Decodes air pressure / altimeter setting:
   *   Q1013 -> 1013 hPa (ICAO / metric)
   *   A2992 -> 29.92 inHg (US inches of mercury)
   *
   * Regex: /^([QA])(\d{4})$/
   *   ([QA])  -> group 1: "Q" for QNH in hPa, or "A" for altimeter in inHg
   *   (\d{4}) -> group 2: 4-digit pressure value
   */
  function decodePressure(token, state) {
    const match = token.match(/^([QA])(\d{4})$/);
    if (!match) return null;
    const system = match[1];
    const digits = match[2];

    if (system === 'Q') {
      const hpa = parseInt(digits, 10);
      state.pressureHpa = hpa;
      return {
        token,
        category: 'Pressure / Altimeter',
        meaning: `${hpa} hPa (QNH sea-level pressure)`,
      };
    }

    const inHg = (parseInt(digits, 10) / 100).toFixed(2);
    state.pressureInHg = inHg;
    return {
      token,
      category: 'Pressure / Altimeter',
      meaning: `${inHg} inHg (altimeter setting)`,
    };
  }

  // --------------------------------------------------------------------------
  // 5. Flying-Conditions Badge Calculator (Simplified US Rules)
  // --------------------------------------------------------------------------

  /**
   * Calculates flying condition category using simplified US rules:
   * - RED:    visibility < 5 km, lowest BKN/OVC/VV < 1,000 ft, or thunderstorm (TS).
   * - YELLOW: visibility 5–8 km (or 3–5 SM inclusive, so 5SM is YELLOW),
   *           lowest BKN/OVC/VV 1,000–3,000 ft, or nearby thunderstorm (VCTS).
   * - CHECK (grey): missing visibility/clouds, /// missing data, or unrecognized token.
   * - GREEN:  visibility > 8 km (or CAVOK) AND no BKN/OVC/VV ceiling <= 3,000 ft.
   */
  function calculateConditions(state) {
    // Find lowest ceiling (BKN, OVC, or VV)
    let lowestCeilingFt = null;
    for (const c of state.clouds) {
      if ((c.cover === 'BKN' || c.cover === 'OVC' || c.cover === 'VV') && c.heightFt !== null) {
        if (lowestCeilingFt === null || c.heightFt < lowestCeilingFt) {
          lowestCeilingFt = c.heightFt;
        }
      }
    }

    const vis = state.isCavok ? Math.max(state.visibilityKm || 0, 10) : state.visibilityKm;
    const reasons = [];

    // Check RED first (worst-case wins)
    const redVis = vis !== null && vis < 5;
    const redCeil = lowestCeilingFt !== null && lowestCeilingFt < 1000;
    const redTs = Boolean(state.hasThunderstorm);
    if (redVis || redCeil || redTs) {
      if (redVis) reasons.push(`visibility is low (${formatKm(vis)} km, below 5 km)`);
      if (redCeil) reasons.push(`low cloud ceiling at ${lowestCeilingFt.toLocaleString('en-US')} ft (below 1,000 ft)`);
      if (redTs) reasons.push('thunderstorm reported at the airport');
      return {
        level: 'RED',
        label: 'IFR / Low',
        cssClass: 'badgered',
        reason: `Red because ${reasons.join(' and ')}.`,
      };
    }

    // Check YELLOW next (5SM is ~8.05 km, so check SM range explicitly to include exact 5SM)
    const yellowSm = state.visibilitySm !== null && state.visibilitySm !== undefined && state.visibilitySm >= 3 && state.visibilitySm <= 5;
    const yellowVis = vis !== null && ((vis >= 5 && vis <= 8) || yellowSm);
    const yellowCeil = lowestCeilingFt !== null && lowestCeilingFt >= 1000 && lowestCeilingFt <= 3000;
    const yellowVcts = Boolean(state.hasNearbyThunderstorm);
    if (yellowVis || yellowCeil || yellowVcts) {
      if (yellowSm) {
        reasons.push(`visibility is ${formatKm(state.visibilitySm)} SM (~${formatKm(vis)} km, between 3 and 5 SM)`);
      } else if (yellowVis) {
        reasons.push(`visibility is ${formatKm(vis)} km (between 5 and 8 km)`);
      }
      if (yellowCeil) reasons.push(`lowest broken/overcast ceiling is ${lowestCeilingFt.toLocaleString('en-US')} ft (1,000–3,000 ft)`);
      if (yellowVcts) reasons.push('thunderstorm reported in the vicinity (VCTS)');
      return {
        level: 'YELLOW',
        label: 'Marginal VFR',
        cssClass: 'badge-yellow',
        reason: `Yellow because ${reasons.join(' and ')}.`,
      };
    }

    // Never show GREEN if visibility/clouds are missing, /// data exists, or a token is unrecognized
    const checkReasons = [];
    if (!state.isCavok && vis === null) checkReasons.push('visibility information is missing');
    if (!state.isCavok && state.clouds.length === 0) checkReasons.push('cloud information is missing');
    if (state.hasMissingData) checkReasons.push('some cloud/visibility data is unavailable (///)');
    if (state.hasUnknownToken) checkReasons.push('some token(s) could not be recognized');

    if (checkReasons.length > 0) {
      return {
        level: 'CHECK',
        label: 'Check report',
        cssClass: 'badge-grey',
        reason: `Check report because ${checkReasons.join(' and ')}.`,
      };
    }

    // Otherwise GREEN
    const visNote = state.isCavok
      ? 'CAVOK (visibility 10 km or more)'
      : `visibility is ${formatKm(vis)} km (> 8 km)`;
    const ceilNote = lowestCeilingFt !== null
      ? `lowest ceiling is ${lowestCeilingFt.toLocaleString('en-US')} ft (> 3,000 ft)`
      : 'no broken/overcast layer at or below 3,000 ft';

    return {
      level: 'GREEN',
      label: 'VFR — Good',
      cssClass: 'badge-green',
      reason: `Green because ${visNote} and ${ceilNote}.`,
    };
  }

  // --------------------------------------------------------------------------
  // 6. Natural-Language Summary Builder
  // --------------------------------------------------------------------------

  /**
   * Produces a concise plain-English summary sentence from decoded state.
   * Example for "VAPO 230530Z 09005KT 6000 FEW030":
   *   "Light easterly wind, moderate visibility, only a few clouds."
   */
  function buildSummary(state) {
    const phrases = [];

    // Wind phrase
    if (state.wind) {
      if (state.wind.calm) {
        phrases.push('calm wind');
      } else {
        let strength = 'light';
        if (state.wind.speedKt >= 25) strength = 'strong';
        else if (state.wind.speedKt >= 16) strength = 'breezy';
        else if (state.wind.speedKt >= 10) strength = 'moderate';

        const dir = state.wind.variable
          ? 'variable'
          : state.wind.compass
            ? state.wind.compass.adj
            : '';
        let windText = `${strength} ${dir} wind`.replace(/\s+/g, ' ').trim();
        if (state.wind.gustKt) {
          windText += ` with gusts to ${state.wind.gustKt} kt`;
        }
        phrases.push(windText);
      }
    }

    // Visibility phrase
    if (state.isCavok) {
      phrases.push('excellent visibility');
    } else if (state.visibilityKm !== null) {
      if (state.visibilityKm > 8) phrases.push('good visibility');
      else if (state.visibilityKm >= 5) phrases.push('moderate visibility');
      else phrases.push('poor visibility');
    }

    // Weather phrase (if present)
    if (state.weather.length > 0) {
      phrases.push(state.weather.join(', '));
    }

    // Clouds phrase
    if (state.clouds.length > 0) {
      const covers = state.clouds.map((c) => c.cover);
      if (covers.includes('VV')) {
        phrases.push('obscured sky');
      } else if (covers.includes('OVC')) {
        phrases.push('overcast skies');
      } else if (covers.includes('BKN')) {
        phrases.push('mostly cloudy skies');
      } else if (covers.includes('SCT')) {
        phrases.push('scattered clouds');
      } else if (covers.includes('FEW')) {
        phrases.push('only a few clouds');
      } else {
        phrases.push('clear skies');
      }
    } else if (state.isCavok) {
      phrases.push('no significant clouds');
    }

    if (phrases.length === 0) {
      return 'Unable to build a plain-English summary from the provided text.';
    }

    const sentence = phrases.join(', ');
    return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
  }

  // --------------------------------------------------------------------------
  // 7. Main Public Decoder Function
  // --------------------------------------------------------------------------

  /**
   * Decodes a full raw METAR string.
   *
   * @param {string} rawMetar - Raw METAR text.
   * @returns {{
   *   raw: string,
   *   tokens: Array<{token: string, category: string, meaning: string}>,
   *   condition: {level: string, label: string, cssClass: string, reason: string},
   *   summary: string,
   *   icao: string|null,
   *   airportName: string|null
   * }}
   */
  function decode(rawMetar, options) {
    const tokens = tokenize(rawMetar);
    const state = {
      icao: null,
      airportName: null,
      obsTime: null,
      wind: null,
      visibilityKm: null,
      visibilitySm: null,
      isCavok: false,
      weather: [],
      clouds: [],
      tempC: null,
      dewC: null,
      pressureHpa: null,
      pressureInHg: null,
      hasThunderstorm: false,
      hasNearbyThunderstorm: false,
      hasMissingData: false,
      hasUnknownToken: false,
    };

    const decodedTokens = [];
    let inRemarks = false;
    let inForecast = false;

    for (let i = 0; i < tokens.length; i += 1) {
      // Combine split mixed-fraction US visibility like "1" + "1/2SM" -> "1 1/2SM"
      let token = tokens[i];
      if (
        /^\d+$/.test(token) &&
        i + 1 < tokens.length &&
        /^(P|M)?(\d+)\/(\d+)SM$/.test(tokens[i + 1])
      ) {
        token = `${token} ${tokens[i + 1]}`;
        i += 1;
      }

      // Once we hit RMK, treat it and every following token as remarks
      if (token === 'RMK') {
        inRemarks = true;
        decodedTokens.push({
          token,
          category: 'Extra / Remarks',
          meaning: 'Start of remarks section',
        });
        continue;
      }

      if (inRemarks) {
        decodedTokens.push({
          token,
          category: 'Extra / Remarks',
          meaning: 'Remark / supplemental information',
        });
        continue;
      }

      // Forecast change groups (TEMPO / BECMG): do not overwrite current conditions
      if (token === 'TEMPO' || token === 'BECMG') {
        inForecast = true;
        decodedTokens.push({
          token,
          category: 'Forecast',
          meaning:
            token === 'TEMPO'
              ? 'Temporary weather change expected (forecast)'
              : 'Gradual change (becoming) expected (forecast)',
        });
        continue;
      }

      if (inForecast) {
        const forecastState = {
          icao: null,
          airportName: null,
          obsTime: null,
          wind: null,
          visibilityKm: null,
          visibilitySm: null,
          isCavok: false,
          weather: [],
          clouds: [],
          tempC: null,
          dewC: null,
          pressureHpa: null,
          pressureInHg: null,
          hasThunderstorm: false,
          hasNearbyThunderstorm: false,
          hasMissingData: false,
          hasUnknownToken: false,
        };
        const fcResult =
          decodeTime(token) ||
          decodeWind(token, forecastState) ||
          decodeWindVariation(token) ||
          decodeRvr(token) ||
          decodeVisibility(token, forecastState) ||
          decodeWeather(token, forecastState) ||
          decodeClouds(token, forecastState) ||
          decodeTempDew(token, forecastState) ||
          decodePressure(token, forecastState) || {
            token,
            category: 'Forecast',
            meaning: 'Forecast / supplemental information',
          };
        decodedTokens.push({
          token: fcResult.token,
          category: 'Forecast',
          meaning: fcResult.meaning,
        });
        continue;
      }

      // First token (if 4 uppercase letters) is the ICAO station identifier
      if (i === 0) {
        const icaoResult = decodeIcao(token, state);
        if (icaoResult) {
          decodedTokens.push(icaoResult);
          continue;
        }
      }

      // Try each decoder in typical METAR order
      const matched =
        decodeTime(token, state) ||
        decodeWind(token, state) ||
        decodeWindVariation(token) ||
        decodeRvr(token) ||
        decodeVisibility(token, state) ||
        decodeWeather(token, state) ||
        decodeClouds(token, state) ||
        decodeTempDew(token, state) ||
        decodePressure(token, state);

      if (matched) {
        decodedTokens.push(matched);
      } else {
        const isKnownMeta =
          token === 'NOSIG' ||
          token === 'AUTO' ||
          token === 'COR' ||
          token === 'RTD';
        if (!isKnownMeta) {
          state.hasUnknownToken = true;
        }
        decodedTokens.push({
          token,
          category: 'Extra / Remarks',
          meaning:
            token === 'NOSIG'
              ? 'No significant change expected in the next 2 hours'
              : token === 'AUTO'
                ? 'Automated weather observation'
                : 'Unrecognized / supplemental token',
        });
      }
    }

    const condition = calculateConditions(state);
    const summary = buildSummary(state);
    const reportAge = state.obsTime
      ? getReportAge(state.obsTime, options && options.now)
      : null;

    return {
      raw: tokens.join(' '),
      tokens: decodedTokens,
      condition,
      summary,
      reportAge,
      icao: state.icao,
      airportName: state.airportName,
    };
  }

  // Expose clean public API on window.MetarDecoder
  global.MetarDecoder = {
    AIRPORTS,
    tokenize,
    decode,
    getReportAge,
    calculateConditions,
    buildSummary,
  };
})(window);
