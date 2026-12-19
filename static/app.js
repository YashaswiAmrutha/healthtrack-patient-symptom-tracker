"use strict";

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  clipboard: '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
  chart: '<path d="M3 19h18M5 15l5-5 4 3 6-8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  chevrons: '<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  pulse: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21v-2a7 7 0 0 1 14 0v2m2-16a3.5 3.5 0 0 1 0 7m1 3a6 6 0 0 1 3 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}
document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = icon(el.dataset.icon); });

const $ = id => document.getElementById(id);
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
const formatDay = (date, options = { month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat(undefined, options).format(date);
const formatTime = stamp => new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
}).format(new Date(stamp));

let patient = "demo-patient";
try { patient = localStorage.getItem("healthtrack.patient") || patient; } catch (_) { /* Storage may be unavailable. */ }
let logs = [];
let days = [];
let view = "overview";
let requestVersion = 0;
let toastTimer;
const DAY = 86400000;
let weekDays = [];
let activeWeekBar = null;
let weekPinned = false;
let weekHideTimer;

function setNotice(element, message) {
  element.textContent = message || "";
  element.hidden = !message;
}
function toast(message) {
  setNotice($("toast"), message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setNotice($("toast"), ""), 3500);
}
async function api(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (_) {
    throw new Error("Cannot connect to HealthTrack. Check your connection and try again.");
  }
  let body;
  try { body = await response.json(); } catch (_) { throw new Error("The server returned an unexpected response."); }
  if (!response.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body;
}
function updatePatientLabel() {
  $("patient-name").textContent = patient === "demo-patient" ? "Demo patient" : "Patient journal";
  $("patient-id").textContent = patient;
  $("patient-switch").title = "Switch patient journal";
}
async function refresh() {
  const version = ++requestVersion;
  const base = "/api/patients/" + encodeURIComponent(patient);
  setNotice($("page-error"), "");
  try {
    const range = $("trend-range").value;
    const [history, trend] = await Promise.all([api(base + "/logs"), api(base + "/trends?days=" + range)]);
    if (version !== requestVersion) return;
    logs = history.logs;
    days = trend.days;
    render();
  } catch (error) {
    if (version !== requestVersion) return;
    logs = [];
    days = [];
    render();
    setNotice($("page-error"), "Could not load the journal. " + error.message);
  }
}

function renderPulse() {
  const now = new Date();
  const today = utcDayStart(now);
  const recent = [], previous = [], buckets = Array.from({ length: 7 }, () => []);
  for (const log of logs) {
    const date = new Date(log.timestamp);
    const day = utcDayStart(date);
    const age = Math.round((today - day) / DAY);
    if (age >= 0 && age < 7) {
      recent.push(log.severity);
      buckets[6 - age].push(log.severity);
    } else if (age >= 7 && age < 14) previous.push(log.severity);
  }
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  if (recent.length && previous.length) {
    const delta = mean(recent) - mean(previous);
    const rounded = Math.round(delta * 10) / 10;
    $("pulse-title").textContent = rounded === 0 ? "Average severity is steady" :
      "Average severity is " + Math.abs(rounded).toFixed(1) + " points " + (rounded < 0 ? "lower" : "higher");
    $("pulse-description").textContent = "Last 7 days vs previous 7 days · " + recent.length + " vs " + previous.length + " entries";
  } else {
    $("pulse-title").textContent = recent.length ? "Your recent symptom picture" : "Your journal pulse starts here";
    $("pulse-description").textContent = recent.length
      ? recent.length + " entries in the last 7 days · More history is needed for a comparison."
      : "Log symptoms to see a weekly comparison here.";
  }
  const points = buckets.map((values, i) => values.length
    ? [8 + i * 27, 65 - mean(values) * 5.7] : null).filter(Boolean);
  $("hero-sparkline").innerHTML = points.length ? '<svg viewBox="0 0 180 72" aria-hidden="true">' +
    '<polyline points="' + points.map(p => p.join(",")).join(" ") +
    '" fill="none" stroke="#e6d9ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    points.map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="#fff"/>').join("") + '</svg>' : "";
}

