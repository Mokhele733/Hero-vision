import { scoreSetup } from './vision-chip.mjs';

export const SCREENSHOT_MARKET = 'VOLATILITY 25 INDEX';
const TIMEFRAME = 'M5';
const BAR_SECONDS = 300;
const RECOVERY_WINDOW = 50;
const REVIEW_HALF_WIDTH = .003;
const MIN_TIMESTAMP = Date.UTC(2000, 0, 1) / 1000;

export function supportsScreenshotResearch(chip) {
  return chip?.research_only === true && chip.strategy_id === 'smc_bos'
    && chip.supported_setups?.some(({ market, timeframe }) => market === SCREENSHOT_MARKET && timeframe === TIMEFRAME);
}

export function readUtcMinute(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value + ':00Z');
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 16) === value
    ? timestamp / 1000 : NaN;
}

export function reviewScreenshotScore(score, cutoffLogit, halfWidth = REVIEW_HALF_WIDTH) {
  const cutoff = 1 / (1 + Math.exp(-cutoffLogit));
  const lower = Math.max(0, cutoff - halfWidth);
  const upper = Math.min(1, cutoff + halfWidth);
  // The endpoints are inclusive. Allow one machine epsilon for the conversion from logit.
  const decision = score < lower - Number.EPSILON ? 'skip'
    : score > upper + Number.EPSILON ? 'pass' : 'inconclusive';
  return { decision, review_zone: { lower, cutoff, upper } };
}

export function verifyClosedCandleResult(chip, signalOpenUtc, evidence) {
  if (!evidence || evidence.format !== 'hero_screenshot_verification' || evidence.version !== 1
      || evidence.source !== 'Deriv-Demo' || evidence.research_only !== true || evidence.candle_count !== 240
      || evidence.strategy_id !== 'smc_bos' || evidence.market !== SCREENSHOT_MARKET || evidence.timeframe !== TIMEFRAME) {
    throw new Error('Select a Volatility 25 M5 research verification file exported by Hero Trading Bot.');
  }
  if (evidence.signal_open_utc !== signalOpenUtc) {
    throw new Error('The Bot result is for a different signal candle open UTC.');
  }
  if (!supportsScreenshotResearch(chip) || !chip.payload_sha256 || evidence.chip_payload_sha256 !== chip.payload_sha256) {
    throw new Error('The Bot result uses a different Brain Chip. Load the same research chip in both apps.');
  }
  if (evidence.status === 'no_setup' && !['inputs', 'score', 'decision'].some((key) => Object.hasOwn(evidence, key))) {
    return { status: 'no_setup' };
  }
  if (evidence.status !== 'scored' || !Number.isFinite(evidence.score) || evidence.score < 0 || evidence.score > 1) {
    throw new Error('The Bot result is missing a valid score.');
  }
  const result = scoreSetup(chip, evidence);
  if (result.decision !== evidence.decision || Math.abs(result.score - evidence.score) > 1e-14) {
    throw new Error('The Bot score or decision does not match the exported inputs.');
  }
  return { status: 'verified', ...result };
}

function chartAxis({ data, width, height }, ticks) {
  const gray = (x, y) => {
    const i = (width * y + x) * 4;
    const channels = [data[i], data[i + 1], data[i + 2]];
    return Math.min(...channels) >= 100 && Math.max(...channels) - Math.min(...channels) <= 12;
  };
  const [leftTick, rightTick] = ticks;
  const edge = Math.max(1, Math.round((rightTick.x - leftTick.x) / 80));
  const tickXs = (x, y) => {
    const found = [];
    for (let candidate = x - 5; candidate <= x + 5; candidate++) {
      if (candidate < 2 || candidate >= width - 2) continue;
      if (gray(candidate, y + 1) && gray(candidate, y + 2) && gray(candidate, y + 3)
        && !gray(candidate - 1, y + 2) && !gray(candidate + 1, y + 2)) found.push(candidate);
    }
    return found;
  };
  for (let y = height - 8; y >= Math.floor(height * .78); y--) {
    let hits = 0;
    let probes = 0;
    for (let x = leftTick.x; x <= rightTick.x; x += edge) {
      if (gray(x, y)) hits++;
      probes++;
    }
    if (hits < probes * .93) continue;
    const snapped = ticks.map(({ x }) => tickXs(x, y));
    if (snapped.some((choices) => choices.length !== 1)) continue;
    let right = snapped[1][0];
    while (right + 1 < width && gray(right + 1, y)) right++;
    return { y, firstX: snapped[0][0], secondX: snapped[1][0], right };
  }
  throw new Error('Both anchors must be visible ticks on the same MT5 time axis.');
}

