"""Real HTTP smoke tests using a temporary database and an ephemeral local port."""
import json
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from healthtrack.server import make_handler
from healthtrack.store import Store


class HttpIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.store = Store(Path(cls.temp.name) / "integration.sqlite3")
        handler = make_handler(cls.store)
        handler.log_message = lambda *args: None
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.temp.cleanup()

    def request(self, path, data=None):
        body = json.dumps(data).encode() if data is not None else None
        req = Request(self.base + path, data=body,
                      headers={"Content-Type": "application/json"} if body else {})
        try:
            response = urlopen(req, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            content = response.read()
            if response.headers.get_content_type() == "application/json":
                content = json.loads(content)
            return response.status, content

    def test_01_five_entries_round_trip(self):
        now = datetime.now(timezone.utc)
        for offset in (3, 0, 4, 1, 2):
            status, body = self.request("/api/logs", {
                "patient_id": "integration-patient", "description": "Headache",
                "severity": offset + 1, "timestamp": (now - timedelta(days=offset)).isoformat()
            })
            self.assertEqual(status, 201)
            self.assertIn("message", body)
        status, body = self.request("/api/patients/integration-patient/logs")
        self.assertEqual(status, 200)
        logs = body["logs"]
        self.assertEqual(len(logs), 5)
        stamps = [log["timestamp"] for log in logs]
        self.assertEqual(len(set(stamps)), 5)
        self.assertEqual(stamps, sorted(stamps))
        self.assertEqual([log["severity"] for log in logs], [5, 4, 3, 2, 1])
        status, body = self.request("/api/patients/integration-patient/trends?days=30")
        self.assertEqual(status, 200)
        self.assertEqual(sum(day["count"] for day in body["days"]), 5)
        status, body = self.request("/api/patients")
        self.assertEqual(body["patients"][0]["entry_count"], 5)

    def test_02_validation_and_server_failure(self):
        for description, severity in [(" ", 5), ("Pain", 0), ("Pain", 11)]:
            status, body = self.request("/api/logs", {
                "patient_id": "invalid-patient", "description": description, "severity": severity
            })
            self.assertEqual(status, 400)
            self.assertTrue(body["error"])
        with patch.object(self.store, "add", side_effect=RuntimeError("test failure")):
            status, body = self.request("/api/logs", {
                "patient_id": "invalid-patient", "description": "Pain", "severity": 5
            })
        self.assertEqual(status, 500)
        self.assertIn("error", body)
        self.assertEqual(self.request("/api/patients/invalid-patient/logs")[1]["logs"], [])

    def test_03_frontend_assets(self):
        for path in ("/", "/app.js", "/weekly.js", "/styles.css", "/favicon.svg"):
            with self.subTest(path=path):
                status, body = self.request(path)
                self.assertEqual(status, 200)
                self.assertTrue(body)


if __name__ == "__main__":
    unittest.main()
