// Shared portable Brain Chip reader used by Hero Vision and the parity harness.
const INPUTS = {
  body_ratio: [0, 1],
  sweep_occurred: [0, 1],
  rr_ratio: [0.5, 10],
  bos_displacement_atr: [0, 10],
  session_id: [0, 3],
};
const TIMEFRAMES = new Set(['M1', 'M5', 'M15', 'H1']);

function require(condition, message) {
  if (!condition) throw new Error(message);
}

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
const fields = (value, ...keys) => object(value) && Object.keys(value).length === keys.length
  && keys.every((key) => Object.hasOwn(value, key));

function isoDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)
      || value.startsWith('0000-') || value.length !== 10) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parse(text) {
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error('Invalid Brain Chip JSON.');
  }
  require(object(result), 'Brain Chip JSON must contain an object.');
  return result;
}

function validateModel(chip, inputs) {
  require(Array.isArray(inputs) && inputs.length === Object.keys(INPUTS).length
    && new Set(inputs).size === inputs.length && inputs.every(
      (name) => typeof name === 'string' && Object.hasOwn(INPUTS, name)),
  'Unsupported model inputs. Expected exactly the five SMC BOS inputs.');
  const { scaler, model } = chip;
  require(object(scaler) && object(model) && model.type === 'logistic_linear',
    'Unsupported Brain Chip model. Expected logistic_linear with a scaler.');
  for (const [name, values, low, high] of [
    ['means', scaler.mean, -1e6, 1e6], ['scales', scaler.scale, 1e-6, 1e6],
    ['weights', model.weights, -1e6, 1e6],
  ]) {
    require(Array.isArray(values) && values.length === inputs.length
      && values.every((value) => number(value, low, high)), `Invalid model ${name}.`);
  }
  require(number(model.bias, -1e6, 1e6), 'Invalid model bias.');
}