// These exact colors describe the native PNG capture preset. Matching them
// avoids treating antialiased text and chart overlays as candle pixels.
function candleColor(data, i) {
  if (data[i] === 0 && data[i + 1] === 255 && data[i + 2] === 255) return 1;
  if (data[i] === 255 && data[i + 1] === 20 && data[i + 2] === 147) return -1;
  return 0;
}

function recoverCandle(image, x, clipY, step, time) {
  const { data, width, height } = image;
  const radius = Math.floor((step - 1) / 2);
  const minimumBody = Math.max(3, Math.floor(step * .4));
  let wickTop = null;
  let wickBottom = null;
  let bodyTop = null;
  let bodyBottom = null;
  let direction = 0;
  for (let y = 2; y < clipY; y++) {
    const row = (y * width + x) * 4;
    const center = candleColor(data, row);
    let colored = 0;
    for (let offset = -radius; offset <= radius; offset++) {
      const color = candleColor(data, row + offset * 4);
      if (color) {
        if (color !== center) return null;
        colored++;
      }
    }
    if (!center) continue;
    if (direction && center !== direction) return null;
    if (wickBottom !== null && wickBottom !== y - 1) return null;
    direction = center;
    wickTop ??= y;
    wickBottom = y;
    if (colored >= minimumBody) {
      if (bodyBottom !== null && bodyBottom !== y - 1) return null;
      bodyTop ??= y;
      bodyBottom = y;
    }
  }
  if (bodyTop === null || wickTop === 2 || wickBottom === clipY - 1) return null;
  // Invert the price axis. Its origin and scale cancel out in the model ratios.
  const open = height - (direction > 0 ? bodyBottom : bodyTop);
  const close = height - (direction > 0 ? bodyTop : bodyBottom);
  return { time, open, high: height - wickTop, low: height - wickBottom, close };
}

function screenshotSetup(bars) {
  const signal = bars.at(-1);
  const previous = bars.at(-2);
  let swingHigh = null;
  let swingLow = null;
  for (let i = 2; i < bars.length - 3; i++) {
    const neighborhood = [bars[i - 2], bars[i - 1], bars[i + 1], bars[i + 2]];
    if (neighborhood.every(({ high }) => bars[i].high > high)) swingHigh = bars[i].high;
    if (neighborhood.every(({ low }) => bars[i].low < low)) swingLow = bars[i].low;
  }
  const atr = Math.max(1e-9, bars.slice(-14).reduce((sum, bar, i) => {
    const prior = bars[bars.length - 15 + i];
    return sum + Math.max(bar.high - bar.low, Math.abs(bar.high - prior.close), Math.abs(bar.low - prior.close));
  }, 0) / 14);
  const prior = bars.slice(-16, -1);
  const tail = bars.slice(-3);
  let direction, sweep, displacement;
  if (swingHigh !== null && previous.close <= swingHigh && signal.close > swingHigh && signal.close - swingHigh >= .35 * atr) {
    direction = 1;
    sweep = Math.min(...tail.map((bar) => bar.low)) < Math.min(...prior.map((bar) => bar.low));
    displacement = signal.close - Math.max(...prior.map((bar) => bar.high));
  } else if (swingLow !== null && previous.close >= swingLow && signal.close < swingLow && swingLow - signal.close >= .35 * atr) {
    direction = -1;
    sweep = Math.max(...tail.map((bar) => bar.high)) > Math.max(...prior.map((bar) => bar.high));
    displacement = Math.min(...prior.map((bar) => bar.low)) - signal.close;
  } else {
    return null;
  }
  const hour = new Date(signal.time * 1000).getUTCHours();
  const session = hour >= 12 && hour < 16 ? 3 : hour >= 16 && hour < 21 ? 2 : hour >= 7 && hour < 12 ? 1 : 0;
  return {
    direction,
    inputs: {
      body_ratio: Number((Math.abs(signal.close - signal.open) / Math.max(signal.high - signal.low, 1e-9)).toFixed(6)),
      sweep_occurred: Number(sweep),
      rr_ratio: 2.5,
      bos_displacement_atr: Number(Math.min(10, Math.max(0, displacement / atr)).toFixed(6)),
      session_id: session,
    },
  };
}