function renderWeeklySummary() {
  const week = summarizeWeek(logs);
  closeWeekTooltip();
  weekDays = week.daily;
  const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const yearLabel = new Intl.DateTimeFormat(undefined, { year: "numeric", timeZone: "UTC" });
  $("weekly-date").textContent = dateLabel.format(week.start) + " – " + dateLabel.format(week.end) +
    ", " + yearLabel.format(week.end) + " · UTC";
  const topLabel = week.top ? week.top.label : "—";
  const topDetail = week.top
    ? week.top.count + (week.top.count === 1 ? " entry" : " entries") +
      (week.tiedTopCount > 1 ? " · tied with " + (week.tiedTopCount - 1) +
        (week.tiedTopCount === 2 ? " other" : " others") : "")
    : "No symptoms logged";
  const maxCount = Math.max(1, ...week.daily.map(day => day.count));
  const dayName = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
  const bars = week.daily.map((day, index) => {
    const label = dateLabel.format(day.date) + ": " + day.count + (day.count === 1 ? " entry" : " entries");
    return '<button type="button" class="week-bar" data-day="' + index + '" aria-label="' + escapeHtml(label) +
      '" aria-expanded="false" aria-controls="week-tooltip">' +
      '<span class="week-bar-track"><span style="height:' + (day.count / maxCount * 100) + '%"></span></span>' +
      '<small>' + escapeHtml(dayName.format(day.date)) + '</small></button>';
  }).join("");
  $("weekly-content").innerHTML =
    '<div class="week-stat"><span>Entries logged</span><strong>' + week.count + '</strong><small>Last 7 days</small></div>' +
    '<div class="week-stat"><span>Average severity</span><strong>' +
      (week.average === null ? "—" : week.average.toFixed(1) + '<i> / 10</i>') + '</strong><small>Across entries</small></div>' +
    '<div class="week-stat"><span>Most logged symptom</span><strong class="week-symptom">' + escapeHtml(topLabel) +
      '</strong><small>' + escapeHtml(topDetail) + '</small></div>' +
    '<div class="week-activity"><span>Daily activity</span><div class="week-bars">' + bars +
      '</div><small class="week-hint">Hover or tap a day for details</small></div>';
}

function closeWeekTooltip(restoreFocus = false) {
  clearTimeout(weekHideTimer);
  const bar = activeWeekBar;
  if (restoreFocus && bar && bar.isConnected) bar.focus();
  if (bar) {
    bar.setAttribute("aria-expanded", "false");
    bar.removeAttribute("aria-describedby");
    bar.classList.remove("is-active");
  }
  activeWeekBar = null;
  weekPinned = false;
  $("week-tooltip").hidden = true;
  $("week-tooltip-close").hidden = true;
  $("week-tooltip").setAttribute("role", "tooltip");
}

function positionWeekTooltip() {
  if (!activeWeekBar || !activeWeekBar.isConnected) return;
  const tip = $("week-tooltip");
  const anchor = activeWeekBar.getBoundingClientRect();
  if (anchor.bottom < 0 || anchor.top > window.innerHeight) { closeWeekTooltip(); return; }
  const box = tip.getBoundingClientRect();
  const margin = 12, gap = 9;
  const left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - box.width / 2,
    window.innerWidth - box.width - margin));
  const above = anchor.top - box.height - gap;
  const top = above >= margin ? above : Math.min(anchor.bottom + gap, window.innerHeight - box.height - margin);
  tip.style.left = left + "px";
  tip.style.top = Math.max(margin, top) + "px";
}

