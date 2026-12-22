// =============================================================================
// DETERMINISTIC SYNTHETIC FIT BINARY FIXTURES (test/capture helper)
//
// Builds real FIT binary files (header + definitions + data + CRC) so tests
// exercise the vendored FIT parser end-to-end. All data is fictional and
// generated here; no personal activity recordings or health data are committed.
// =============================================================================

export const GARMIN_EPOCH_MS = 631065600000; // 1989-12-31T00:00:00Z
export function fitTs(ms) { return Math.round((Number(ms) - GARMIN_EPOCH_MS) / 1000); }
export const ms = (iso) => Date.parse(iso);

const BASE = Object.freeze({
  enum: 0x00, sint8: 0x01, uint8: 0x02, sint16: 0x83, uint16: 0x84,
  sint32: 0x85, uint32: 0x86, string: 0x07, float32: 0x88, float64: 0x89,
  uint8z: 0x0a, uint16z: 0x8b, uint32z: 0x8c, byte: 0x0d, date_time: 0x86, byte_array: 0x0d,
  'uint8_array': 0x02, 'uint16_array': 0x84, 'uint32_array': 0x86,
});
const SIZE = { enum: 1, sint8: 1, uint8: 1, uint8z: 1, byte: 1, sint16: 2, uint16: 2, uint16z: 2, sint32: 4, uint32: 4, uint32z: 4, float32: 4, float64: 8, date_time: 4, byte_array: 16 };
const INVALID = { enum: 0xff, sint8: 0x7f, uint8: 0xff, uint8z: 0, byte: 0xff, sint16: 0x7fff, uint16: 0xffff, uint16z: 0, sint32: 0x7fffffff, uint32: 0xffffffff, uint32z: 0, float32: 0xffffffff, float64: 0xffffffffffffffff };

export const SPORT = Object.freeze({
  generic: 0, running: 1, cycling: 2, transition: 3, fitness_equipment: 4, swimming: 5,
  training: 10, walking: 11, rowing: 15, mountaineering: 16, hiking: 17, multisport: 18,
  motorcycling: 22, hiit: 62, motor_sports: 81, mobility: 86,
});
export const SUB_SPORT = Object.freeze({
  generic: 0, treadmill: 1, street: 2, trail: 3, track: 4, spin: 5, indoor_cycling: 6, road: 7, casual_walking: 30, speed_walking: 31,
  mountain: 8, indoor_rowing: 14, elliptical: 15, lap_swimming: 17, open_water: 18,
  strength_training: 20, cardio_training: 26, motocross: 36, yoga: 43, pilates: 44,
  indoor_running: 45, hiit: 70, amrap: 73, emom: 74, tabata: 75, triathlon: 78, enduro: 123,
});
export const EVENT = Object.freeze({ timer: 0, workout: 3, workout_step: 4, session: 8, lap: 9, activity: 26 });
export const EVENT_TYPE = Object.freeze({ start: 0, stop: 1, stop_all: 4 });
export const SET_TYPE = Object.freeze({ rest: 0, active: 1 });
export const EXERCISE_CATEGORY = Object.freeze({ bench_press: 0, cardio: 2, curl: 7, deadlift: 8, squat: 28 });

function crc16(bytes, start, end) {
  const table = [
    0, 52225, 55297, 5120, 61441, 15360, 10240, 58369, 40961, 27648, 30720, 46081, 20480, 39937, 34817, 17408,
  ];
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = table[crc & 15];
    crc = (crc >> 4) & 4095;
    crc ^= tmp ^ table[byte & 15];
    tmp = table[crc & 15];
    crc = (crc >> 4) & 4095;
    crc ^= tmp ^ table[(byte >> 4) & 15];
  }
  return crc & 0xffff;
}

