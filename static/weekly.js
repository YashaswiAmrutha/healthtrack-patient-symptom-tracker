"use strict";

// Calendar days use UTC, matching the weekly snapshot and trend API.
function utcDayStart(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function summarizePeriod(logs, days, now = new Date()) {
  const dayMs = 86400000;
  const end = utcDayStart(now);
  const start = end - (days - 1) * dayMs;
  const daily = Array.from({ length: days }, (_, i) => ({
    date: start + i * dayMs, count: 0, entries: []
  }));
  const entries = logs.filter(log => {
    const day = utcDayStart(new Date(log.timestamp));
    return day >= start && day <= end;
  });
  const symptoms = new Map();
  let total = 0;
  let peak = null;
  for (const log of entries) {
    const index = (utcDayStart(new Date(log.timestamp)) - start) / dayMs;
    daily[index].count++;
    daily[index].entries.push(log);
    total += log.severity;
    if (!peak || log.severity >= peak.severity) peak = log;
    const key = log.description.toLocaleLowerCase();
    const item = symptoms.get(key) || { label: log.description, count: 0 };
    item.count++;
    symptoms.set(key, item);
  }
  const ranked = [...symptoms.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return {
    start, end, daily, entries, count: entries.length,
    average: entries.length ? total / entries.length : null,
    top: ranked[0] || null,
    tiedTopCount: ranked.length ? ranked.filter(item => item.count === ranked[0].count).length : 0,
    peak
  };
}

function summarizeWeek(logs, now = new Date()) {
  return summarizePeriod(logs, 7, now);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { utcDayStart, summarizePeriod, summarizeWeek };
}