function showWeekTooltip(bar) {
  clearTimeout(weekHideTimer);
  if (weekPinned && activeWeekBar !== bar) return;
  if (activeWeekBar === bar) return;
  closeWeekTooltip();
  const day = weekDays[Number(bar.dataset.day)];
  if (!day) return;
  activeWeekBar = bar;
  bar.classList.add("is-active");
  bar.setAttribute("aria-expanded", "true");
  bar.setAttribute("aria-describedby", "week-tooltip");
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "short", day: "numeric", timeZone: "UTC"
  }).format(day.date);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric", minute: "2-digit", timeZone: "UTC"
  });
  const entries = [...day.entries].reverse().map(log => {
    const level = log.severity >= 7 ? "high" : log.severity >= 4 ? "moderate" : "low";
    return '<div class="tip-entry"><div><strong>' + escapeHtml(log.description) + '</strong><small>' +
      escapeHtml(time.format(new Date(log.timestamp))) + ' UTC</small></div><span class="severity-tag ' +
      level + '">' + log.severity + '/10</span></div>';
  }).join("");
  $("week-tooltip-content").innerHTML = '<div class="tip-kicker">DAILY LOG</div><strong class="tip-date">' +
    escapeHtml(date) + '</strong><div class="tip-count">' + day.count +
    (day.count === 1 ? " entry recorded" : " entries recorded") + ' · UTC</div>' +
    (entries ? '<div class="tip-entries">' + entries + '</div>' :
      '<div class="tip-empty">No symptoms recorded on this day.</div>');
  $("week-tooltip").hidden = false;
  positionWeekTooltip();
}

function scheduleWeekClose() {
  clearTimeout(weekHideTimer);
  if (!weekPinned) weekHideTimer = setTimeout(() => closeWeekTooltip(), 180);
}

function renderMetrics() {
  const average = logs.length ? (logs.reduce((sum, log) => sum + log.severity, 0) / logs.length).toFixed(1) : "—";
  const last = logs.length ? formatDay(new Date(logs[logs.length - 1].timestamp)) : "—";
  const cards = [
    ["layers", "", "Total entries", String(logs.length), ""],
    ["pulse", "teal", "Average severity", average, logs.length ? " / 10" : ""],
    ["clock", "amber", "Latest entry", last, ""]
  ];
  $("metrics").innerHTML = cards.map(([symbol, color, label, value, suffix]) =>
    '<article class="metric"><span class="metric-icon ' + color + '">' + icon(symbol) +
    '</span><div><div class="metric-label">' + label + '</div><div class="metric-value">' +
    escapeHtml(value) + '<small>' + suffix + '</small></div></div></article>'
  ).join("");
}

function renderChart() {
  const chart = $("chart");
  const range = Number($("trend-range").value);
  if (!days.length) {
    chart.innerHTML = '<div class="empty">No entries in the last ' + range + ' days yet.</div>';
    return;
  }
  const width = 620, height = 235, left = 35, right = 15, top = 12, bottom = 32;
  const plotW = width - left - right, plotH = height - top - bottom;
  const end = new Date();
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const startDay = endDay - (range - 1) * DAY;
  const x = day => left + (day - startDay) / ((range - 1) * DAY) * plotW;
  const y = value => top + (10 - value) / 10 * plotH;
  const points = days.map(d => ({ x: x(Date.parse(d.date + "T00:00:00Z")), y: y(d.average), day: d }));
  const line = points.map(p => p.x.toFixed(2) + "," + p.y.toFixed(2)).join(" ");
  const area = points[0].x + "," + y(0) + " " + line + " " + points[points.length - 1].x + "," + y(0);
  let grid = "";
  for (let n = 0; n <= 10; n += 2) {
    grid += '<line x1="' + left + '" y1="' + y(n) + '" x2="' + (width - right) + '" y2="' + y(n) +
      '" stroke="#e9e6f1" stroke-dasharray="' + (n === 0 ? "0" : "3 4") + '"/>' +
      '<text x="' + (left - 10) + '" y="' + (y(n) + 4) + '" text-anchor="end">' + n + '</text>';
  }
  for (const offset of Array.from({ length: 5 }, (_, i) => Math.round(i * (range - 1) / 4))) {
    const date = startDay + offset * 86400000;
    const label = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date));
    grid += '<text x="' + x(date) + '" y="' + (height - 8) + '" text-anchor="' +
      (offset === 0 ? "start" : offset === range - 1 ? "end" : "middle") + '">' + escapeHtml(label) + '</text>';
  }
  const dots = points.map(p => '<circle cx="' + p.x + '" cy="' + p.y +
    '" r="4" fill="#fff" stroke="#6d4bc8" stroke-width="2.5"><title>' +
    escapeHtml(p.day.date + " · " + p.day.average + "/10 · " + p.day.count + " entries") + '</title></circle>').join("");
  chart.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Daily average severity for recorded days in the last ' + range + ' days">' +
    '<defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#9274df" stop-opacity=".25"/><stop offset="100%" stop-color="#9274df" stop-opacity=".02"/></linearGradient></defs>' +
    '<g font-family="inherit" font-size="12" fill="#777389">' + grid + '</g>' +
    '<polygon points="' + area + '" fill="url(#chart-fill)"/>' +
    '<polyline points="' + line + '" fill="none" stroke="#6d4bc8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' + dots + '</svg>';
}

