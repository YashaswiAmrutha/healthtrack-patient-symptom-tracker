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
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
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
    const [history, trend] = await Promise.all([api(base + "/logs"), api(base + "/trends")]);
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
  if (!days.length) {
    chart.innerHTML = '<div class="empty">No entries in the last 30 days yet.</div>';
    return;
  }
  const width = 620, height = 235, left = 35, right = 15, top = 12, bottom = 32;
  const plotW = width - left - right, plotH = height - top - bottom;
  const end = new Date();
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const startDay = endDay - 29 * 86400000;
  const x = day => left + (day - startDay) / (29 * 86400000) * plotW;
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
  for (const offset of [0, 7, 14, 21, 29]) {
    const date = startDay + offset * 86400000;
    const label = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date));
    grid += '<text x="' + x(date) + '" y="' + (height - 8) + '" text-anchor="' +
      (offset === 0 ? "start" : offset === 29 ? "end" : "middle") + '">' + escapeHtml(label) + '</text>';
  }
  const dots = points.map(p => '<circle cx="' + p.x + '" cy="' + p.y +
    '" r="4" fill="#fff" stroke="#6d4bc8" stroke-width="2.5"><title>' +
    escapeHtml(p.day.date + " · " + p.day.average + "/10 · " + p.day.count + " entries") + '</title></circle>').join("");
  chart.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Daily average severity for recorded days in the last 30 days">' +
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

function renderHistory() {
  const shown = view === "overview" ? logs.slice(-5) : logs;
  $("history-count").textContent = logs.length;
  $("view-all").hidden = logs.length <= 5;
  if (!shown.length) {
    $("log-rows").innerHTML = '<tr><td colspan="3" class="empty">No symptoms logged yet. Select “Log symptom” to add your first entry.</td></tr>';
    return;
  }
  $("log-rows").innerHTML = shown.map(log => {
    const level = log.severity >= 7 ? "high" : log.severity >= 4 ? "moderate" : "low";
    return '<tr><td>' + escapeHtml(log.description) + '</td><td><span class="severity-tag ' + level + '">' +
      log.severity + ' / 10</span></td><td>' + escapeHtml(formatTime(log.timestamp)) + '</td></tr>';
  }).join("");
}
function render() {
  renderMetrics();
  renderChart();
  renderBreakdown();
  renderHistory();
}
const pages = {
  overview: ["Overview", "Health overview", "A clear picture of your symptoms, all in one place."],
  history: ["Symptom log", "Symptom log", "Review your complete symptom journal in chronological order."],
  trends: ["Trends", "Symptom trends", "Explore how your recorded symptoms change over time."]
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
$("patient-switch").addEventListener("click", () => {
  $("new-patient").value = patient;
  $("patient-dialog").showModal();
});
$("patient-form").addEventListener("submit", async event => {
  event.preventDefault();
  const next = $("new-patient").value.trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(next)) return;
  patient = next;
  try { localStorage.setItem("healthtrack.patient", patient); } catch (_) { /* Optional preference. */ }
  $("patient-dialog").close();
  updatePatientLabel();
  logs = [];
  days = [];
  render();
  await refresh();
});
document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => $(button.dataset.close).close());
});

updatePatientLabel();
navigate();
render();
refresh();
