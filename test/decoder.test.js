/**
 * Unit tests for public/decoder.js using Node's built-in test runner.
 * Run with: npm test
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

// Load the browser-style decoder.js inside an isolated VM context
const decoderPath = path.join(__dirname, '..', 'public', 'decoder.js');
const decoderSource = fs.readFileSync(decoderPath, 'utf8');
const context = { window: {} };
vm.runInNewContext(decoderSource, context);
const MetarDecoder = context.window.MetarDecoder;

describe('METAR Decoder bug fixes', () => {
  it('1a. TS and +TSRA give RED badge', () => {
    const tsOnly = MetarDecoder.decode('VAPO 241000Z 27010KT 9999 TS FEW030 28/20 Q1010');
    assert.equal(tsOnly.condition.level, 'RED');
    assert.equal(tsOnly.condition.cssClass, 'badgered');
    assert.match(tsOnly.condition.reason, /thunderstorm/i);

    const plusTsra = MetarDecoder.decode('VABB 241000Z 24015KT 9999 +TSRA SCT035 27/24 Q1008');
    assert.equal(plusTsra.condition.level, 'RED');
    assert.equal(plusTsra.condition.cssClass, 'badgered');
  });

  it('1b. VCTS gives at least YELLOW badge', () => {
    const vctsClear = MetarDecoder.decode('VIDP 241000Z 27008KT 9999 VCTS FEW040 30/22 Q1012');
    assert.equal(vctsClear.condition.level, 'YELLOW');
    assert.equal(vctsClear.condition.cssClass, 'badge-yellow');
    assert.match(vctsClear.condition.reason, /VCTS|vicinity/i);

    const vctsLowVis = MetarDecoder.decode('VIDP 241000Z 27008KT 2000 VCTS OVC005 30/22 Q1012');
    assert.equal(vctsLowVis.condition.level, 'RED');
  });

  it('2. Decodes BKN025///, ///025, and VV/// and never treats missing data as GREEN', () => {
    const bknMissingType = MetarDecoder.decode('EDDF 241000Z 24010KT 9999 BKN025/// 10/08 Q1015');
    assert.equal(bknMissingType.condition.level, 'YELLOW');
    const bknToken = bknMissingType.tokens.find((t) => t.token === 'BKN025///');
    assert.ok(bknToken);
    assert.equal(bknToken.category, 'Clouds');
    assert.match(bknToken.meaning, /2,500/);

    const missingCover = MetarDecoder.decode('EDDF 241000Z 24010KT 9999 ///025 10/08 Q1015');
    assert.equal(missingCover.condition.level, 'CHECK');
    assert.equal(missingCover.condition.cssClass, 'badge-grey');
    assert.equal(missingCover.condition.label, 'Check report');
    const coverToken = missingCover.tokens.find((t) => t.token === '///025');
    assert.ok(coverToken);
    assert.equal(coverToken.category, 'Clouds');

    const vvMissing = MetarDecoder.decode('BGBW 241000Z 06010KT 9999 VV/// M02/M04 Q1002');
    assert.equal(vvMissing.condition.level, 'CHECK');
    assert.equal(vvMissing.condition.cssClass, 'badge-grey');
    const vvToken = vvMissing.tokens.find((t) => t.token === 'VV///');
    assert.ok(vvToken);
    assert.equal(vvToken.category, 'Clouds');
  });

  it('3. TEMPO and BECMG tokens are labeled Forecast and do not affect current conditions', () => {
    const tempoReport = MetarDecoder.decode(
      'VAPO 241000Z 09005KT 9999 FEW040 28/18 Q1014 TEMPO 1200 +TSRA OVC004'
    );
    assert.equal(tempoReport.condition.level, 'GREEN');
    const tempoMarker = tempoReport.tokens.find((t) => t.token === 'TEMPO');
    assert.equal(tempoMarker.category, 'Forecast');
    const fcTsra = tempoReport.tokens.find((t) => t.token === '+TSRA');
    assert.equal(fcTsra.category, 'Forecast');

    const becmgReport = MetarDecoder.decode(
      'VIDP 241000Z 27008KT 9999 FEW040 28/16 Q1014 BECMG 3000 BR BKN008'
    );
    assert.equal(becmgReport.condition.level, 'GREEN');
    const becmgMarker = becmgReport.tokens.find((t) => t.token === 'BECMG');
    assert.equal(becmgMarker.category, 'Forecast');
    const fcCeil = becmgReport.tokens.find((t) => t.token === 'BKN008');
    assert.equal(fcCeil.category, 'Forecast');
  });

  it('4. 5SM exactly gives YELLOW badge', () => {
    const report = MetarDecoder.decode('KJFK 241051Z 31010KT 5SM FEW050 04/M02 A3012');
    assert.equal(report.condition.level, 'YELLOW');
    assert.equal(report.condition.cssClass, 'badge-yellow');
    assert.match(report.condition.reason, /5 SM/);
  });

  it('5. Missing visibility, missing clouds, or unknown token gives grey Check report (never GREEN)', () => {
    const noVis = MetarDecoder.decode('VAPO 241000Z 09005KT FEW040 28/18 Q1014');
    assert.equal(noVis.condition.level, 'CHECK');
    assert.equal(noVis.condition.cssClass, 'badge-grey');
    assert.equal(noVis.condition.label, 'Check report');

    const noClouds = MetarDecoder.decode('VAPO 241000Z 09005KT 9999 28/18 Q1014');
    assert.equal(noClouds.condition.level, 'CHECK');
    assert.equal(noClouds.condition.cssClass, 'badge-grey');

    const unknownToken = MetarDecoder.decode('VAPO 241000Z 09005KT 9999 XYZQQ FEW040 28/18 Q1014');
    assert.equal(unknownToken.condition.level, 'CHECK');
    assert.equal(unknownToken.condition.cssClass, 'badge-grey');

    // CAVOK still gives GREEN even without an explicit cloud token
    const cavok = MetarDecoder.decode('VABB 241000Z 00000KT CAVOK 30/22 Q1010');
    assert.equal(cavok.condition.level, 'GREEN');
    assert.equal(cavok.condition.cssClass, 'badge-green');
  });
});
