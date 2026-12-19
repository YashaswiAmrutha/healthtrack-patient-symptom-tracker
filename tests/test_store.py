import tempfile
import unittest
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from healthtrack.store import Store, ValidationError, daily_trends


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.store = Store(self.path)

    def entry(self, **changes):
        return {"patient_id": "patient-1", "description": "Headache", "severity": 5,
                "timestamp": "2026-12-10T10:00:00Z", **changes}

    def test_persistence_sorting_and_patient_isolation(self):
        for day in [5, 1, 4, 2, 3]:
            self.store.add(self.entry(timestamp=f"2026-12-0{day}T10:00:00Z"))
        self.store.add(self.entry(patient_id="patient-2"))
        reopened = Store(self.path)
        logs = reopened.logs("patient-1")
        self.assertEqual(len(logs), 5)
        self.assertEqual(len({log["timestamp"] for log in logs}), 5)
        self.assertEqual([log["timestamp"] for log in logs], sorted(log["timestamp"] for log in logs))
        self.assertEqual(len(reopened.logs("patient-2")), 1)
        self.assertEqual(reopened.logs("missing"), [])

    def test_invalid_fields_are_rejected_without_writing(self):
        invalid = [
            {"description": ""}, {"description": "  "}, {"description": None},
            {"description": "x" * 501}, {"severity": 0}, {"severity": 11},
            {"severity": 2.5}, {"severity": True}, {"severity": "5"},
            {"patient_id": ""}, {"patient_id": "../other"},
            {"timestamp": "not-a-date"}, {"timestamp": "2026-12-10T10:00:00"},
            {"timestamp": None},
        ]
        for change in invalid:
            with self.subTest(change=change), self.assertRaises(ValidationError):
                self.store.add(self.entry(**change))
        self.assertEqual(self.store.logs("patient-1"), [])

    def test_normalizes_timezones_and_trims_fields(self):
        log = self.store.add(self.entry(patient_id=" patient-1 ", description="  Fatigue ",
                                        timestamp="2026-12-10T15:30:00+05:30"))
        self.assertEqual(log["patient_id"], "patient-1")
        self.assertEqual(log["description"], "Fatigue")
        self.assertEqual(log["timestamp"], "2026-12-10T10:00:00.000000Z")

    def test_default_timestamp_and_inclusive_severity_bounds(self):
        for severity in (1, 10):
            entry = self.entry(severity=severity)
            del entry["timestamp"]
            log = self.store.add(entry)
            self.assertTrue(log["timestamp"].endswith("Z"))
            self.assertEqual(log["severity"], severity)

    def test_trends_average_recorded_days_in_utc_window(self):
        for stamp, severity in [
            ("2026-11-15T00:00:00Z", 10),
            ("2026-11-21T00:00:00Z", 2),
            ("2026-12-19T01:00:00Z", 4),
            ("2026-12-19T20:00:00Z", 8),
            ("2026-12-20T00:00:00Z", 9),
        ]:
            self.store.add(self.entry(timestamp=stamp, severity=severity))
        result = daily_trends(self.store.logs("patient-1"), datetime(2026, 12, 19, 23, tzinfo=timezone.utc))
        self.assertEqual(result, [
            {"date": "2026-11-21", "average": 2.0, "count": 1},
            {"date": "2026-12-19", "average": 6.0, "count": 2},
        ])

    def test_demo_seed_is_idempotent(self):
        self.store.seed_demo()
        first = self.store.logs("demo-patient")
        self.store.seed_demo()
        self.assertGreaterEqual(len(first), 5)
        self.assertEqual(first, self.store.logs("demo-patient"))

    def test_directory_counts_and_save_times(self):
        self.store.add(self.entry(timestamp="2020-01-01T00:00:00Z"))
        self.store.add(self.entry(timestamp="2020-01-02T00:00:00Z"))
        self.store.add(self.entry(patient_id="patient-2"))
        patients = {p["patient_id"]: p for p in self.store.patients()}
        self.assertEqual(patients["patient-1"]["entry_count"], 2)
        self.assertEqual(patients["patient-2"]["entry_count"], 1)
        self.assertGreater(patients["patient-1"]["last_updated"], "2020-01-02")

    def test_existing_database_migrates_without_losing_logs(self):
        old = Path(self.temp.name) / "old.sqlite3"
        with sqlite3.connect(old) as db:
            db.execute("CREATE TABLE symptom_logs (id INTEGER PRIMARY KEY, patient_id TEXT, description TEXT, severity INTEGER, timestamp TEXT)")
            db.execute("INSERT INTO symptom_logs VALUES (1, 'old-patient', 'Pain', 4, '2026-12-01T10:00:00.000000Z')")
        migrated = Store(old)
        self.assertEqual(migrated.logs("old-patient")[0]["description"], "Pain")
        self.assertEqual(migrated.patients()[0]["last_updated"], "2026-12-01T10:00:00.000000Z")

    def test_short_trend_window(self):
        logs = [{"timestamp": "2026-12-10T00:00:00Z", "severity": 9},
                {"timestamp": "2026-12-19T00:00:00Z", "severity": 3}]
        result = daily_trends(logs, datetime(2026, 12, 19, tzinfo=timezone.utc), window=7)
        self.assertEqual(result, [{"date": "2026-12-19", "average": 3.0, "count": 1}])


if __name__ == "__main__":
    unittest.main()
