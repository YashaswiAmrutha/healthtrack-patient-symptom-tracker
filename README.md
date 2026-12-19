# HealthTrack

A local patient symptom journal for recording symptoms, reviewing chronological history, and viewing daily severity trends. Built for the AidenAI assessment using Python, SQLite, and browser-native HTML, CSS, and JavaScript.

## Run locally

Requirements: Python 3.10 or newer and a modern browser. No package installation is needed.

```bash
python3 -m healthtrack.server
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Stop the server with Ctrl+C.

The first run creates `data/healthtrack.sqlite3` and seeds the **demo-patient** journal with 12 fictional entries relative to the current date. Data persists across restarts. Use **Patients** in the sidebar or the patient selector to browse saved journals. Search the scrollable directory by ID, see entry counts and last update times, or open a new ID. A new ID appears after its first saved entry.

Optional arguments

```bash
python3 -m healthtrack.server --port 8080 --db data/alternate.sqlite3
python3 -m healthtrack.server --no-demo
```

## Features

- Log a description, severity from 1 to 10, and date and time.
- Review all entries oldest first, with the newest at the bottom. The overview shows the five most recent entries in chronological order.
- View a line chart of daily average severity for 7, 30, or 90 UTC calendar days, along with a symptom frequency breakdown.
- Review the **Weekly log summary** below the snapshot for entry count, average severity, most logged symptom, and daily activity across the last seven UTC calendar days. Hover, focus, or tap a daily bar to see that day's recorded symptoms, severity scores, and times in UTC.
- See a weekly snapshot comparing the mean severity of entries in the last 7 UTC days with the previous 7 days when both periods have entries.
- Search and filter the complete symptom history by severity, and export the matching rows as a CSV report.
- Use quick symptom suggestions in the entry form.
- Switch between patient IDs for separate local histories.
- See validation messages for incomplete entries and feedback when requests fail.

## API

### Create an entry

`POST /api/logs` accepts JSON with `patient_id`, `description`, `severity`, and an optional timezone-aware ISO 8601 `timestamp`. The server uses the current UTC time when the timestamp is omitted.

```bash
curl -X POST http://127.0.0.1:8000/api/logs \
  -H 'Content-Type: application/json' \
  -d '{"patient_id":"patient-1","description":"Headache","severity":5,"timestamp":"2026-12-18T09:00:00Z"}'
```

A successful response has status 201 and contains a `message` and the saved `log`. Invalid input returns status 400 with an `error` message. Descriptions must contain 1–500 characters after trimming. Severity must be an integer from 1 to 10. Patient IDs accept letters, numbers, hyphens, and underscores, up to 80 characters.

### Read a patient's entries

```bash
curl http://127.0.0.1:8000/api/patients/patient-1/logs
curl 'http://127.0.0.1:8000/api/patients/patient-1/trends?days=30'
curl http://127.0.0.1:8000/api/patients
```

The logs response contains a `logs` array sorted by timestamp ascending, with ID as the tie-breaker. An unknown patient returns an empty array. The directory response contains a `patients` array with `patient_id`, `entry_count`, and `last_updated`, ordered by latest save. The trends endpoint accepts `days=7`, `30`, or `90` and defaults to 30. Its response contains a `days` array with `date`, `average`, and `count` for each recorded UTC day in the selected range. Days without entries are omitted.

## Architecture and decisions

### System overview

```mermaid
flowchart LR
    subgraph Browser
        UI["HTML / CSS dashboard"]
        JS["JavaScript · forms, charts, weekly summary"]
        UI <--> JS
    end
    subgraph Local["Python application"]
        HTTP["HTTP routes · server.py"]
        Store["Validation and queries · store.py"]
        Trends["Daily aggregation · daily_trends"]
        HTTP <--> Store
        HTTP --> Trends
    end
    DB[("SQLite · symptom_logs")]
    JS <-->|"JSON over HTTP"| HTTP
    Store <-->|"Read / write"| DB
```

The Python server serves the browser files and JSON API from the same origin. The browser submits entries and renders the returned history, charts, and weekly summary.

### Request flow

1. **Save a symptom** — the form sends `POST /api/logs`. The server validates the fields, converts the timestamp to UTC, and inserts the entry into SQLite. It returns the saved entry with status 201.
2. **Load history** — `GET /api/patients/{id}/logs` returns that patient's entries ordered by timestamp and ID. The table displays them oldest first.
3. **Explore trends** — `GET /api/patients/{id}/trends?days=30` groups entries by UTC day and returns each day's average severity. The browser draws the chart and calculates the seven-day summary from the history.
4. **Browse journals** — `GET /api/patients` returns saved patient IDs, entry counts, and last update times.

### Data model

The `symptom_logs` table contains `id` (primary key), `patient_id`, `description`, `severity` (integer 1–10), `timestamp` (symptom time in UTC), and `created_at` (save time in UTC). The patient/time index supports chronological retrieval.

### Project structure

```
healthtrack/
  store.py       Validation, SQLite persistence, and daily aggregation
  server.py      HTTP routing, JSON responses, and static files
