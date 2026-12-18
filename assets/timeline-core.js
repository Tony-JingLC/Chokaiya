/*
 * Shared by build.mjs (Node) and assets/site.js (browser).
 * A "recent" item is visible from its publication moment until 00:00
 * (Asia/Shanghai) at the start of the day after its seven-day window.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ChokaiTimeline = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const WINDOW_DAYS = 7;
  const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
  const CATEGORY_BY_TYPE = {
    blog: 'blog',
    'project-update': 'projects',
    'project-release': 'projects',
    'photography-output': 'photography'
  };
  const SERIES = ['blog', 'projects', 'photography'];

  function toMs(value) {
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    return Date.parse(value);
  }

  function shanghaiDayKey(value) {
    const ms = toMs(value);
    if (!Number.isFinite(ms)) return '';
    return new Date(ms + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
  }

  function startOfShanghaiDay(value) {
    const ms = toMs(value);
    if (!Number.isFinite(ms)) return NaN;
    return Math.floor((ms + SHANGHAI_OFFSET_MS) / DAY_MS) * DAY_MS - SHANGHAI_OFFSET_MS;
  }

  function expiresAt(publishedAt) {
    const start = startOfShanghaiDay(publishedAt);
    return Number.isFinite(start) ? start + WINDOW_DAYS * DAY_MS : NaN;
  }

  function isVisibleAt(publishedAt, now) {
    const published = toMs(publishedAt);
    const current = toMs(now === undefined ? Date.now() : now);
    if (!Number.isFinite(published) || !Number.isFinite(current)) return false;
    return published <= current && current < expiresAt(published);
  }

  function categoryForType(type) {
    return CATEGORY_BY_TYPE[type] || null;
  }

  function niceScale(maxValue) {
    const max = Math.max(0, Number(maxValue) || 0);
    if (max <= 3) {
      const top = Math.max(1, max);
      const ticks = [];
      for (let value = 0; value <= top; value++) ticks.push(value);
      return { max: top, ticks };
    }
    const rough = max / 3;
    const power = 10 ** Math.floor(Math.log10(rough));
    const fraction = rough / power;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
    const step = nice * power;
    const top = Math.ceil(max / step) * step;
    const ticks = [];
    for (let value = 0; value <= top + 1e-9; value += step) ticks.push(Number(value.toFixed(10)));
    return { max: top, ticks };
  }

  function buildChartData(outputs, now) {
    const current = toMs(now === undefined ? Date.now() : now);
    const todayKey = shanghaiDayKey(current);
    const [year, month, day] = todayKey.split('-').map(Number);
    const days = [];
    for (let offset = WINDOW_DAYS - 1; offset >= 0; offset--) {
      const date = new Date(Date.UTC(year, month - 1, day - offset));
      const key = date.toISOString().slice(0, 10);
      const mm = String(date.getUTCMonth() + 1);
      const dd = String(date.getUTCDate());
      days.push({ key, label: `${mm}/${dd}`, timestamp: Date.parse(`${key}T00:00:00+08:00`) });
    }
    const series = { blog: [], projects: [], photography: [] };
    for (const key of SERIES) series[key] = days.map(() => 0);
    for (const output of Array.isArray(outputs) ? outputs : []) {
      if (!output) continue;
      const published = toMs(output.publishedAt);
      if (!isVisibleAt(published, current)) continue;
      const category = categoryForType(output.type);
      if (!category) continue;
      const index = days.findIndex(dayEntry => dayEntry.key === shanghaiDayKey(published));
      if (index >= 0) series[category][index] += 1;
    }
    const totals = {};
    let maxValue = 0;
    for (const key of SERIES) {
      totals[key] = series[key].reduce((sum, value) => sum + value, 0);
      maxValue = Math.max(maxValue, ...series[key]);
    }
    const totalOutputs = totals.blog + totals.projects + totals.photography;
    return { days, series, totals, maxValue, totalOutputs, scale: niceScale(maxValue) };
  }

  function escapeHtml(value) {
    return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  // Site UI displays digit zero in the brand's Ō style. Only apply this to
  // generated labels/counters, never to user-authored article or upload text.
  function stylizeZeros(value) {
    return String(value).replaceAll('0', 'Ō');
  }

  /*
   * labels: { recentOutputs, blog, projects, photography, noRecentOutputs, chartAria }
   * The same markup is rendered at build time and refreshed in the browser.
   */
  function renderOutputChartSvg(data, labels) {
    const width = 260;
    const height = 150;
    const left = 26;
    const right = 6;
    const top = 12;
    const bottom = 122;
    const plotWidth = width - left - right;
    const plotHeight = bottom - top;
    const x = index => left + (index / (data.days.length - 1)) * plotWidth;
    const y = value => bottom - (value / data.scale.max) * plotHeight;
    const parts = [];
    parts.push(`<svg class="output-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(labels.chartAria)}" xmlns="http://www.w3.org/2000/svg">`);
    parts.push(`<title>${escapeHtml(labels.recentOutputs)}</title>`);
    for (const tick of data.scale.ticks) {
      parts.push(`<line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(tick)}" y2="${y(tick)}"></line>`);
      parts.push(`<text class="chart-axis-text" x="${left - 6}" y="${y(tick) + 2.6}" text-anchor="end">${stylizeZeros(tick)}</text>`);
    }
    data.days.forEach((dayEntry, index) => {
      parts.push(`<text class="chart-axis-text" x="${x(index)}" y="${bottom + 17}" text-anchor="middle">${escapeHtml(stylizeZeros(dayEntry.label))}</text>`);
    });
    for (const key of SERIES) {
      const values = data.series[key];
      if (!data.totals[key]) continue;
      const path = values.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(2)} ${y(value).toFixed(2)}`).join(' ');
      parts.push(`<path class="chart-series chart-series--${key}" d="${path}" fill="none"></path>`);
      values.forEach((value, index) => {
        parts.push(`<circle class="chart-point chart-point--${key}" cx="${x(index).toFixed(2)}" cy="${y(value).toFixed(2)}" r="2.6"><title>${escapeHtml(stylizeZeros(`${labels[key]} · ${data.days[index].label}: ${value}`))}</title></circle>`);
      });
    }
    if (data.totalOutputs === 0) {
      parts.push(`<text class="chart-empty-label" x="${left + plotWidth / 2}" y="${top + plotHeight / 2}" text-anchor="middle">${escapeHtml(labels.noRecentOutputs)}</text>`);
    }
    parts.push('</svg>');
    const header = SERIES.map(key => `<th scope="col">${escapeHtml(labels[key])}</th>`).join('');
    const rows = data.days.map((dayEntry, index) => `<tr><th scope="row" aria-label="${escapeHtml(dayEntry.key)}">${escapeHtml(stylizeZeros(dayEntry.key))}</th>${SERIES.map(key => { const value = data.series[key][index]; return `<td aria-label="${value}">${stylizeZeros(value)}</td>`; }).join('')}</tr>`).join('');
    parts.push(`<table class="visually-hidden"><caption>${escapeHtml(labels.recentOutputs)}</caption><thead><tr><th scope="col">${escapeHtml(labels.day || '')}</th>${header}</tr></thead><tbody>${rows}</tbody></table>`);
    return parts.join('');
  }

  return {
    DAY_MS,
    WINDOW_DAYS,
    SERIES,
    toMs,
    shanghaiDayKey,
    startOfShanghaiDay,
    expiresAt,
    isVisibleAt,
    categoryForType,
    niceScale,
    buildChartData,
    renderOutputChartSvg,
    stylizeZeros
  };
});
