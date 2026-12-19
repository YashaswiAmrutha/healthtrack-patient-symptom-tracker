const test = require("node:test");
const assert = require("node:assert/strict");
const { summarizeWeek } = require("../static/weekly.js");

const now = new Date("2026-12-19T15:00:00Z");
const log = (description, severity, timestamp) => ({ description, severity, timestamp });

test("weekly summary includes seven UTC days and excludes adjacent days", () => {
  const week = summarizeWeek([
    log("Old", 10, "2026-12-12T23:59:59Z"),
    log("Headache", 4, "2026-12-13T00:00:00Z"),
    log("headache", 8, "2026-12-19T12:00:00Z"),
    log("Fatigue", 3, "2026-12-19T14:00:00Z"),
    log("Future", 9, "2026-12-20T00:00:00Z")
  ], now);
  assert.equal(week.count, 3);
  assert.equal(week.average, 5);
  assert.equal(week.top.count, 2);
  assert.equal(week.peak.severity, 8);
  assert.deepEqual(week.daily.map(day => day.count), [1, 0, 0, 0, 0, 0, 2]);
});

test("empty weeks and tied symptoms are represented explicitly", () => {
  const empty = summarizeWeek([], now);
  assert.equal(empty.average, null);
  assert.equal(empty.top, null);
  assert.equal(empty.peak, null);
  const tied = summarizeWeek([
    log("Pain", 2, "2026-12-19T00:00:00Z"),
    log("Fatigue", 4, "2026-12-19T01:00:00Z")
  ], now);
  assert.equal(tied.tiedTopCount, 2);
});