function renderBreakdown() {
  const counts = new Map();
  logs.forEach(log => {
    const key = log.description.toLocaleLowerCase();
    const item = counts.get(key) || { label: log.description, count: 0 };
    item.count++;
    counts.set(key, item);
  });
  const top = [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 4);
  if (!top.length) {
    $("breakdown").innerHTML = '<div class="empty">Your symptom breakdown will appear here.</div>';
    return;
  }
  const colors = ["#7453d3", "#9c82e5", "#57a998", "#d6a04c"];
  $("breakdown").innerHTML = top.map((item, index) =>
    '<div><div class="breakdown-top"><span>' + escapeHtml(item.label) + '</span><small>' +
    item.count + (item.count === 1 ? " entry" : " entries") +
    '</small></div><div class="bar-track"><div class="bar-fill" style="width:' +
    (item.count / logs.length * 100).toFixed(1) + '%;background:' + colors[index] + '"></div></div></div>'
  ).join("");
}

function filteredLogs() {
  const query = $("history-search").value.trim().toLocaleLowerCase();
  const level = $("severity-filter").value;
  return logs.filter(log => {
    const band = log.severity >= 7 ? "high" : log.severity >= 4 ? "moderate" : "low";
    return log.description.toLocaleLowerCase().includes(query) && (level === "all" || level === band);
  });
}
function renderHistory() {
  const filtered = filteredLogs();
  const shown = view === "overview" ? logs.slice(-5) : filtered;
  $("history-count").textContent = logs.length;
  $("view-all").hidden = logs.length <= 5;
  if (!shown.length) {
    $("log-rows").innerHTML = '<tr><td colspan="3" class="empty">' +
      (logs.length ? "No entries match your filters." : "No symptoms logged yet. Select “Log symptom” to add your first entry.") + '</td></tr>';
    return;
  }
  $("log-rows").innerHTML = shown.map(log => {
    const level = log.severity >= 7 ? "high" : log.severity >= 4 ? "moderate" : "low";
    return '<tr><td>' + escapeHtml(log.description) + '</td><td><span class="severity-tag ' + level + '">' +
      log.severity + ' / 10</span></td><td>' + escapeHtml(formatTime(log.timestamp)) + '</td></tr>';
  }).join("");
}
function render() {
  renderPulse();
  renderWeeklySummary();
  renderMetrics();
  renderChart();
  renderBreakdown();
  renderHistory();
  renderVisit();
}
const pages = {
  overview: ["Overview", "Health overview", "A clear picture of your symptoms, all in one place."],
  history: ["Symptom log", "Symptom log", "Review your complete symptom journal in chronological order."],
  trends: ["Trends", "Symptom trends", "Explore how your recorded symptoms change over time."],
  visit: ["Visit brief", "Visit brief", "Prepare a summary of your recorded symptoms for your next appointment."]
};
function navigate() {
  const hash = location.hash.slice(1);
  view = Object.hasOwn(pages, hash) ? hash : "overview";
  document.body.dataset.view = view;
  const [crumb, title, subtitle] = pages[view];
  $("crumb").textContent = crumb;
  $("page-title").textContent = title;
  $("page-subtitle").textContent = subtitle;
  document.querySelectorAll("[data-nav]").forEach(link => {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  renderHistory();
  if (view === "visit") renderVisit();
}
window.addEventListener("hashchange", navigate);

function localInputTime(date) {
  const pad = n => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
    "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}
$("add-log").addEventListener("click", () => {
  $("log-form").reset();
  $("entry-time").value = localInputTime(new Date());
  $("severity-value").textContent = "5 / 10";
  setNotice($("form-error"), "");
  $("log-dialog").showModal();
  $("description").focus();
});
$("severity").addEventListener("input", () => {
  $("severity-value").textContent = $("severity").value + " / 10";
});
$("log-form").addEventListener("submit", async event => {
  event.preventDefault();
  const description = $("description").value.trim();
  const stamp = new Date($("entry-time").value);
  if (!description) {
    setNotice($("form-error"), "Please enter a symptom description.");
    $("description").focus();
    return;
  }
  if (Number.isNaN(stamp.getTime())) {
    setNotice($("form-error"), "Please enter a valid date and time.");
    return;
  }
  setNotice($("form-error"), "");
  $("save-log").disabled = true;
  $("save-log").textContent = "Saving…";
  try {
    await api("/api/logs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patient_id: patient, description, severity: Number($("severity").value), timestamp: stamp.toISOString() })
    });
    $("log-dialog").close();
    toast("Symptom saved to your journal.");
    await refresh();
  } catch (error) {
    setNotice($("form-error"), error.message);
  } finally {
    $("save-log").disabled = false;
    $("save-log").textContent = "Save entry";
  }
});
function notesKey() {
  return "healthtrack.visit-notes." + patient;
}
function loadVisitNotes() {
  let notes = "";
  try { notes = localStorage.getItem(notesKey()) || ""; } catch (_) { /* Storage may be unavailable. */ }
  $("visit-notes").value = notes;
  $("print-notes").textContent = notes || "No questions added.";
  $("notes-status").textContent = "";
}
function renderVisit() {
  const range = Number($("visit-range").value);
  const report = summarizePeriod(logs, range);
  const date = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC"
  });
  const dateTime = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC"
  });
  $("visit-patient").textContent = patient;
  $("visit-dates").textContent = date.format(report.start) + " – " + date.format(report.end) + " · UTC";
  const stats = [
    ["Entries", String(report.count)],
    ["Average severity", report.average === null ? "—" : report.average.toFixed(1) + " / 10"],
    ["Highest severity", report.peak ? report.peak.severity + " / 10" : "—"]
  ];
  $("visit-stats").innerHTML = stats.map(([label, value]) =>
    '<div><span>' + label + '</span><strong>' + value + '</strong></div>'
  ).join("");
  $("visit-rows").innerHTML = report.entries.length ? report.entries.map(log =>
    '<tr><td>' + escapeHtml(log.description) + '</td><td>' + log.severity + ' / 10</td><td>' +
    escapeHtml(dateTime.format(new Date(log.timestamp))) + '</td></tr>'
  ).join("") : '<tr><td colspan="3" class="empty">No symptoms recorded in this period.</td></tr>';
}
async function openPatient(next) {
  patient = next;
  try { localStorage.setItem("healthtrack.patient", patient); } catch (_) { /* Optional preference. */ }
  updatePatientLabel();
  loadVisitNotes();
  logs = [];
  days = [];
  $("history-search").value = "";
  $("severity-filter").value = "all";
  render();
  $("journal-dialog").close();
  location.hash = "overview";
  await refresh();
}
$("patient-switch").addEventListener("click", () => {
  $("journal-id").value = patient;
  $("journal-dialog").showModal();
});
$("journal-form").addEventListener("submit", event => {
  event.preventDefault();
  const next = $("journal-id").value.trim();
  if (/^[A-Za-z0-9_-]{1,80}$/.test(next)) openPatient(next);
});
$("visit-range").addEventListener("change", renderVisit);
$("visit-notes").addEventListener("input", () => {
  const notes = $("visit-notes").value;
  $("print-notes").textContent = notes || "No questions added.";
  try {
    localStorage.setItem(notesKey(), notes);
    $("notes-status").textContent = "Draft saved in this browser.";
  } catch (_) {
    $("notes-status").textContent = "Draft could not be saved in this browser.";
  }
});
$("print-visit").addEventListener("click", () => window.print());
$("trend-range").addEventListener("change", refresh);
$("history-search").addEventListener("input", renderHistory);
$("severity-filter").addEventListener("change", renderHistory);
$("export-csv").addEventListener("click", () => {
  const rows = filteredLogs();
  if (!rows.length) { toast("There are no matching entries to export."); return; }
  const cell = value => {
    let text = String(value);
    if (/^\s*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const csv = [["Patient ID", "Symptom", "Severity", "Timestamp (UTC)"],
    ...rows.map(log => [log.patient_id, log.description, log.severity, log.timestamp])]
    .map(row => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "healthtrack-" + patient + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("CSV report downloaded.");
});
document.querySelectorAll("[data-symptom]").forEach(button => {
  button.addEventListener("click", () => {
    $("description").value = button.dataset.symptom;
    $("description").focus();
  });
});
document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => $(button.dataset.close).close());
});