/** Field catalogue: method key → { global, fields: key → { num, type, size? } }. */
const SPECS = {
  fileId: { global: 0, fields: {
    type: { num: 0, type: 'enum' }, manufacturer: { num: 1, type: 'uint16' }, product: { num: 2, type: 'uint16' },
    serialNumber: { num: 3, type: 'uint32z' }, timeCreated: { num: 4, type: 'uint32' }, productName: { num: 8, type: 'string', size: 24 },
  } },
  deviceInfo: { global: 23, fields: {
    deviceIndex: { num: 0, type: 'uint8' }, deviceType: { num: 1, type: 'uint8' }, manufacturer: { num: 2, type: 'uint16' },
    serialNumber: { num: 3, type: 'uint32z' }, product: { num: 4, type: 'uint16' }, softwareVersion: { num: 5, type: 'uint16' },
    hardwareVersion: { num: 6, type: 'uint8' }, batteryStatus: { num: 11, type: 'uint8' }, sensorPosition: { num: 18, type: 'uint8' },
    descriptor: { num: 19, type: 'string', size: 24 }, productName: { num: 27, type: 'string', size: 24 },
    batteryLevel: { num: 32, type: 'uint8' }, timestamp: { num: 253, type: 'date_time' },
  } },
  sport: { global: 12, fields: { sport: { num: 0, type: 'enum' }, subSport: { num: 1, type: 'enum' }, name: { num: 3, type: 'string', size: 24 } } },
  session: { global: 18, fields: {
    event: { num: 0, type: 'enum' }, eventType: { num: 1, type: 'enum' }, startTime: { num: 2, type: 'date_time' },
    startLat: { num: 3, type: 'sint32' }, startLong: { num: 4, type: 'sint32' }, sport: { num: 5, type: 'enum' }, subSport: { num: 6, type: 'enum' },
    totalElapsedTime: { num: 7, type: 'uint32' }, totalTimerTime: { num: 8, type: 'uint32' }, totalDistance: { num: 9, type: 'uint32' },
    totalCalories: { num: 11, type: 'uint16' }, activeCalories: { num: 13, type: 'uint16' },
    avgSpeed: { num: 14, type: 'uint16' }, maxSpeed: { num: 15, type: 'uint16' }, avgHR: { num: 16, type: 'uint8' }, maxHR: { num: 17, type: 'uint8' },
    avgCadence: { num: 18, type: 'uint8' }, maxCadence: { num: 19, type: 'uint8' }, avgPower: { num: 20, type: 'uint16' }, maxPower: { num: 21, type: 'uint16' },
    totalAscent: { num: 22, type: 'uint16' }, totalDescent: { num: 23, type: 'uint16' }, trainingEffect: { num: 24, type: 'uint8' },
    firstLapIndex: { num: 25, type: 'uint16' }, numLaps: { num: 26, type: 'uint16' }, normalizedPower: { num: 34, type: 'uint16' },
    leftRightBalance: { num: 37, type: 'uint16' }, endLat: { num: 38, type: 'sint32' }, endLong: { num: 39, type: 'sint32' },
    avgAltitude: { num: 49, type: 'uint16' }, maxAltitude: { num: 50, type: 'uint16' }, avgTemperature: { num: 57, type: 'sint8' }, maxTemperature: { num: 58, type: 'sint8' },
    totalMovingTime: { num: 59, type: 'uint32' }, minHR: { num: 64, type: 'uint8' }, timeInHrZone: { num: 65, type: 'uint32_array' },
    minAltitude: { num: 71, type: 'uint16' }, avgVerticalOscillation: { num: 89, type: 'uint16' }, avgStanceTimePercent: { num: 90, type: 'uint16' },
    avgStanceTime: { num: 91, type: 'uint16' }, avgStepLength: { num: 134, type: 'uint16' }, anaerobicTE: { num: 137, type: 'uint8' },
    trainingLoadPeak: { num: 168, type: 'uint32' }, avgRespiration: { num: 169, type: 'uint16' }, maxRespiration: { num: 170, type: 'uint16' },
    minRespiration: { num: 180, type: 'uint16' }, avgGrit: { num: 181, type: 'float32' }, totalFlow: { num: 182, type: 'float32' },
    minTemperature: { num: 150, type: 'sint8' }, timestamp: { num: 253, type: 'date_time' }, messageIndex: { num: 254, type: 'uint16' },
  } },
  lap: { global: 19, fields: {
    event: { num: 0, type: 'enum' }, eventType: { num: 1, type: 'enum' }, startTime: { num: 2, type: 'date_time' },
    startLat: { num: 3, type: 'sint32' }, startLong: { num: 4, type: 'sint32' }, endLat: { num: 5, type: 'sint32' }, endLong: { num: 6, type: 'sint32' },
    totalElapsedTime: { num: 7, type: 'uint32' }, totalTimerTime: { num: 8, type: 'uint32' }, totalDistance: { num: 9, type: 'uint32' },
    totalCalories: { num: 11, type: 'uint16' }, avgSpeed: { num: 13, type: 'uint16' }, maxSpeed: { num: 14, type: 'uint16' },
    avgHR: { num: 15, type: 'uint8' }, maxHR: { num: 16, type: 'uint8' }, avgCadence: { num: 17, type: 'uint8' }, maxCadence: { num: 18, type: 'uint8' },
    avgPower: { num: 19, type: 'uint16' }, maxPower: { num: 20, type: 'uint16' }, totalAscent: { num: 21, type: 'uint16' }, totalDescent: { num: 22, type: 'uint16' },
    lapTrigger: { num: 24, type: 'enum' }, sport: { num: 25, type: 'enum' }, numLengths: { num: 32, type: 'uint16' },
    leftRightBalance: { num: 34, type: 'uint16' }, avgAltitude: { num: 42, type: 'uint16' }, maxAltitude: { num: 43, type: 'uint16' },
    avgTemperature: { num: 50, type: 'sint8' }, maxTemperature: { num: 51, type: 'sint8' }, totalMovingTime: { num: 52, type: 'uint32' },
    timeInHrZone: { num: 57, type: 'uint32_array' }, repetitionNum: { num: 61, type: 'uint16' }, minAltitude: { num: 62, type: 'uint16' },
    minHR: { num: 63, type: 'uint8' }, avgVerticalOscillation: { num: 77, type: 'uint16' }, avgStanceTimePercent: { num: 78, type: 'uint16' },
    avgStanceTime: { num: 79, type: 'uint16' }, avgStepLength: { num: 120, type: 'uint16' }, totalReps: { num: 75, type: 'uint16' },
    timestamp: { num: 253, type: 'date_time' }, messageIndex: { num: 254, type: 'uint16' },
  } },
  record: { global: 20, fields: {
    lat: { num: 0, type: 'sint32' }, long: { num: 1, type: 'sint32' }, altitude: { num: 2, type: 'uint16' },
    hr: { num: 3, type: 'uint8' }, cadence: { num: 4, type: 'uint8' }, distance: { num: 5, type: 'uint32' },
    speed: { num: 6, type: 'uint16' }, power: { num: 7, type: 'uint16' }, temperature: { num: 13, type: 'sint8' },
    leftRightBalance: { num: 30, type: 'uint8' }, verticalSpeed: { num: 32, type: 'sint16' }, calories: { num: 33, type: 'uint16' },
    verticalOscillation: { num: 39, type: 'uint16' }, stanceTimePercent: { num: 40, type: 'uint16' }, stanceTime: { num: 41, type: 'uint16' },
    fractionalCadence: { num: 53, type: 'uint8' }, enhancedSpeed: { num: 73, type: 'uint32' }, enhancedAltitude: { num: 78, type: 'uint32' },
    verticalRatio: { num: 83, type: 'uint16' }, stanceTimeBalance: { num: 84, type: 'uint16' }, stepLength: { num: 85, type: 'uint16' },
    performanceCondition: { num: 90, type: 'sint8' }, timestamp: { num: 253, type: 'date_time' },
  } },
  event: { global: 21, fields: {
    event: { num: 0, type: 'enum' }, eventType: { num: 1, type: 'enum' }, data: { num: 3, type: 'uint32' }, eventGroup: { num: 4, type: 'uint8' }, timestamp: { num: 253, type: 'date_time' },
  } },
  activity: { global: 34, fields: {
    totalTimerTime: { num: 0, type: 'uint32' }, numSessions: { num: 1, type: 'uint16' }, type: { num: 2, type: 'enum' }, event: { num: 3, type: 'enum' },
    eventType: { num: 4, type: 'enum' }, localTimestamp: { num: 5, type: 'date_time' }, timestamp: { num: 253, type: 'date_time' },
  } },
  hrZone: { global: 8, fields: { highBpm: { num: 1, type: 'uint8' }, name: { num: 2, type: 'string', size: 16 }, messageIndex: { num: 254, type: 'uint16' } } },
  set: { global: 225, fields: {
    duration: { num: 0, type: 'uint32' }, repetitions: { num: 3, type: 'uint16' }, weight: { num: 4, type: 'uint16' }, setType: { num: 5, type: 'enum' },
    startTime: { num: 6, type: 'date_time' }, category: { num: 7, type: 'enum' }, categorySubtype: { num: 8, type: 'uint16' }, weightDisplayUnit: { num: 9, type: 'enum' },
    messageIndex: { num: 10, type: 'uint16' }, wktStepIndex: { num: 11, type: 'uint16' }, timestamp: { num: 254, type: 'date_time' },
  } },
  workout: { global: 26, fields: { sport: { num: 4, type: 'enum' }, numValidSteps: { num: 6, type: 'uint16' }, name: { num: 8, type: 'string', size: 32 } } },
  workoutStep: { global: 27, fields: {
    name: { num: 0, type: 'string', size: 32 }, durationType: { num: 1, type: 'enum' }, durationValue: { num: 2, type: 'uint32' }, targetType: { num: 3, type: 'enum' },
    targetValue: { num: 4, type: 'uint32' }, customLow: { num: 5, type: 'uint32' }, customHigh: { num: 6, type: 'uint32' }, intensity: { num: 7, type: 'enum' }, messageIndex: { num: 254, type: 'uint16' },
  } },
  length: { global: 101, fields: {
    startTime: { num: 2, type: 'date_time' }, totalElapsedTime: { num: 3, type: 'uint32' }, totalTimerTime: { num: 4, type: 'uint32' }, totalStrokes: { num: 5, type: 'uint16' },
    avgSpeed: { num: 6, type: 'uint16' }, swimStroke: { num: 7, type: 'enum' }, avgSwimmingCadence: { num: 9, type: 'uint8' }, lengthType: { num: 12, type: 'enum' },
    timestamp: { num: 253, type: 'date_time' }, messageIndex: { num: 254, type: 'uint16' },
  } },
  hrv: { global: 78, fields: { time: { num: 0, type: 'uint16_array' } } },
  activityMetrics: { global: 140, fields: {
    newMaxHR: { num: 1, type: 'uint8' }, aerobicTE: { num: 4, type: 'uint8' }, vo2Max: { num: 7, type: 'uint32' }, recoveryTime: { num: 9, type: 'uint16' },
    sport: { num: 11, type: 'enum' }, anaerobicTE: { num: 20, type: 'uint8' }, primaryBenefit: { num: 41, type: 'uint8' }, totalAscent: { num: 60, type: 'uint16' },
    totalDescent: { num: 61, type: 'uint16' }, avgPower: { num: 62, type: 'uint16' }, avgHR: { num: 63, type: 'uint8' }, timestamp: { num: 253, type: 'date_time' },
  } },
  timeInZone: { global: 216, fields: {
    referenceMesg: { num: 0, type: 'uint16' }, referenceIndex: { num: 1, type: 'uint16' }, timeInHrZone: { num: 2, type: 'uint32_array' },
    hrZoneHighBoundary: { num: 6, type: 'uint8_array' }, maxHR: { num: 11, type: 'uint8' }, restingHR: { num: 12, type: 'uint8' }, thresholdHR: { num: 13, type: 'uint8' }, timestamp: { num: 253, type: 'date_time' },
  } },
  developerDataId: { global: 207, fields: { developerId: { num: 0, type: 'byte_array' }, applicationId: { num: 1, type: 'byte_array' }, manufacturerId: { num: 2, type: 'uint16' }, developerDataIndex: { num: 3, type: 'uint8' }, applicationVersion: { num: 4, type: 'uint32' } } },
  fieldDescription: { global: 206, fields: {
    developerDataIndex: { num: 0, type: 'uint8' }, fieldDefinitionNumber: { num: 1, type: 'uint8' }, baseTypeId: { num: 2, type: 'uint8' },
    fieldName: { num: 3, type: 'string', size: 32 }, scale: { num: 6, type: 'uint8' }, offset: { num: 7, type: 'sint8' }, units: { num: 8, type: 'string', size: 16 }, nativeFieldNum: { num: 15, type: 'uint8' },
  } },
};