export async function loadChip(text, verifyLegacy) {
  const encoder = new TextEncoder();
  require(encoder.encode(text).byteLength <= 2 * 1024 * 1024, 'Brain Chip exceeds the 2 MiB limit.');
  require(!text.startsWith('PK\u0003\u0004'), 'Legacy replica ZIP is unsupported here. Select an SMC JSON Brain Chip.');
  const outer = parse(text);
  let chip;
  if (outer.schema === 'hero_vision_smc_v1') {
    require(outer.chip_type === 'HERO_VISION_SMC_BRAIN_CHIP', 'Unsupported legacy chip type.');
    require(outer.strategy_id === 'smc_bos', 'Unsupported Brain Chip strategy. Expected smc_bos.');
    require(Number.isSafeInteger(outer.historical_files_trained) && outer.historical_files_trained >= 6,
      'Legacy Brain Chip must list at least six historical files.');
    validateModel(outer, outer.features);
    const cutoff = outer.model.confidence_threshold ?? 0.58;
    require(typeof cutoff === 'number' && cutoff > 0 && cutoff < 1, 'Invalid legacy confidence threshold.');
    require(typeof verifyLegacy === 'function', 'Legacy chip verification is unavailable in this build.');
    const integrity = await verifyLegacy(outer, text);
    require(integrity === 'VERIFIED' || integrity === 'SIGNED',
      'Legacy Brain Chip integrity check failed (SHA-256 mismatch or verification unavailable).');
    chip = { ...outer, inputs: outer.features, legacy_cutoff: cutoff };
  } else {
    require(outer.format === 'hero_brain_chip',
      'Unsupported Brain Chip format. Use a portable JSON chip or a legacy Hero Vision SMC JSON chip.');
    require(outer.version === 1, 'Unsupported Brain Chip version. This importer supports version 1.');
    require(fields(outer, 'format', 'version', 'payload', 'sha256')
      && typeof outer.payload === 'string' && typeof outer.sha256 === 'string'
      && outer.sha256.length === 64 && /^[a-f0-9]{64}$/u.test(outer.sha256), 'Invalid Brain Chip envelope.');
    require(!/[\uD800-\uDFFF]/u.test(outer.payload), 'Invalid UTF-8 in Brain Chip payload.');
    require(globalThis.crypto?.subtle, 'Brain Chip integrity verification requires a secure browser context.');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(outer.payload)));
    const actual = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    require(actual === outer.sha256, 'Brain Chip integrity check failed (SHA-256 mismatch).');
    chip = parse(outer.payload);
    require(chip.strategy_id === 'smc_bos', 'Unsupported Brain Chip strategy. Expected smc_bos.');
    require(chip.feature_contract === 'smc_bos_ohlc_v1', 'Unsupported SMC feature contract.');
    const payloadKeys = ['chip_id', 'strategy_id', 'feature_contract', 'inputs', 'scaler',
      'model', 'supported_setups', 'training'];
    if (Object.hasOwn(chip, 'research_only')) {
      require(chip.research_only === true, 'Invalid research-only marker.');
      payloadKeys.push('research_only');
    }
    require(fields(chip, ...payloadKeys), 'Invalid version 1 payload fields.');
    validateModel(chip, chip.inputs);
    require(fields(chip.scaler, 'mean', 'scale')
      && fields(chip.model, 'type', 'weights', 'bias', 'cutoff_logit')
      && number(chip.model.cutoff_logit, -20, 20), 'Invalid portable model or logit cutoff.');
    const { training, supported_setups: scopes } = chip;
    require(fields(training, 'start_date_utc', 'end_date_utc')
      && isoDate(training.start_date_utc) && isoDate(training.end_date_utc)
      && training.start_date_utc <= training.end_date_utc, 'Invalid UTC training data dates.');
    require(Array.isArray(scopes) && scopes.length > 0 && scopes.every((scope) =>
      fields(scope, 'market', 'timeframe') && typeof scope.market === 'string' && scope.market.length <= 64
      && /^[A-Z0-9][A-Z0-9 ()_.-]{0,63}$/u.test(scope.market) && TIMEFRAMES.has(scope.timeframe)),
    'Invalid market/timeframe support list.');
    require(new Set(scopes.map(({ market, timeframe }) => `${market}:${timeframe}`)).size === scopes.length,
      'Duplicate market/timeframe in the support list.');
    chip = { ...chip, payload_sha256: actual };
  }
  require(typeof chip.chip_id === 'string' && /^[A-Za-z0-9_.-]{1,120}$/u.test(chip.chip_id),
    'Invalid Brain Chip ID.');
  return chip;
}

export function scoreSetup(chip, setup) {
  require(object(setup) && setup.strategy_id === chip.strategy_id, 'Setup strategy does not match the Brain Chip.');
  if (chip.legacy_cutoff === undefined) {
    require(chip.supported_setups.some(({ market, timeframe }) =>
      setup.market === market && setup.timeframe === timeframe),
    'Brain Chip does not support this market/timeframe.');
  }
  require(fields(setup.inputs, ...Object.keys(INPUTS)), 'Setup must supply exactly the five SMC BOS inputs.');
  for (const [name, [low, high]] of Object.entries(INPUTS)) {
    const value = setup.inputs[name];
    require(number(value, low, high), `Invalid setup input: ${name}.`);
    if (name === 'sweep_occurred' || name === 'session_id') {
      require(Number.isInteger(value), `Invalid discrete setup input: ${name}.`);
    }
  }
  const { model, scaler, inputs } = chip;
  let logit = model.bias;
  for (const [index, name] of inputs.entries()) {
    let scale = scaler.scale[index];
    if (chip.legacy_cutoff !== undefined && scale <= 1e-6) scale = 1;
    const standardized = (setup.inputs[name] - scaler.mean[index]) / scale;
    logit += model.weights[index] * standardized;
  }
  logit = Math.max(-20, Math.min(20, logit));
  const score = 1 / (1 + Math.exp(-logit));
  const passed = chip.legacy_cutoff === undefined ? logit >= model.cutoff_logit : score >= chip.legacy_cutoff;
  return { score, decision: passed ? 'pass' : 'skip' };
}