const weekContent = $("weekly-content");
const weekTooltip = $("week-tooltip");
const weekBarFrom = target => target instanceof Element ? target.closest(".week-bar") : null;
weekContent.addEventListener("pointerover", event => {
  const bar = weekBarFrom(event.target);
  if (bar && event.pointerType !== "touch") showWeekTooltip(bar);
});
weekContent.addEventListener("pointerout", event => {
  const bar = weekBarFrom(event.target);
  if (bar && !bar.contains(event.relatedTarget)) scheduleWeekClose();
});
weekContent.addEventListener("focusin", event => {
  const bar = weekBarFrom(event.target);
  if (bar) showWeekTooltip(bar);
});
weekContent.addEventListener("focusout", event => {
  if (weekBarFrom(event.target) && !weekTooltip.contains(event.relatedTarget)) scheduleWeekClose();
});
weekContent.addEventListener("click", event => {
  const bar = weekBarFrom(event.target);
  if (!bar) return;
  if (weekPinned && activeWeekBar === bar) { closeWeekTooltip(); return; }
  weekPinned = false;
  showWeekTooltip(bar);
  weekPinned = true;
  weekTooltip.setAttribute("role", "dialog");
  weekTooltip.setAttribute("aria-label", "Daily symptom details");
  $("week-tooltip-close").hidden = false;
  positionWeekTooltip();
  if (event.detail === 0) $("week-tooltip-close").focus();
});
weekTooltip.addEventListener("pointerenter", () => clearTimeout(weekHideTimer));
weekTooltip.addEventListener("pointerleave", scheduleWeekClose);
$("week-tooltip-close").addEventListener("click", () => closeWeekTooltip(true));
document.addEventListener("click", event => {
  if (activeWeekBar && !activeWeekBar.contains(event.target) && !weekTooltip.contains(event.target)) closeWeekTooltip();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && activeWeekBar) {
    event.preventDefault();
    closeWeekTooltip(weekPinned);
  }
});
window.addEventListener("resize", positionWeekTooltip);
window.addEventListener("scroll", event => {
  if (event.target !== weekTooltip) positionWeekTooltip();
}, true);

updatePatientLabel();
loadVisitNotes();
navigate();
render();
refresh();