const DT_FIELDS = new Set(['startTime', 'timeCreated', 'timestamp', 'localTimestamp', 'endTime']);
// FIT profile scale/offset (parser divides by scale and adds offset). Fixture
// callers supply natural canonical units; the builder encodes raw profile values.
const PROFILE_SCALE = Object.freeze({
  '18.7': [1000, 0], '18.8': [1000, 0], '18.9': [100, 0], '18.14': [1000, 0], '18.15': [1000, 0],
  '18.24': [10, 0], '18.49': [5, -500], '18.50': [5, -500], '18.59': [1000, 0], '18.65': [1000, 0],
  '18.71': [5, -500], '18.89': [10, 0], '18.90': [100, 0], '18.91': [10, 0], '18.134': [10, 0],
  '18.137': [10, 0], '18.169': [100, 0], '18.170': [100, 0], '18.180': [100, 0], '18.126': [5, -500],
  '18.127': [5, -500], '18.128': [5, -500], '18.124': [1000, 0], '18.125': [1000, 0],
  '19.7': [1000, 0], '19.8': [1000, 0], '19.9': [100, 0], '19.13': [1000, 0], '19.14': [1000, 0],
  '19.42': [5, -500], '19.43': [5, -500], '19.52': [1000, 0], '19.57': [1000, 0], '19.62': [5, -500],
  '19.77': [10, 0], '19.78': [100, 0], '19.79': [10, 0], '19.120': [10, 0],
  '20.2': [5, -500], '20.5': [100, 0], '20.6': [1000, 0], '20.32': [1000, 0], '20.39': [10, 0],
  '20.40': [100, 0], '20.41': [10, 0], '20.53': [128, 0], '20.73': [1000, 0], '20.78': [5, -500],
  '20.83': [100, 0], '20.84': [100, 0], '20.85': [10, 0],
  '34.0': [1000, 0],
  '225.0': [1000, 0], '225.4': [16, 0],
  '216.2': [1000, 0],
  '78.0': [1000, 0],
});
function encodeValue(field, key, value, littleEndian, scaleInfo = null) {
  const type = field.type;
  const baseType = BASE[type];
  if (baseType === undefined) throw new Error(`Unsupported fixture type ${type}`);
  const applyScale = (entry) => {
    if (entry == null || !Number.isFinite(Number(entry))) return entry;
    if (!scaleInfo) return entry;
    const [scale, offset] = scaleInfo;
    if (scale === 1 && offset === 0) return entry;
    // raw = (canonical - offset) * scale; natural input is canonical parser output.
    return (Number(entry) - offset) * scale;
  };
  if (type === 'string') {
    const size = field.size || 24;
    const bytes = Buffer.from(String(value ?? ''), 'utf8').subarray(0, Math.max(0, size - 1));
    const out = Buffer.alloc(size, 0);
    bytes.copy(out, 0);
    return out;
  }
  if (type === 'byte_array') {
    const size = field.size || 16;
    const out = Buffer.alloc(size, 0);
    const source = Array.isArray(value) ? value : (typeof value === 'string' ? Buffer.from(value, 'utf8') : []);
    Buffer.from(source).subarray(0, size).copy(out, 0);
    return out;
  }
  const arrayMatch = /^uint(8|16|32)_array$/.exec(type);
  if (arrayMatch) {
    const bits = Number(arrayMatch[1]);
    const bytes = bits / 8;
    const size = field.size || Math.max(bytes, (Array.isArray(value) ? value.length : 1) * bytes);
    const out = Buffer.alloc(size, 0xff);
    const list = Array.isArray(value) ? value : [value];
    list.forEach((entry, index) => {
      if (index * bytes >= size || entry == null || !Number.isFinite(Number(entry))) return;
      const v = Number(applyScale(entry));
      if (bits === 8) out.writeUInt8(Math.max(0, Math.min(255, v)), index);
      else if (bits === 16) out.writeUInt16LE(Math.max(0, Math.min(65535, v)), index * 2);
      else out.writeUInt32LE(Math.max(0, Math.min(4294967295, v)), index * 4);
    });
    return out;
  }
  const size = field.size || SIZE[type] || 4;
  const out = Buffer.alloc(size, 0);
  if (value == null || !Number.isFinite(Number(value))) {
    if (size === 1) out.writeUInt8(INVALID[type] ?? 0xff, 0);
    else if (size === 2) out.writeUInt16LE((INVALID[type] ?? 0xffff) & 0xffff, 0);
    else if (size === 4) out.writeUInt32LE((INVALID[type] ?? 0xffffffff) >>> 0, 0);
    else out.fill(0xff);
    return out;
  }
  let v = Number(value);
  if (!DT_FIELDS.has(key) && scaleInfo) v = Number(applyScale(value));
  if (DT_FIELDS.has(key) && !field.raw) {
    const dateMs = value instanceof Date ? value.getTime() : (typeof value === 'string' ? Date.parse(value) : v);
    v = fitTs(dateMs);
  }
  switch (type) {
    case 'sint8': out.writeInt8(Math.max(-128, Math.min(127, Math.round(v))), 0); break;
    case 'uint8': case 'uint8z': out.writeUInt8(Math.max(0, Math.min(255, Math.round(v))), 0); break;
    case 'byte': out.writeUInt8(Math.max(0, Math.min(255, Math.round(v))), 0); break;
    case 'enum': out.writeUInt8(Math.max(0, Math.min(254, Math.round(v))), 0); break;
    case 'sint16': out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), 0); break;
    case 'uint16': case 'uint16z': out.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(v))), 0); break;
    case 'sint32': out.writeInt32LE(Math.max(-2147483648, Math.min(2147483647, Math.round(v))), 0); break;
    case 'uint32': case 'uint32z': case 'date_time': out.writeUInt32LE(Math.max(0, Math.min(4294967295, Math.round(v))) >>> 0, 0); break;
    case 'float32': out.writeFloatLE(v, 0); break;
    case 'float64': out.writeDoubleLE(v, 0); break;
    default: out.writeUInt32LE(v >>> 0, 0); break;
  }
  return out;
}

