"""SQLite persistence and validation for symptom logs."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

UTC = timezone.utc
DEMO_PATIENT = "demo-patient"


class ValidationError(ValueError):
    """A user-provided field is invalid."""


def utc_now():
    return datetime.now(UTC)


def timestamp_string(value):
    return value.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def validate_entry(data):
    if not isinstance(data, dict):
        raise ValidationError("Request body must be a JSON object.")
    patient = data.get("patient_id")
    if not isinstance(patient, str) or not patient.strip() or len(patient.strip()) > 80:
        raise ValidationError("Patient ID must be between 1 and 80 characters.")
    patient = patient.strip()
    if not all(c.isalnum() or c in "-_" for c in patient):
        raise ValidationError("Patient ID may contain only letters, numbers, hyphens and underscores.")
    description = data.get("description")
    if not isinstance(description, str) or not description.strip():
        raise ValidationError("Symptom description is required.")
    description = description.strip()
    if len(description) > 500:
        raise ValidationError("Symptom description must be 500 characters or fewer.")
    severity = data.get("severity")
    if type(severity) is not int or not 1 <= severity <= 10:
        raise ValidationError("Severity must be a whole number from 1 to 10.")
    if "timestamp" in data:
        raw = data["timestamp"]
        try:
            if not isinstance(raw, str):
                raise ValueError
            stamp = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if stamp.tzinfo is None or stamp.utcoffset() is None:
                raise ValueError
            stamp = stamp.astimezone(UTC)
        except (ValueError, OverflowError):
            raise ValidationError("Timestamp must be an ISO 8601 date and time with a timezone.") from None
    else:
        stamp = utc_now()
    return patient, description, severity, timestamp_string(stamp)


class Store:
    def __init__(self, path):
        self.path = str(path)
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS symptom_logs (
                id INTEGER PRIMARY KEY,
                patient_id TEXT NOT NULL,
                description TEXT NOT NULL,
                severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 10),
                timestamp TEXT NOT NULL,
                created_at TEXT
            )""")
            columns = {row["name"] for row in db.execute("PRAGMA table_info(symptom_logs)")}
            if "created_at" not in columns:
                db.execute("ALTER TABLE symptom_logs ADD COLUMN created_at TEXT")
            # Older entries did not record their save time. Use their symptom time as a fallback.
            db.execute("UPDATE symptom_logs SET created_at = timestamp WHERE created_at IS NULL")
            db.execute("CREATE INDEX IF NOT EXISTS logs_patient_time ON symptom_logs(patient_id, timestamp, id)")

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def add(self, data):
        values = validate_entry(data)
        with self.connection() as db:
            cursor = db.execute(
                "INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at) VALUES (?, ?, ?, ?, ?)",
                (*values, timestamp_string(utc_now())),
            )
            return dict(db.execute("SELECT * FROM symptom_logs WHERE id = ?", (cursor.lastrowid,)).fetchone())

    def logs(self, patient):
        # Reuse the patient identifier rules for reads as well as writes.
        patient = validate_entry({"patient_id": patient, "description": "check", "severity": 1})[0]
        with self.connection() as db:
            rows = db.execute(
                "SELECT * FROM symptom_logs WHERE patient_id = ? ORDER BY timestamp ASC, id ASC", (patient,)
            ).fetchall()
            return [dict(row) for row in rows]

    def patients(self):
        """List journals by most recent save, including the number of entries."""
        with self.connection() as db:
            rows = db.execute(
                """SELECT patient_id, COUNT(*) AS entry_count, MAX(created_at) AS last_updated
                   FROM symptom_logs GROUP BY patient_id
                   ORDER BY last_updated DESC, patient_id ASC"""
            ).fetchall()
            return [dict(row) for row in rows]

    def seed_demo(self):
        """Insert illustrative data once, without changing an existing demo history."""
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM symptom_logs WHERE patient_id = ? LIMIT 1", (DEMO_PATIENT,)).fetchone():
                return
            today = utc_now().replace(hour=10, minute=0, second=0, microsecond=0)
            samples = [
                (28, "Headache", 7), (25, "Fatigue", 5), (22, "Headache", 6),
                (19, "Muscle ache", 5), (16, "Fatigue", 7), (13, "Headache", 4),
                (10, "Joint pain", 5), (8, "Fatigue", 4), (6, "Headache", 5),
                (4, "Muscle ache", 3), (2, "Fatigue", 4), (1, "Headache", 3),
            ]
            db.executemany(
                "INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at) VALUES (?, ?, ?, ?, ?)",
                [(DEMO_PATIENT, desc, sev, timestamp_string(today - timedelta(days=days)),
                  timestamp_string(today - timedelta(days=days)))
                 for days, desc, sev in samples],
            )


def daily_trends(logs, now=None, window=30):
    """Average by UTC calendar day, including only days with observations."""
    now = (now or utc_now()).astimezone(UTC)
    end = now.date()
    start = end - timedelta(days=window - 1)
    groups = {}
    for log in logs:
        day = datetime.fromisoformat(log["timestamp"].replace("Z", "+00:00")).date()
        if start <= day <= end:
            groups.setdefault(day.isoformat(), []).append(log["severity"])
    return [{"date": day, "average": round(sum(values) / len(values), 2), "count": len(values)}
            for day, values in sorted(groups.items())]
