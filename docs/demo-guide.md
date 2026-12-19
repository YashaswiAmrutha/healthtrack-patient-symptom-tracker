# Demo guide

Aim for 4–5 minutes with your screen and webcam visible. Use fictional data. Adapt the suggested words to what you actually show and understand.

## Before recording

1. Start the app with `python3 -m healthtrack.server` and open the local URL.
2. Select the **demo-patient** journal using the selector at the bottom of the sidebar. The sample has fictional entries.
3. Open your editor to `healthtrack/store.py`, `healthtrack/server.py`, `static/app.js`, and the README architecture diagram. Keep those tabs ready.
4. Turn on your webcam and check that the screen and text are readable.

## 0:00–0:35 · Introduce the app

**Show** the Overview page and weekly snapshot.

**Say** “HealthTrack is a local symptom journal. A patient can record symptoms, review severity over time, and prepare a summary for an appointment. This dashboard is showing fictional sample data.”

## 0:35–1:30 · Log a symptom and show validation

**Show** Log symptom. Try saving an empty description, then enter “Headache”, choose severity 6, and save. Point to the success message.

**Say** “The form records the description, severity from one to ten, and time. An empty description shows a message. When I save a valid entry, the API validates it and stores it in SQLite.”

## 1:30–2:05 · Review history

**Show** Symptom log. Point out the latest entry at the bottom, search for Headache, and try the severity filter.

**Say** “The server returns this patient's logs in timestamp order. I can search the history or filter by severity. The CSV button exports the matching entries.”

## 2:05–2:45 · Review patterns

**Show** Overview and hover over a Daily activity bar. Then open Trends and choose 30 days.

**Say** “The weekly summary shows how many entries were recorded and their average severity. Hovering over a day reveals its symptoms, scores, and times. The trend chart averages entries by UTC day. Days without entries have no plotted point.”

## 2:45–3:15 · Prepare for a visit

**Show** Visit brief, change the report period, type a fictional question, and open Print / Save PDF. Close the print preview.

**Say** “The visit brief brings the selected period's entries and summary together. I can add questions for my clinician and print or save the report as a PDF. The questions are saved in this browser.”

## 3:15–4:40 · Walk through the code

**Show** the README architecture diagram, then `healthtrack/store.py`, `healthtrack/server.py`, and `static/app.js`.

**Say** “The browser calls the Python HTTP API. In store.py, validate_entry checks the fields and normalizes timestamps to UTC. Store.logs retrieves one patient's entries in ascending order. The server routes POST and GET requests, and daily_trends calculates daily averages. The browser handles form errors and renders the dashboard and visit brief. I used SQLite and browser-native JavaScript to keep local setup simple.”

Point briefly to the tests and AI usage section in the README.

## Before submitting

- Run the README tests and review the source you will explain.
- Update the AI usage section with any further changes and what you personally verified.
- Record your own narrated screen share with your webcam on. Keep it under 10 minutes and 250 MB.
- Submit the public GitHub link or source ZIP as requested and check video playback.
