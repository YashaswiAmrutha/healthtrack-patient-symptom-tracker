# Demo guide

Aim for a 4–5 minute recording with your screen and webcam visible. Use fictional entries. The following is a speaking guide, so adapt the wording to what you actually demonstrate.

## 0:00–0:40 · Introduce the app

Start the server with `python3 -m healthtrack.server` and open the local URL. Explain that HealthTrack records symptoms for a patient and helps review patterns before an appointment. The sample journal contains fictional data.

## 0:40–1:40 · Log and validate

Open **Log symptom**. Try saving an empty description to show the feedback. Enter a symptom, choose a severity and time, then save. Explain that the server validates the same fields and persists the entry in SQLite. Open **Symptom log** and point out that the table is ordered oldest to newest.

## 1:40–2:35 · Review patterns

Return to **Overview**. Point out the weekly snapshot, seven-day summary, and daily activity. Open **Trends**, select 30 days, and explain that each point is the mean of entries on that UTC day. Days without entries have no point. In **Symptom log**, demonstrate search and CSV export.

## 2:35–3:00 · Separate journals

Open **Patients** to show saved IDs, entry counts, and last update times. Open a fictional journal. Explain that IDs organize local records and that the assessment does not include user authentication.

## 3:00–4:30 · Walk through the code

Show `healthtrack/store.py`. Explain how `validate_entry` checks the fields, normalizes timestamps to UTC, and how `Store.logs` retrieves a patient's entries in ascending order. Point to `daily_trends` for the daily averages.

Show `healthtrack/server.py` for the POST and GET routes and their responses. Show `static/app.js` for form submission and error feedback, and `static/weekly.js` for the seven-day calculations. Explain the choice of SQLite and browser-native JavaScript as a small local setup.

## Before submitting

- Run the tests listed in the README and review the code you will explain.
- Update the README's AI usage section with any additional tools or changes you made and what you personally verified.
- Record your own narrated screen share with your webcam on. Keep the video under 10 minutes and 250 MB.
- Publish the source to a public GitHub repository or submit the source ZIP as allowed by the brief. Check the submitted link or file and video playback.