export function scoreResearchScreenshot(image, ticks, signal, chip) {
  if (!supportsScreenshotResearch(chip)) throw new Error('A research-only Volatility 25 M5 Brain Chip is required.');
  if (!image || image.width < 220 || image.height < 160) throw new Error('Use a full MT5 chart PNG with a visible time axis.');
  const validTime = (time) => Number.isSafeInteger(time) && time >= MIN_TIMESTAMP && time % BAR_SECONDS === 0;
  if (ticks.length !== 2 || !validTime(signal) || !ticks.every(({ x, time }) =>
    Number.isInteger(x) && x >= 2 && x < image.width - 2 && validTime(time))) {
    throw new Error('Enter two tick positions and valid UTC times on the M5 grid.');
  }
  const [first, second] = ticks;
  if (second.x <= first.x || second.time - first.time < BAR_SECONDS * 3) {
    throw new Error('Enter the left tick first and the right tick at least 15 minutes later.');
  }
  const axis = chartAxis(image, ticks);
  const tickBars = (second.time - first.time) / BAR_SECONDS;
  const step = Math.round((axis.secondX - axis.firstX) / tickBars);
  if (step < 4 || step > 80 || axis.secondX - axis.firstX !== step * tickBars) {
    throw new Error('The verified ticks do not define a consistent native M5 candle grid.');
  }
  const firstRecovery = signal - (RECOVERY_WINDOW - 1) * BAR_SECONDS;
  const window = { signal, first: firstRecovery, count: RECOVERY_WINDOW };
  if (firstRecovery < first.time || signal > second.time) {
    return { status: 'skipped', reason: 'The verified ticks must bracket all 50 candles through the signal.', window };
  }
  const signalX = axis.firstX + ((signal - first.time) / BAR_SECONDS) * step;
  const nextX = signalX + step;
  const candles = [];
  const missing = [];
  for (let i = 0; i < RECOVERY_WINDOW; i++) {
    const x = signalX - (RECOVERY_WINDOW - 1 - i) * step;
    const time = firstRecovery + i * BAR_SECONDS;
    const candle = recoverCandle(image, x, axis.y, step, time);
    if (candle) candles.push(candle);
    else missing.push(time);
  }
  if (missing.length) {
    return { status: 'skipped', reason: 'Missing or ambiguous candles in the recovery window.', window, missing, candles };
  }
  // The next candle's presence verifies the signal closed. Its OHLC is excluded.
  if (nextX + step / 2 >= axis.right || !recoverCandle(image, nextX, axis.y, step, signal + BAR_SECONDS)) {
    return { status: 'skipped', reason: 'The screenshot must show a candle after the signal to verify closure.', window, candles };
  }
  const setup = screenshotSetup(candles);
  if (!setup) {
    return { status: 'skipped', reason: 'Recovered candles did not confirm a BOS on the selected signal.', window, candles };
  }
  const { score } = scoreSetup(chip, { strategy_id: chip.strategy_id, market: SCREENSHOT_MARKET,
    timeframe: TIMEFRAME, inputs: setup.inputs });
  return { status: 'scored', window, candles, ...setup, score, ...reviewScreenshotScore(score, chip.model.cutoff_logit) };
}