/** Low-level FIT binary builder. */
export class FitBuilder {
  constructor() { this.messages = []; this._localBySig = new Map(); this._nextLocal = 0; }
  _fieldSpec(global, num) {
    for (const spec of Object.values(SPECS)) {
      if (spec.global !== global) continue;
      for (const field of Object.values(spec.fields)) if (field.num === num) return field;
    }
    return null;
  }
  add(global, fields, values = {}, developerFields = [], developerValues = {}, littleEndian = true) {
    this.messages.push({ global, fields, values, developerFields, developerValues, littleEndian });
    return this;
  }
  method(name, values = {}) {
    const spec = SPECS[name];
    if (!spec) throw new Error(`Unknown fixture message ${name}`);
    const fields = Object.entries(spec.fields).map(([key, field]) => ({ key, ...field }));
    // only include fields actually supplied (plus required timestamp if present) so
    // definitions stay compact and deterministic; array sizes derive from values
    const filtered = fields.filter((field) => Object.prototype.hasOwnProperty.call(values, field.key));
    const unknown = Object.keys(values).filter((key) => !spec.fields[key]);
    if (unknown.length) throw new Error(`Unknown field(s) for ${name}: ${unknown.join(', ')}`);
    return this.add(spec.global, filtered.map((field) => ({ ...field, size: field.size || (field.type === 'uint32_array' ? Math.max(4, (Array.isArray(values[field.key]) ? values[field.key].length : 1) * 4) : field.type === 'uint8_array' ? Math.max(1, (Array.isArray(values[field.key]) ? values[field.key].length : 1)) : field.type === 'uint16_array' ? Math.max(2, (Array.isArray(values[field.key]) ? values[field.key].length : 1) * 2) : undefined) })), values);
  }
  fileId(v) { return this.method('fileId', v); }
  deviceInfo(v) { return this.method('deviceInfo', v); }
  sport(v) { return this.method('sport', v); }
  session(v) { return this.method('session', v); }
  lap(v) { return this.method('lap', v); }
  record(v) { return this.method('record', v); }
  event(v) { return this.method('event', v); }
  activity(v) { return this.method('activity', v); }
  hrZone(v) { return this.method('hrZone', v); }
  set(v) { return this.method('set', v); }
  workout(v) { return this.method('workout', v); }
  workoutStep(v) { return this.method('workoutStep', v); }
  length(v) { return this.method('length', v); }
  hrv(v) { return this.method('hrv', v); }
  activityMetrics(v) { return this.method('activityMetrics', v); }
  timeInZone(v) { return this.method('timeInZone', v); }
  developerDataId(v) { return this.method('developerDataId', v); }
  fieldDescription(v) { return this.method('fieldDescription', v); }
  build() {
    const chunks = [];
    const activeLocal = new Map();
    const localBySig = new Map();
    let nextLocal = 0;
    const encodeMessage = (msg) => {
      const normalDefs = msg.fields.map((f) => ({
        num: f.num ?? f.fieldNum,
        type: f.type,
        size: f.size || (f.type === 'string' ? 24 : f.type && f.type.endsWith('_array') ? undefined : SIZE[f.type] || 4),
      }));
      const devDefs = (msg.developerFields || []).map((f) => ({ num: f.num, size: f.size || SIZE[f.type] || 4, devDataIndex: f.developerDataIndex ?? 0, type: f.type }));
      const sig = `${msg.global}|${normalDefs.map((f) => `${f.num}:${f.size}`).join(',')}|${devDefs.map((f) => `${f.num}:${f.size}:${f.devDataIndex}`).join(',')}`;
      let local = localBySig.get(sig);
      if (local === undefined) {
        local = nextLocal % 16;
        nextLocal += 1;
        localBySig.set(sig, local);
      }
      if (activeLocal.get(local) !== sig) {
        const hasDev = devDefs.length > 0;
        const header = Buffer.from([0x40 | (hasDev ? 0x20 : 0) | local, 0, msg.littleEndian === false ? 1 : 0, 0, 0, normalDefs.length]);
        header.writeUInt16LE(msg.global, 3);
        const parts = [header];
        for (const f of normalDefs) {
          const spec = this._fieldSpec(msg.global, f.num) || { type: f.type };
          let size = f.size;
          if (!size) {
            const value = msg.values[Object.keys(SPECS).flatMap((n) => [n]).length ? this._keyForField(msg.global, f.num) : ''] ?? undefined;
            size = spec.size || (spec.type === 'string' ? 24 : spec.type === 'uint32_array' ? Math.max(4, (Array.isArray(value) ? value.length : 1) * 4) : spec.type === 'uint8_array' ? Math.max(1, Array.isArray(value) ? value.length : 1) : spec.type === 'uint16_array' ? Math.max(2, Array.isArray(value) ? value.length * 2 : 2) : SIZE[spec.type] || 4);
          }
          parts.push(Buffer.from([f.num, size, BASE[spec.type] ?? BASE.uint32]));
        }
        if (hasDev) {
          parts.push(Buffer.from([devDefs.length]));
          for (const f of devDefs) parts.push(Buffer.from([f.num, f.size, f.devDataIndex]));
        }
        const before = Buffer.concat(parts);
        chunks.push(before);
        activeLocal.set(local, sig);
      }
      const dataParts = [Buffer.from([local])];
      for (const f of normalDefs) {
        const key = this._keyForField(msg.global, f.num);
        const spec = this._fieldSpec(msg.global, f.num) || { type: f.type };
        let size = f.size;
        if (!size) {
          const value = msg.values[key];
          size = spec.size || (spec.type === 'string' ? 24 : spec.type === 'uint32_array' ? Math.max(4, (Array.isArray(value) ? value.length : 1) * 4) : spec.type === 'uint8_array' ? Math.max(1, (Array.isArray(value) ? value.length : 1)) : spec.type === 'uint16_array' ? Math.max(2, (Array.isArray(value) ? value.length * 2 : 2)) : SIZE[spec.type] || 4);
        }
        const scaleInfo = PROFILE_SCALE[`${msg.global}.${f.num}`] || null;
        dataParts.push(encodeValue({ ...spec, size }, key, msg.values[key], msg.littleEndian !== false, scaleInfo));
      }
      for (const f of devDefs) {
        const rawVal = msg.developerValues[`${f.devDataIndex}:${f.num}`] ?? msg.developerValues[f.num];
        dataParts.push(encodeValue({ type: f.type, size: f.size }, '', rawVal, msg.littleEndian !== false));
      }
      chunks.push(Buffer.concat(dataParts));
    };
    for (const msg of this.messages) encodeMessage(msg);
    const body = Buffer.concat(chunks);
    const header = Buffer.alloc(14, 0);
    header[0] = 14; header[1] = 0x20; header.writeUInt16LE(2100, 2); header.writeUInt32LE(body.length, 4);
    header.write('.FIT', 8, 4, 'ascii');
    const headerCrc = crc16(header, 0, 12);
    header.writeUInt16LE(headerCrc, 12);
    const withoutCrc = Buffer.concat([header, body]);
    const crc = crc16(withoutCrc, 0, withoutCrc.length);
    const crcBuf = Buffer.alloc(2); crcBuf.writeUInt16LE(crc, 0);
    const out = Buffer.concat([withoutCrc, crcBuf]);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  }
  _keyForField(global, num) {
    for (const spec of Object.values(SPECS)) {
      if (spec.global !== global) continue;
      for (const [key, field] of Object.entries(spec.fields)) if (field.num === num) return key;
    }
    return String(num);
  }
}

// ---------------------------------------------------------------------------
// Required synthetic scenario fixtures (25 cases; all fictional)
// ---------------------------------------------------------------------------

const MIN = 60_000;

function baseHeaders(b, { start, sport = SPORT.training, subSport = SUB_SPORT.hiit, title = 'Synthetic workout', serial = 1234567 } = {}) {
  b.fileId({ type: 4, manufacturer: 1, product: 3121, serialNumber: serial, timeCreated: start - 2 * MIN, productName: title });
  b.deviceInfo({ deviceIndex: 0, deviceType: 1, manufacturer: 1, serialNumber: serial, product: 3121, softwareVersion: 580, productName: 'Forerunner 255 Music', timestamp: start - 3 * MIN });
  b.sport({ sport, subSport, name: title });
}

