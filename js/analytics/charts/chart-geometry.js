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
  const sanitizeValue = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return allowNegative ? null : 0;
    if (allowNegative) return number;
    return number > 0 ? number : 0;
  };
  const rawValues = (Array.isArray(input.values) ? input.values : []).map(sanitizeValue);
  const values = rawValues.map((value) => (value == null ? 0 : value));
  const previousValues = (Array.isArray(input.previousValues) ? input.previousValues : [])
    .map(sanitizeValue)
    .map((value) => (value == null ? 0 : value));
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
  const finiteValues = [...seriesFinite, ...extraValues];
  const allValues = [...finiteValues, ...previousValues];
  const maxObserved = allValues.length ? Math.max(...allValues) : 0;
  const minFinite = finiteValues.length ? Math.min(...finiteValues) : 0;
  const positive = finiteValues.filter((value) => value > 0);
  const minObserved = positive.length ? Math.min(...positive) : 0;
  const zeroBaseline = input.zeroBaseline !== false && !allowNegative;
  const tickCount = Math.max(2, Math.min(5, Number(input.yTickCount) || 3));

  let minValue = 0;
  let maxValue = 1;
  if (zeroBaseline) {
    minValue = 0;
    maxValue = niceCeil(maxObserved || 1);
  } else if (maxObserved > 0 || allowNegative && finiteValues.length > 0) {
    const spread = maxObserved - minObserved;
    const pad = spread > 0 ? spread * 0.18 : Math.max(1, Math.abs(maxObserved) * 0.06);
    minValue = allowNegative ? minFinite - pad : Math.max(0, minObserved - pad);
    maxValue = maxObserved + pad;
    if (maxValue <= minValue) maxValue = minValue + 1;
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
  const toY = (value) => plotTop + (1 - (value - minValue) / (maxValue - minValue || 1)) * innerHeight;

  const points = values.map((value, index) => ({
    x: toX(index),
    y: toY(value),
    value,
    index,
    ...(rawValues[index] == null ? { missing: true } : {}),
  }));
  const previousPoints = previousValues.length
    ? previousValues.map((value, index) => ({
      x: plotLeft + (previousValues.length <= 1 ? innerWidth / 2 : (index / (previousValues.length - 1)) * innerWidth),
      y: toY(value),
      value,
      index,
    }))
    : [];

  const gapBefore = Array.isArray(input.gapBefore) ? input.gapBefore : null;
  const linear = input.linear === true;
  const buildPath = (pts, broken = false) => {
    if (!pts.length) return '';
    let path = '';
    let segmentStart = 0;
    const flush = (from, to) => {
      const slice = pts.slice(from, to);
      if (!slice.length) return;
      if (linear) {
        path += `${path ? ' ' : ''}M ${slice[0].x.toFixed(1)},${slice[0].y.toFixed(1)}`;
        for (let i = 1; i < slice.length; i += 1) path += ` L ${slice[i].x.toFixed(1)},${slice[i].y.toFixed(1)}`;
      } else {
        path += `${path ? ' ' : ''}${smoothPath(slice)}`;
      }
    };
    if (broken && gapBefore) {
      for (let i = 1; i < pts.length; i += 1) {
        if (gapBefore[i]) { flush(segmentStart, i); segmentStart = i; }
      }
    }
    flush(segmentStart, pts.length);
    return path;
  };
  const linePath = buildPath(points, true);
  const hasBreaks = !!(gapBefore && gapBefore.some(Boolean));
  let areaPath = '';
  if (points.length && values.some((value) => value != null)) {
    if (hasBreaks) {
      // Build one closed area polygon per contiguous segment, joined in one path.
      const segments = [];
      let start = 0;
      for (let i = 1; i < points.length; i += 1) {
        if (gapBefore[i]) { segments.push([start, i]); start = i; }
      }
      segments.push([start, points.length]);
      areaPath = segments.map(([from, to]) => {
        const slice = points.slice(from, to).filter((p) => !p.missing);
        if (!slice.length) return '';
        let p = linear ? `M ${slice[0].x.toFixed(1)},${slice[0].y.toFixed(1)}` : smoothPath(slice);
        if (linear) for (let i = 1; i < slice.length; i += 1) p += ` L ${slice[i].x.toFixed(1)},${slice[i].y.toFixed(1)}`;
        return `${p} L ${slice[slice.length - 1].x.toFixed(1)},${plotBottom.toFixed(1)} L ${slice[0].x.toFixed(1)},${plotBottom.toFixed(1)} Z`;
      }).filter(Boolean).join(' ');
    } else {
      areaPath = linear
        ? `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}${points.slice(1).map((p) => ` L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')} L ${points[points.length - 1].x.toFixed(1)},${plotBottom.toFixed(1)} L ${points[0].x.toFixed(1)},${plotBottom.toFixed(1)} Z`
        : `${linePath} L ${points[points.length - 1].x.toFixed(1)},${plotBottom.toFixed(1)} L ${points[0].x.toFixed(1)},${plotBottom.toFixed(1)} Z`;
    }
  }
  const previousPath = previousPoints.length && previousValues.some((value) => value > 0)
    ? smoothPath(previousPoints)
    : '';
  const xFor = (xValue) => {
    if (!useXValues || xSpan <= 0) return plotLeft + innerWidth / 2;
    return plotLeft + ((Number(xValue) - xMin) / xSpan) * innerWidth;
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
