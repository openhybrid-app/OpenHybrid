// @ts-check
// =============================================================================
// CHART GEOMETRY (js/analytics/charts/chart-geometry.js)
//
// Pure SVG geometry for the shared interactive chart. Formatting and data
// ownership stay with the caller; this module only turns a numeric series into
// coordinates, paths and y-axis ticks. Zero-baseline charts (volume, sets,
// sessions, distance) keep rest/missing periods visible at zero; zoomed charts
// (e.g. e1RM) pad around the observed range instead of exaggerating flat data.
// =============================================================================

/**
 * @param {number} value
 * @returns {number}
 */
export function niceCeil(value) {
  const number = Number(value);
  if (!(number > 0) || !Number.isFinite(number)) return 1;
  const exponent = Math.floor(Math.log10(number));
  const magnitude = 10 ** exponent;
  const fraction = number / magnitude;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * magnitude;
}

function smoothPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const tension = 0.3;
    const dx = p1.x - p0.x;
    const c1x = p0.x + dx * tension;
    const c2x = p1.x - dx * tension;
    d += ` C ${c1x.toFixed(1)},${p0.y.toFixed(1)} ${c2x.toFixed(1)},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
  }
  return d;
}

/**
 * @typedef {Object} ChartGeometry
 * @property {boolean} hasData
 * @property {number} width
 * @property {number} height
 * @property {{ top:number, right:number, bottom:number, left:number }} padding
 * @property {number} plotLeft
 * @property {number} plotRight
 * @property {number} plotTop
 * @property {number} plotBottom
 * @property {number} innerWidth
 * @property {number} innerHeight
 * @property {number} minValue
 * @property {number} maxValue
 * @property {Array<{ x:number, y:number, value:number, index:number, missing?:boolean }>} points
 * @property {Array<{ x:number, y:number, value:number, index:number }>} previousPoints
 * @property {string} linePath
 * @property {string} areaPath
 * @property {string} previousPath
 * @property {Array<{ value:number, y:number, fraction:number }>} yTicks
 * @property {(xValue:number)=>number} xFor
 * @property {(value:number)=>number} yFor
 * @property {boolean} useXValues
 * @property {number[]|null} xValues
 * @property {number} xMin
 * @property {number} xMax
 * @property {boolean} linear
 */

/**
 * @param {{
 *   values: number[],
 *   previousValues?: number[],
 *   width?: number,
 *   height?: number,
 *   padding?: { top?: number, right?: number, bottom?: number, left?: number },
 *   zeroBaseline?: boolean,
 *   yTickCount?: number,
 *   xValues?: number[],
 *   gapBefore?: boolean[],
 *   linear?: boolean,
 *   allowNegative?: boolean,
 *   extraValues?: number[],
 *   yDomain?: { min?: number, max?: number } | [number, number],
 * }} input
 * @returns {ChartGeometry}
 */
export function computeChartGeometry(input) {
  const allowNegative = input.allowNegative === true;
  // Preserve genuinely missing readings as breaks instead of silently plotting
  // them as zero. Genuine numeric zeros remain real points on the baseline.
  const sanitizeValue = (value) => {
    if (value == null || value === '' || typeof value === 'boolean') return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    if (allowNegative) return number;
    return number > 0 ? number : 0;
  };
  const rawValues = (Array.isArray(input.values) ? input.values : []).map(sanitizeValue);
  const values = rawValues.map((value) => (value == null ? 0 : value));
  const previousRawValues = (Array.isArray(input.previousValues) ? input.previousValues : []).map(sanitizeValue);
  const previousValues = previousRawValues.map((value) => (value == null ? 0 : value));
  const width = Number(input.width) || 360;
  const height = Number(input.height) || 210;
  const padding = {
    top: Number(input.padding?.top) || 26,
    right: Number(input.padding?.right) || 12,
    bottom: Number(input.padding?.bottom) || 30,
    left: Number(input.padding?.left) || 42,
  };
  const plotLeft = padding.left;
  const plotRight = width - padding.right;
  const plotTop = padding.top;
  const plotBottom = height - padding.bottom;
  const innerWidth = Math.max(1, plotRight - plotLeft);
  const innerHeight = Math.max(1, plotBottom - plotTop);
  const seriesFinite = rawValues.filter((value) => value != null);
  const extraValues = (Array.isArray(input.extraValues) ? input.extraValues : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
  const finiteValues = [...seriesFinite, ...extraValues, ...previousRawValues.filter((value) => value != null)];
  const maxObserved = finiteValues.length ? Math.max(...finiteValues) : 0;
  const minFinite = finiteValues.length ? Math.min(...finiteValues) : 0;
  // Include genuine zero readings in the non-zero-baseline domain so a zero
  // cadence/speed sample plots inside the frame instead of below the chart.
  const minObserved = finiteValues.length ? Math.min(...finiteValues) : 0;
  const zeroBaseline = input.zeroBaseline !== false && !allowNegative;
  const tickCount = Math.max(2, Math.min(5, Number(input.yTickCount) || 3));

  let minValue = 0;
  let maxValue = 1;
  if (zeroBaseline) {
    minValue = allowNegative ? Math.min(0, minFinite) : 0;
    maxValue = niceCeil(Math.max(maxObserved || 1, 1));
  } else if (maxObserved > 0 || (allowNegative && finiteValues.length > 0) || finiteValues.includes(0)) {
    const spread = maxObserved - minObserved;
    const pad = spread > 0 ? spread * 0.18 : Math.max(1, Math.abs(maxObserved) * 0.06);
    minValue = allowNegative ? minFinite - pad : Math.max(0, minObserved - pad);
    maxValue = maxObserved + pad;
    if (maxValue <= minValue) maxValue = minValue + 1;
  }
  // A single finite point (or a point exactly at a boundary) still gets a
  // usable vertical span rather than dividing by zero or dangling outside.
  if (!(Number.isFinite(minValue)) || !(Number.isFinite(maxValue)) || !(maxValue > minValue)) {
    minValue = 0;
    maxValue = Math.max(1, maxObserved + 1);
  }
  const rawDomain = input.yDomain;
  const domain = Array.isArray(rawDomain)
    ? [Number(rawDomain[0]), Number(rawDomain[1])]
    : rawDomain && typeof rawDomain === 'object'
      ? [Number(rawDomain.min), Number(rawDomain.max)]
      : null;
  if (domain && Number.isFinite(domain[0]) && Number.isFinite(domain[1]) && domain[1] > domain[0]) {
    minValue = domain[0];
    maxValue = domain[1];
  }

  const xValues = Array.isArray(input.xValues) ? input.xValues.map((value) => Number(value)) : null;
  const useXValues = !!(xValues && xValues.length === values.length && xValues.every((value) => Number.isFinite(value)));
  const xMin = useXValues ? Math.min(...xValues) : 0;
  const xMax = useXValues ? Math.max(...xValues) : Math.max(0, values.length - 1);
  const xSpan = xMax - xMin;
  const toX = (index) => {
    if (useXValues) {
      if (xSpan <= 0) return plotLeft + innerWidth / 2;
      return plotLeft + ((xValues[index] - xMin) / xSpan) * innerWidth;
    }
    if (values.length <= 1) return plotLeft + innerWidth / 2;
    return plotLeft + (index / (values.length - 1)) * innerWidth;
  };
  const clampY = (value) => Math.max(plotTop, Math.min(plotBottom, Math.max(0, value)));
  const toY = (value) => clampY(plotTop + (1 - (value - minValue) / (maxValue - minValue || 1)) * innerHeight);

  const points = values.map((value, index) => {
    const missing = rawValues[index] == null;
    return {
      x: toX(index),
      y: missing ? plotBottom : toY(value),
      value,
      index,
      ...(missing ? { missing: true } : {}),
    };
  });
  const previousPoints = previousValues.length
    ? previousValues
      .map((value, index) => ({
        x: plotLeft + (previousValues.length <= 1 ? innerWidth / 2 : (index / (previousValues.length - 1)) * innerWidth),
        y: previousRawValues[index] == null ? plotBottom : toY(value),
        value,
        index,
        ...(previousRawValues[index] == null ? { missing: true } : {}),
      }))
      .filter((point) => !point.missing)
    : [];

  const gapBefore = Array.isArray(input.gapBefore) ? input.gapBefore : null;
  const linear = input.linear === true;
  const breakBefore = (index, broken) =>
    points[index]?.missing === true || (broken && gapBefore?.[index] === true);
  const buildPath = (pts, broken = false) => {
    if (!pts.length) return '';
    let path = '';
    let segment = [];
    const flush = () => {
      if (!segment.length) return;
      if (linear) {
        let d = `${path ? ' ' : ''}M ${segment[0].x.toFixed(1)},${segment[0].y.toFixed(1)}`;
        for (let i = 1; i < segment.length; i += 1) d += ` L ${segment[i].x.toFixed(1)},${segment[i].y.toFixed(1)}`;
        path += d;
      } else {
        path += `${path ? ' ' : ''}${smoothPath(segment)}`;
      }
      segment = [];
    };
    for (let i = 0; i < pts.length; i += 1) {
      if (breakBefore(i, broken)) { flush(); continue; }
      segment.push(pts[i]);
    }
    flush();
    return path;
  };
  const linePath = buildPath(points, true);
  const hasBreaks = points.some((point, index) => breakBefore(index, true));
  let areaPath = '';
  if (points.length && values.some((value) => value != null)) {
    const segments = [];
    let current = [];
    for (let i = 0; i < points.length; i += 1) {
      if (breakBefore(i, true)) {
        if (current.length) segments.push(current);
        current = [];
        continue;
      }
      current.push(points[i]);
    }
    if (current.length) segments.push(current);
    areaPath = segments.map((slice) => {
      if (!slice.length) return '';
      let p = linear ? `M ${slice[0].x.toFixed(1)},${slice[0].y.toFixed(1)}` : smoothPath(slice);
      if (linear) for (let i = 1; i < slice.length; i += 1) p += ` L ${slice[i].x.toFixed(1)},${slice[i].y.toFixed(1)}`;
      return `${p} L ${slice[slice.length - 1].x.toFixed(1)},${plotBottom.toFixed(1)} L ${slice[0].x.toFixed(1)},${plotBottom.toFixed(1)} Z`;
    }).filter(Boolean).join(' ');
  }
  const previousPath = previousPoints.length && previousValues.some((value) => value > 0)
    ? smoothPath(previousPoints)
    : '';
  const xFor = (xValue) => {
    if (!useXValues || xSpan <= 0) return plotLeft + innerWidth / 2;
    const raw = plotLeft + ((Number(xValue) - xMin) / xSpan) * innerWidth;
    return Math.max(plotLeft, Math.min(plotRight, raw));
  };
  const yFor = (value) => toY(Number(value));

  const yTicks = Array.from({ length: tickCount }, (_, index) => {
    const fraction = index / (tickCount - 1);
    const value = minValue + (maxValue - minValue) * fraction;
    return { value, y: toY(value), fraction };
  }).reverse();

  return {
    hasData: seriesFinite.some((value) => Number(value) > 0),
    width,
    height,
    padding,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    innerWidth,
    innerHeight,
    minValue,
    maxValue,
    points,
    previousPoints,
    linePath,
    areaPath,
    previousPath,
    yTicks,
    xFor,
    yFor,
    useXValues,
    xValues,
    xMin,
    xMax,
    linear,
  };
}

/**
 * Pick up to `maxLabels` x-axis indices including both ends, spread evenly and
 * never closer than `minGap` slots.
 * @param {number} count
 * @param {number} maxLabels
 * @param {number} [minGap]
 */
export function xLabelIndexes(count, maxLabels = 4, minGap = 1) {
  if (!(count > 0)) return [];
  if (count <= maxLabels) return Array.from({ length: count }, (_, index) => index);
  const gap = Math.max(minGap, Math.ceil(count / maxLabels));
  const out = [];
  for (let index = 0; index < count; index += gap) out.push(index);
  if (out[out.length - 1] !== count - 1) {
    if (count - 1 - out[out.length - 1] < gap / 2 && out.length > 1) out.pop();
    out.push(count - 1);
  }
  return out;
}