function hrRecords(start, seconds, { every = 5, hr = (s) => 120 + Math.floor(s / 30), latBase = null, longBase = null, extra = {} } = {}) {
  const list = [];
  for (let s = 0; s <= seconds; s += every) {
    const row = {
      timestamp: start + s * 1000 + 1000,
      hr: hr(s),
      ...(latBase != null ? { lat: latBase + Math.round(s * 0.00005 * 1000), long: longBase + Math.round(s * 0.00003 * 1000) } : {}),
      ...(typeof extra === 'function' ? extra(s) : extra),
    };
    list.push(row);
  }
  return list;
}

/**
 * Physiologically plausible interval HR series: first-order heart-rate response
 * toward alternating work/recovery targets, deterministic breathing noise,
 * optional sensor dropouts (null HR) and gaps where records are not written.
 * Used by the functional/HIIT fixtures so charts exercise repeated peaks,
 * recoveries and genuine gaps rather than artificial staircases.
 */
function intervalHrRecords(start, seconds, {
  every = 5, initialHr = 110, target = (_s) => 120, responseUpSec = 14, responseDownSec = 18,
  noise = null, dropouts = [], missingRecordWindows = [], extra = null,
} = {}) {
  const rows = [];
  let hr = initialHr;
  for (let s = 0; s <= seconds; s += every) {
    const desired = Number(target(s));
    const goal = Number.isFinite(desired) ? desired : initialHr;
    if (s > 0) {
      const tau = goal >= hr ? responseUpSec : responseDownSec;
      hr += (goal - hr) * (1 - Math.exp(-every / tau));
    }
    if (missingRecordWindows.some(([from, to]) => s >= from && s < to)) continue;
    const dropped = dropouts.some(([from, to]) => s >= from && s < to);
    const drift = noise ? Number(noise(s)) : 0;
    const value = Math.max(30, Math.min(240, Math.round(hr + (Number.isFinite(drift) ? drift : 0))));
    const row = { timestamp: start + s * 1000 + 1000, hr: dropped ? null : value };
    if (typeof extra === 'function') Object.assign(row, extra(s));
    rows.push(row);
  }
  return rows;
}