static/
  index.html     Dashboard and dialogs
  styles.css     Responsive layout and component styles
  app.js         API calls, navigation, chart, and interface state
  weekly.js      Seven-day summary calculations
tests/
  test_store.py  Persistence, validation, and trend tests
  test_api.py    HTTP handler and response tests
  test_weekly.cjs  Seven-day calculations
  integration_http.py  Real HTTP smoke tests
  browser_smoke.cjs  Optional browser smoke test
docs/
  demo-guide.md  Recording outline and submission checklist
```

- **SQLite** provides persistent storage with a small setup footprint. A patient/time index supports ordered history queries.
- **Journal updates** use the save time for new entries. Existing databases migrate in place and use the symptom timestamp as the fallback for older entries, whose save time was not recorded. Directory times display in the browser's local time zone.
- **UTC storage** makes timestamp ordering consistent across time zones. The table displays timestamps in the browser's local time zone. The chart groups by UTC day.
- **Daily averages** use only recorded entries. The chart connects observed days, and its points expose the date, average, and entry count on hover.
- **Native browser components** keep the interface dependency-free. The server and UI share a single origin.
- **Assessment scope** is a local, single-user demonstration. Patient IDs organize records and do not establish identity. The app has no authentication or deployment configuration and should not be used with real patient information.

## Tests

```bash
python3 -m unittest discover -s tests -v
```

With Node.js 18 or newer, also run the weekly summary tests.

```bash
node --test tests/test_weekly.cjs
```

For real HTTP integration checks, run the following. This starts a temporary local server with an isolated database.

```bash
python3 -m unittest discover -s tests -p integration_http.py -v
```

An optional browser smoke test exercises the interface, including daily tooltips and failed submissions. It requires Playwright and Chromium. Install them locally if you want to run it:

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser_smoke.cjs
```

Alternatively, set `CHROME_PATH` to an installed Chrome executable. The browser test starts a temporary server and removes its temporary database after the run.

Tests cover five distinct timestamps, sorted retrieval, separate patient histories, persistence after reopening the database, invalid inputs, timezone normalization, daily averages, sample-data seeding, and HTTP handler responses, including directory counts, legacy database migration, and trend ranges. API tests invoke the HTTP handlers in memory without binding a port.

## Demo walkthrough

See [the recording guide](docs/demo-guide.md) for a timed narration and submission checklist.

1. Open the sample dashboard and explain the summary cards and 30-day chart.
2. Open **Log symptom**, try saving an empty description, then enter a symptom and save it.
3. Open **Symptom log** to show the complete chronological table.
4. Open **Patients** to search saved IDs and show update times. Open a new ID to demonstrate the empty state, then switch back.
5. Try the trend range selector, then search the symptom log and export its CSV. Run the tests or show the API responses above.
6. Spend 1–2 minutes on `store.py` and `server.py`, explaining validation, UTC normalization, ordered queries, and daily aggregation.

Record your screen with your webcam on. Keep the narrated video under 10 minutes and 250 MB.

## AI usage

OpenAI Codex assisted with the application structure, Python backend, HTML/CSS/JavaScript interface, automated tests, and this documentation. Codex ran the unit tests and JavaScript syntax check, inspected the dashboard in Chrome, and exercised empty-form feedback, patient switching, and saving a fictional entry. For the directory and dashboard update, Codex also ran automated Chrome checks for search, journal selection, chart ranges, CSV export, and quick suggestions. The database migration was checked against a temporary legacy database. Codex added and tested the seven-day overview summary and verified its display in Chrome. Codex also added real HTTP and isolated browser smoke tests, including network and server failure feedback, and ran them locally. The assessment presenter should review the source and verify the walkthrough before recording.

## Design references

The appointment-report and pattern-visualization ideas were informed by [Bearable's symptom tracker](https://bearable.app/symptom-tracker/) and [CareClinic's symptom tracker](https://careclinic.io/symptom-tracker/). HealthTrack's weekly comparison is descriptive and does not provide medical advice.