function makeF45() {
  const start = ms('2026-12-14T18:30:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: SUB_SPORT.hiit, title: 'F45 Hollywood', serial: 44025501 });
  b.workout({ sport: SPORT.training, numValidSteps: 4, name: 'F45 Hollywood' });
  b.workoutStep({ name: 'Warm-up', durationType: 0, durationValue: 300, intensity: 0, messageIndex: 0 });
  b.workoutStep({ name: 'Station 1', durationType: 0, durationValue: 1200, intensity: 1, messageIndex: 1 });
  b.workoutStep({ name: 'Station 2', durationType: 0, durationValue: 1200, intensity: 1, messageIndex: 2 });
  b.workoutStep({ name: 'Finisher', durationType: 0, durationValue: 600, intensity: 1, messageIndex: 3 });
  for (let z = 1; z <= 5; z += 1) b.hrZone({ highBpm: 100 + z * 15, name: `Z${z}`, messageIndex: z - 1 });
  b.event({ event: EVENT.timer, eventType: EVENT_TYPE.start, timestamp: start });
  // F45-style repeated 45s work / 45s recovery blocks after a 3-minute warm-up,
  // with two HR-sensor dropouts and one short missing-record window.
  const f45Records = intervalHrRecords(start, 1800, {
    every: 5,
    initialHr: 92,
    target: (s) => {
      if (s < 180) return 100 + (s / 180) * 10;
      const cycle = (s - 180) % 90;
      const block = Math.floor((s - 180) / 90);
      return cycle < 45 ? 173 + (block % 3) * 2 : 120 + (block % 2) * 4;
    },
    responseUpSec: 14,
    responseDownSec: 18,
    noise: (s) => 1.5 * Math.sin(s / 23),
    dropouts: [[610, 640], [1240, 1275]],
    missingRecordWindows: [[1510, 1535]],
  });
  for (const rec of f45Records) b.record(rec);
  for (let i = 0; i < 5; i += 1) {
    b.lap({ totalElapsedTime: 360, totalTimerTime: 360, totalCalories: 62, avgHR: 138 + i, maxHR: 156 + i, avgCadence: 24, totalReps: i % 2 ? 40 : 12, timestamp: start + (i + 1) * 360 * 1000 });
  }
  b.session({
    event: EVENT.session, eventType: EVENT_TYPE.stop_all, startTime: start, sport: SPORT.training, subSport: SUB_SPORT.hiit,
    totalElapsedTime: 1800, totalTimerTime: 1740, totalCalories: 430, avgHR: 146, maxHR: 177, minHR: 92, avgCadence: 24,
    avgSpeed: 0, maxSpeed: 0, trainingEffect: 4.1, anaerobicTE: 3.2, numLaps: 5, timeInHrZone: [180, 300, 420, 540, 300],
    totalAscent: 0, timestamp: start + 1800 * 1000,
  });
  b.activity({ totalTimerTime: 1740, numSessions: 1, type: 0, event: EVENT.activity, eventType: EVENT_TYPE.stop_all, localTimestamp: new Date(start + 1800 * 1000 + 10 * 3600 * 1000), timestamp: start + 1800 * 1000 });
  return { name: 'f45-functional-hr.fit', buffer: b.build(), start, expected: { activityType: 'hiit', title: 'F45 Hollywood' } };
}

function makeFunctionalNoDistance() {
  const start = ms('2026-12-15T09:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: SUB_SPORT.generic, title: 'Functional circuit', serial: 44025502 });
  // Circuit rounds with 60s work / 60s recovery, an HR dropout and a brief
  // missing-record gap; no distance so it can never masquerade as a run.
  for (const rec of intervalHrRecords(start, 900, {
    every: 10,
    initialHr: 102,
    target: (s) => {
      if (s < 60) return 110 + s * 0.1;
      const cycle = (s - 60) % 120;
      const round = Math.floor((s - 60) / 120);
      return cycle < 60 ? 152 + (round % 2) * 2 : 110 + (round % 2) * 2;
    },
    responseUpSec: 14,
    responseDownSec: 16,
    noise: (s) => 1.2 * Math.sin(s / 17),
    dropouts: [[420, 470]],
    missingRecordWindows: [[760, 790]],
  })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.training, subSport: SUB_SPORT.generic, totalElapsedTime: 900, totalTimerTime: 900, totalCalories: 180, avgHR: 130, maxHR: 154, minHR: 102, trainingEffect: 2.8, anaerobicTE: 1.2, timestamp: start + 900_000 });
  return { name: 'functional-no-distance.fit', buffer: b.build(), start, expected: { activityType: 'functional' } };
}

function makeHiitIntervals() {
  const start = ms('2026-12-16T06:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.hiit, subSport: SUB_SPORT.tabata, title: 'Tabata', serial: 44025503 });
  for (let i = 0; i < 8; i += 1) {
    const t = start + i * 30_000;
    b.lap({ totalElapsedTime: 20, totalTimerTime: 20, avgHR: 160 + i, maxHR: 174 + i, avgSpeed: 0, repetitionNum: i + 1, timestamp: t + 20_000 });
    b.lap({ totalElapsedTime: 10, totalTimerTime: 10, avgHR: 128 + i, maxHR: 142, avgSpeed: 0, repetitionNum: i + 1, timestamp: t + 30_000 });
  }
  for (const rec of hrRecords(start, 240, { every: 2, hr: (s) => 130 + (Math.floor(s / 20) % 2 ? 45 : 0) })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.hiit, subSport: SUB_SPORT.tabata, totalElapsedTime: 240, totalTimerTime: 240, totalCalories: 64, avgHR: 158, maxHR: 186, trainingEffect: 3.6, anaerobicTE: 3.9, numLaps: 16, timestamp: start + 240_000 });
  return { name: 'hiit-intervals.fit', buffer: b.build(), start, expected: { activityType: 'hiit' } };
}

function makeStrengthNoEvidence() {
  const start = ms('2026-12-17T17:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: SUB_SPORT.strength_training, title: 'Strength session', serial: 44025504 });
  for (const rec of hrRecords(start, 1500, { every: 15, hr: (s) => 105 + Math.round(s / 80) })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.training, subSport: SUB_SPORT.strength_training, totalElapsedTime: 1500, totalTimerTime: 1200, totalCalories: 210, avgHR: 118, maxHR: 142, trainingEffect: 2.4, anaerobicTE: 1.7, timestamp: start + 1500_000 });
  return { name: 'strength-no-exercise-evidence.fit', buffer: b.build(), start, expected: { activityType: 'strength' } };
}

function makeStrengthSets() {
  const start = ms('2026-12-18T17:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: SUB_SPORT.strength_training, title: 'Upper strength', serial: 44025505 });
  b.set({ duration: 35, repetitions: 5, weight: 80, setType: SET_TYPE.active, startTime: start + 30_000, category: EXERCISE_CATEGORY.bench_press, messageIndex: 0, timestamp: start + 30_000 });
  b.set({ duration: 90, repetitions: 0, weight: 0, setType: SET_TYPE.rest, startTime: start + 95_000, messageIndex: 1, timestamp: start + 95_000 });
  b.set({ duration: 40, repetitions: 8, weight: 32.5, setType: SET_TYPE.active, startTime: start + 190_000, category: EXERCISE_CATEGORY.curl, messageIndex: 2, timestamp: start + 190_000 });
  for (const rec of hrRecords(start, 300, { every: 15, hr: (s) => 112 + Math.round(s / 30) })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.training, subSport: SUB_SPORT.strength_training, totalElapsedTime: 360, totalTimerTime: 300, totalCalories: 90, avgHR: 126, maxHR: 150, trainingEffect: 2.6, anaerobicTE: 2.0, numLaps: 2, timestamp: start + 360_000 });
  return { name: 'strength-sets.fit', buffer: b.build(), start, expected: { activityType: 'strength' } };
}

function makeRunning() {
  const start = ms('2026-12-12T06:15:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.street, title: 'Morning run', serial: 44025506 });
  for (let i = 0; i < 3; i += 1) {
    b.lap({ totalElapsedTime: 600, totalTimerTime: 600, totalDistance: 2000, avgHR: 142 + i * 3, maxHR: 156 + i * 2, avgCadence: 84, avgSpeed: 3.333, totalAscent: i * 8, totalDescent: i * 6, avgAltitude: 30 + i * 5, minAltitude: 28 + i * 5, maxAltitude: 36 + i * 5, avgTemperature: 18, timestamp: start + (i + 1) * 600_000 });
  }
  for (const rec of hrRecords(start, 1800, { every: 5, latBase: -33.86, longBase: 151.2, hr: (s) => 138 + Math.round(10 * Math.sin(s / 120)), extra: (s) => ({ altitude: 30 + s * 0.004, speed: 3.33, cadence: 84, distance: s * 3.33, power: 245, temperature: 18, verticalOscillation: 82, stanceTimePercent: 38.4, stanceTime: 250, stepLength: 1190, verticalRatio: 8.2, stanceTimeBalance: 49.8 }) })) {
    b.record(rec);
  }
  b.session({ startTime: start, endLat: -33.86, endLong: 151.2, sport: SPORT.running, subSport: SUB_SPORT.street, totalElapsedTime: 1810, totalTimerTime: 1800, totalMovingTime: 1790, totalDistance: 6000, totalCalories: 410, avgSpeed: 3.333, maxSpeed: 3.8, avgHR: 145, maxHR: 162, minHR: 96, avgCadence: 84, avgPower: 245, maxPower: 310, totalAscent: 24, totalDescent: 18, minAltitude: 28, maxAltitude: 46, avgTemperature: 18, maxTemperature: 20, trainingEffect: 3.4, anaerobicTE: 0.8, numLaps: 3, avgVerticalOscillation: 82, avgStanceTimePercent: 38.4, avgStanceTime: 250, avgStepLength: 1190, timestamp: start + 1810_000 });
  return { name: 'running-gps-hr.fit', buffer: b.build(), start, expected: { activityType: 'running' } };
}

function makeWalking() {
  const start = ms('2026-12-13T08:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.walking, subSport: SUB_SPORT.casual_walking, title: 'Evening Recovery Run', serial: 44025507 });
  for (const rec of hrRecords(start, 1200, { every: 10, latBase: -33.87, longBase: 151.21, hr: () => 104, extra: { altitude: 20, speed: 1.35, cadence: 112, distance: 0 } })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.walking, subSport: SUB_SPORT.casual_walking, totalElapsedTime: 1260, totalTimerTime: 1200, totalDistance: 1600, totalCalories: 110, avgSpeed: 1.333, avgHR: 104, maxHR: 116, avgCadence: 112, totalAscent: 12, totalDescent: 12, trainingEffect: 1.2, timestamp: start + 1260_000 });
  return { name: 'walking-gps.fit', buffer: b.build(), start, expected: { activityType: 'walking' } };
}

function makeCycling() {
  const start = ms('2026-12-11T07:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.cycling, subSport: SUB_SPORT.road, title: 'Hill ride', serial: 44025508 });
  for (const rec of hrRecords(start, 3600, { every: 5, latBase: -33.9, longBase: 151.1, hr: (s) => 130 + Math.round(20 * Math.sin(s / 300)), extra: (s) => ({ altitude: 80 + Math.sin(s / 600) * 60, speed: 8.2 + Math.sin(s / 120), cadence: 88, distance: s * 8.2, power: 210 + Math.round(40 * Math.cos(s / 180)), temperature: 22 }) })) {
    b.record(rec);
  }
  b.lap({ totalElapsedTime: 1800, totalTimerTime: 1800, totalDistance: 14760, avgSpeed: 8.2, maxSpeed: 11, avgHR: 142, maxHR: 166, avgCadence: 88, avgPower: 215, maxPower: 360, totalAscent: 180, totalDescent: 150, timestamp: start + 1800_000 });
  b.lap({ totalElapsedTime: 1800, totalTimerTime: 1800, totalDistance: 14760, avgSpeed: 8.2, maxSpeed: 11, avgHR: 148, maxHR: 171, avgCadence: 88, avgPower: 205, maxPower: 340, totalAscent: 170, totalDescent: 160, timestamp: start + 3600_000 });
  b.session({ startTime: start, sport: SPORT.cycling, subSport: SUB_SPORT.road, totalElapsedTime: 3630, totalTimerTime: 3600, totalDistance: 29520, totalCalories: 720, avgSpeed: 8.2, maxSpeed: 11, avgHR: 145, maxHR: 174, avgCadence: 88, avgPower: 210, maxPower: 360, totalAscent: 350, totalDescent: 310, avgTemperature: 22, maxTemperature: 24, trainingEffect: 3.8, anaerobicTE: 1.5, numLaps: 2, normalizedPower: 224, timestamp: start + 3630_000 });
  return { name: 'cycling-speed-power.fit', buffer: b.build(), start, expected: { activityType: 'cycling' } };
}

function makeMotorised(subSport = SUB_SPORT.motocross, name = 'Saturday Motocross') {
  const start = ms('2026-12-19T09:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.motorcycling, subSport, title: name, serial: 44025509 });
  for (let i = 0; i < 3; i += 1) {
    b.lap({ totalElapsedTime: 900, totalTimerTime: 840, totalDistance: 3500, avgSpeed: 4.2, maxSpeed: 12, avgHR: 158 + i, maxHR: 176 + i, avgAltitude: 110, maxAltitude: 135, totalAscent: 45, totalDescent: 43, timestamp: start + (i + 1) * 900_000 });
  }
  for (const rec of hrRecords(start, 2700, { every: 5, latBase: -32.4, longBase: 151.7, hr: (s) => 145 + Math.round(18 * Math.sin(s / 60)), extra: (s) => ({ altitude: 110 + Math.sin(s / 180) * 18, speed: 4.2 + Math.sin(s / 60) * 3, distance: s * 4.2, cadence: 0, power: 0, temperature: 28 }) })) {
    b.record(rec);
  }
  b.session({ startTime: start, sport: SPORT.motorcycling, subSport, totalElapsedTime: 2700, totalTimerTime: 2520, totalDistance: 10500, totalCalories: 260, avgSpeed: 4.2, maxSpeed: 12, avgHR: 154, maxHR: 180, avgCadence: 0, avgPower: 0, maxPower: 0, totalAscent: 135, totalDescent: 128, avgAltitude: 110, maxAltitude: 135, avgTemperature: 28, trainingEffect: 2.6, anaerobicTE: 2.2, numLaps: 3, timestamp: start + 2700_000 });
  return { name: `${subSport === SUB_SPORT.enduro ? 'enduro' : 'motocross'}.fit`, buffer: b.build(), start, expected: { activityType: subSport === SUB_SPORT.enduro ? 'enduro' : 'motocross' } };
}

function makeMultisport() {
  const start = ms('2026-12-10T06:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.multisport, subSport: SUB_SPORT.generic, title: 'Triathlon brick', serial: 44025510 });
  b.sport({ sport: SPORT.swimming, subSport: SUB_SPORT.open_water, name: 'Swim' });
  b.session({ startTime: start, sport: SPORT.swimming, subSport: SUB_SPORT.open_water, totalElapsedTime: 900, totalTimerTime: 900, totalDistance: 750, avgHR: 132, maxHR: 150, numLaps: 1, timestamp: start + 900_000 });
  b.session({ startTime: start + 1_000_000, sport: SPORT.cycling, subSport: SUB_SPORT.road, totalElapsedTime: 1800, totalTimerTime: 1800, totalDistance: 12000, avgSpeed: 6.67, avgHR: 140, maxHR: 160, numLaps: 1, timestamp: start + 2_800_000 });
  b.session({ startTime: start + 2_900_000, sport: SPORT.running, subSport: SUB_SPORT.street, totalElapsedTime: 1200, totalTimerTime: 1200, totalDistance: 3000, avgSpeed: 2.5, avgHR: 152, maxHR: 168, numLaps: 1, timestamp: start + 4_100_000 });
  b.activity({ numSessions: 3, type: 1, event: EVENT.activity, eventType: EVENT_TYPE.stop_all, timestamp: start + 4_100_000 });
  for (const rec of hrRecords(start, 300, { every: 5, hr: (s) => 125 + Math.round(s / 20) })) b.record(rec);
  return { name: 'multisport.fit', buffer: b.build(), start, expected: { activityType: 'multisport' } };
}

function makeMissingHr() {
  const start = ms('2026-12-08T17:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.street, title: 'HR dropouts', serial: 44025511 });
  for (let s = 0; s < 1200; s += 5) {
    if (s % 60 >= 25 && s % 60 < 35) continue;
    b.record({ timestamp: start + s * 1000 + 1000, lat: -33.86 + s * 0.00001, long: 151.2 + s * 0.00001, altitude: 20, hr: s % 60 < 10 ? null : 140, speed: 3.0, cadence: 82, distance: s * 300 });
  }
  b.session({ startTime: start, sport: SPORT.running, subSport: SUB_SPORT.street, totalElapsedTime: 1200, totalTimerTime: 1200, totalDistance: 3600, totalCalories: 240, avgHR: 142, maxHR: 158, avgSpeed: 3, avgCadence: 82, timestamp: start + 1_200_000 });
  return { name: 'missing-hr.fit', buffer: b.build(), start, expected: { activityType: 'running' } };
}

function makeIrregularSmart() {
  const start = ms('2026-12-07T06:30:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.trail, title: 'Smart recording trail', serial: 44025512 });
  const intervals = [1, 3, 12, 2, 1, 25, 4, 2, 18, 1, 5, 30, 2, 8];
  let elapsed = 0, distance = 0;
  for (let i = 0; i < intervals.length; i += 1) {
    elapsed += intervals[i];
    distance += intervals[i] * 2.8;
    b.record({ timestamp: start + elapsed * 1000, lat: -33.6 + i * 0.0002, long: 150.2 + i * 0.0001, altitude: 210 + i * 4, hr: 140 + (i % 4), speed: 2.8, cadence: 80, distance: Math.round(distance) });
  }
  b.session({ startTime: start, sport: SPORT.running, subSport: SUB_SPORT.trail, totalElapsedTime: elapsed, totalTimerTime: elapsed, totalDistance: Math.round(distance), totalCalories: 120, avgHR: 143, maxHR: 152, avgSpeed: 2.8, totalAscent: 60, totalDescent: 20, numLaps: 1, timestamp: start + elapsed * 1000 });
  return { name: 'irregular-smart.fit', buffer: b.build(), start, expected: { activityType: 'trail_running', sampleCount: intervals.length } };
}

function makePaused() {
  const start = ms('2026-12-06T07:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.street, title: 'Paused run', serial: 44025513 });
  for (const rec of hrRecords(start, 1200, { every: 5, latBase: -33.85, longBase: 151.21, hr: () => 138, extra: { speed: 3.0, cadence: 84, distance: 0 } })) {
    const elapsed = (rec.timestamp - start) / 1000;
    rec.distance = Math.round((elapsed < 600 ? elapsed : Math.max(600, elapsed - 300)) * 3);
    b.record(rec);
  }
  b.event({ event: EVENT.timer, eventType: EVENT_TYPE.stop_all, timestamp: start + 600_000 });
  b.event({ event: EVENT.timer, eventType: EVENT_TYPE.start, data: 930, timestamp: start + 900_000 });
  b.event({ event: EVENT.timer, eventType: EVENT_TYPE.stop_all, timestamp: start + 1200_000 });
  b.session({ startTime: start, sport: SPORT.running, subSport: SUB_SPORT.street, totalElapsedTime: 1200, totalTimerTime: 900, totalMovingTime: 870, totalDistance: 2700, totalCalories: 190, avgHR: 138, maxHR: 150, avgSpeed: 3, avgCadence: 84, numLaps: 1, timestamp: start + 1_200_000 });
  return { name: 'paused-run.fit', buffer: b.build(), start, expected: { activityType: 'running' } };
}

function makeCrossMidnight() {
  const start = ms('2026-12-05T23:50:00Z'); // 10 minutes before midnight UTC
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.street, title: 'Late night run', serial: 44025514 });
  for (const rec of hrRecords(start, 1200, { every: 10, latBase: -33.85, longBase: 151.21, hr: () => 132, extra: { speed: 2.5, distance: 0 } })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.running, subSport: SUB_SPORT.street, totalElapsedTime: 1200, totalTimerTime: 1200, totalDistance: 3000, totalCalories: 200, avgHR: 132, maxHR: 148, avgSpeed: 2.5, timestamp: start + 1_200_000 });
  return { name: 'cross-midnight.fit', buffer: b.build(), start, expected: { localDateStart: '2026-12-05' } };
}

function makeDstBoundary() {
  // Australia/Sydney DST starts 2026-10-04 02:00 local; exercise timestamps are UTC
  const start = ms('2026-10-04T15:30:00Z'); // 2026-10-05 02:30 AEDT (post-boundary)
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.walking, subSport: SUB_SPORT.casual_walking, title: 'DST walk', serial: 44025515 });
  for (const rec of hrRecords(start, 1800, { every: 30, hr: () => 102, extra: { speed: 1.4, distance: 0 } })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.walking, subSport: SUB_SPORT.casual_walking, totalElapsedTime: 1800, totalTimerTime: 1800, totalDistance: 2520, totalCalories: 95, avgHR: 102, maxHR: 112, avgSpeed: 1.4, timestamp: start + 1_800_000 });
  return { name: 'dst-boundary.fit', buffer: b.build(), start, expected: { activityType: 'walking' } };
}

function makeMissingSession() {
  const start = ms('2026-12-04T06:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.running, subSport: SUB_SPORT.street, title: 'No session message', serial: 44025516 });
  for (const rec of hrRecords(start, 600, { every: 5, latBase: -33.8, longBase: 151.2, hr: () => 145, extra: (sec) => ({ speed: 3.1, distance: Math.round(sec * 3.1) }) })) b.record(rec);
  return { name: 'missing-session-summary.fit', buffer: b.build(), start, expected: { fallbackFromRecords: true } };
}

function makeDeveloperFields() {
  const start = ms('2026-12-03T17:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: 70, title: 'Developer field workout', serial: 44025517 });
  // builder fixture uses subSport 70 = hiit in current official profile, raw number
  b.developerDataId({ developerId: 1, applicationId: 'openhybrid-test', manufacturerId: 1, developerDataIndex: 0, applicationVersion: 1 });
  b.fieldDescription({ developerDataIndex: 0, fieldDefinitionNumber: 0, baseTypeId: 0x84, fieldName: 'synthetic_load', scale: 10, offset: 0, units: 'units', nativeFieldNum: 0 });
  b.fieldDescription({ developerDataIndex: 0, fieldDefinitionNumber: 1, baseTypeId: 0x02, fieldName: 'synthetic_flag', scale: 0, offset: 0, units: '', nativeFieldNum: 0 });
  b.add(20, [
    { num: 3, type: 'uint8', size: 1 }, { num: 253, type: 'uint32', size: 4 },
  ], { hr: 144, timestamp: start + 10_000 },
  [
    { num: 0, type: 'uint16', size: 2, developerDataIndex: 0 },
    { num: 1, type: 'uint8', size: 1, developerDataIndex: 0 },
  ], { '0:0': 1234, '0:1': 1 });
  b.add(20, [
    { num: 3, type: 'uint8', size: 1 }, { num: 253, type: 'uint32', size: 4 },
  ], { hr: 148, timestamp: start + 20_000 },
  [
    { num: 0, type: 'uint16', size: 2, developerDataIndex: 0 },
    { num: 1, type: 'uint8', size: 1, developerDataIndex: 0 },
  ], { '0:0': 1250, '0:1': 0 });
  b.session({ startTime: start, sport: SPORT.training, subSport: 70, totalElapsedTime: 120, totalTimerTime: 120, totalCalories: 30, avgHR: 146, maxHR: 152, timestamp: start + 120_000 });
  return { name: 'developer-fields.fit', buffer: b.build(), start, expected: { activityType: 'hiit', developerFieldNames: ['synthetic_load', 'synthetic_flag'] } };
}

function makeUnknownSport() {
  const start = ms('2026-12-02T10:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: 0, subSport: 0, title: 'Mystery activity', serial: 44025518 });
  for (const rec of hrRecords(start, 300, { every: 10, hr: () => 118 })) b.record(rec);
  b.session({ startTime: start, sport: 0, subSport: 0, totalElapsedTime: 300, totalTimerTime: 300, totalCalories: 45, avgHR: 118, maxHR: 130, timestamp: start + 300_000 });
  return { name: 'unknown-sport.fit', buffer: b.build(), start, expected: { activityType: 'other' } };
}

function makeNoHrZones() {
  const start = ms('2026-12-01T06:00:00Z');
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.training, subSport: 70, title: 'HIIT without zones', serial: 44025519 });
  for (const rec of hrRecords(start, 900, { every: 5, hr: (s) => 135 + Math.round(20 * Math.sin(s / 40)) })) b.record(rec);
  b.session({ startTime: start, sport: SPORT.training, subSport: 70, totalElapsedTime: 900, totalTimerTime: 900, totalCalories: 160, avgHR: 141, maxHR: 166, trainingEffect: 3.3, anaerobicTE: 2.5, timestamp: start + 900_000 });
  return { name: 'no-hr-zones.fit', buffer: b.build(), start, expected: { activityType: 'hiit', zonesNull: true } };
}

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

export function requiredFitFixtures() {
  return {
    f45: cached('f45', makeF45),
    functionalNoDistance: cached('functional-no-distance', makeFunctionalNoDistance),
    hiitIntervals: cached('hiit-intervals', makeHiitIntervals),
    strengthNoEvidence: cached('strength-no-evidence', makeStrengthNoEvidence),
    strengthSets: cached('strength-sets', makeStrengthSets),
    running: cached('running', makeRunning),
    walking: cached('walking', makeWalking),
    cycling: cached('cycling', makeCycling),
    motocross: cached('motocross', () => makeMotorised(SUB_SPORT.motocross, 'Saturday Motocross')),
    enduro: cached('enduro', () => makeMotorised(SUB_SPORT.enduro, 'Dungog Enduro')),
    multisport: cached('multisport', makeMultisport),
    missingHr: cached('missing-hr', makeMissingHr),
    smartRecording: cached('smart-recording', makeIrregularSmart),
    paused: cached('paused', makePaused),
    crossMidnight: cached('cross-midnight', makeCrossMidnight),
    dstBoundary: cached('dst-boundary', makeDstBoundary),
    missingSession: cached('missing-session', makeMissingSession),
    developerFields: cached('developer-fields', makeDeveloperFields),
    unknownSport: cached('unknown-sport', makeUnknownSport),
    noHrZones: cached('no-hr-zones', makeNoHrZones),
  };
}

export function corruptFitBuffer() {
  return new Uint8Array([0x0e, 0x10, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00, 0x2e, 0x46, 0x49, 0x54, 0x00, 0x00, 0x40, 0x00]);
}

export function truncatedFitBuffer(full = makeRunning().buffer) {
  return full.slice(0, Math.min(full.length, 60));
}

export function veryLargeFitBuffer({ minutes = 180, everySeconds = 1 } = {}) {
  const start = ms('2026-11-30T06:00:00Z');
  const seconds = minutes * 60;
  const b = new FitBuilder();
  baseHeaders(b, { start, sport: SPORT.cycling, subSport: SUB_SPORT.road, title: 'Long endurance synthetic', serial: 44025520 });
  // Build records via efficient raw message buffers using the same definition.
  const count = Math.ceil(seconds / everySeconds);
  for (let i = 0; i < count; i += 1) {
    const s = i * everySeconds;
    b.record({ timestamp: start + s * 1000, lat: -33.9 + s * 0.000001, long: 151.1 + s * 0.000001, altitude: 120 + Math.sin(s / 600) * 80, hr: 128 + Math.round(20 * Math.sin(s / 240)), cadence: 87, speed: 7.5, distance: Math.round(s * 7.5), power: 190 + Math.round(35 * Math.cos(s / 200)), temperature: 24 });
  }
  b.session({ startTime: start, sport: SPORT.cycling, subSport: SUB_SPORT.road, totalElapsedTime: seconds, totalTimerTime: seconds, totalDistance: Math.round(seconds * 7.5), totalCalories: 1800, avgSpeed: 7.5, maxSpeed: 10.5, avgHR: 138, maxHR: 162, avgCadence: 87, avgPower: 192, maxPower: 310, totalAscent: 600, totalDescent: 560, avgTemperature: 24, trainingEffect: 42, anaerobicTE: 12, numLaps: 1, timestamp: start + seconds * 1000 });
  return { name: 'very-large-endurance.fit', buffer: b.build(), start, count };
}

export function makeCustomFitFixture() {
  // Generic hook for tests wanting a one-off synthetic fixture builder.
  return new FitBuilder();
}
