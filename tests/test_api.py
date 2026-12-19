"""Exercise HTTP routing without opening a network port."""
import io
import json
import tempfile
import unittest
from email.message import Message
from pathlib import Path

from healthtrack.server import make_handler
from healthtrack.store import Store


class ApiTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Store(Path(temp.name) / "api.sqlite3")
        self.handler = make_handler(self.store)

    def request(self, method, path, body=None, content_type="application/json"):
        handler = self.handler.__new__(self.handler)
        handler.path = path
        payload = body if isinstance(body, bytes) else json.dumps(body).encode()
        handler.rfile = io.BytesIO(payload)
        handler.headers = Message()
        handler.headers["Content-Type"] = content_type
        handler.headers["Content-Length"] = str(len(payload))
        result = {}
        def respond(status, data, content_type="application/json"):
            result.update(status=status, data=data)
        handler.respond = respond
        getattr(handler, "do_" + method)()
        return result

    def test_create_and_retrieve_sorted_patient_logs(self):
        for day in (3, 1, 5, 2, 4):
            response = self.request("POST", "/api/logs", {
                "patient_id": "p1", "description": "Fatigue", "severity": day,
                "timestamp": f"2026-12-0{day}T10:00:00Z",
            })
            self.assertEqual(response["status"], 201)
            self.assertIn("message", response["data"])
        response = self.request("GET", "/api/patients/p1/logs")
        self.assertEqual(response["status"], 200)
        self.assertEqual([log["severity"] for log in response["data"]["logs"]], [1, 2, 3, 4, 5])
        self.assertEqual(self.request("GET", "/api/patients/p2/logs")["data"]["logs"], [])

    def test_invalid_submission_returns_actionable_error(self):
        for data in [
            {"patient_id": "p1", "description": " ", "severity": 5},
            {"patient_id": "p1", "description": "Pain", "severity": 12},
            [], b"{invalid",
        ]:
            with self.subTest(data=data):
                response = self.request("POST", "/api/logs", data)
                self.assertEqual(response["status"], 400)
                self.assertTrue(response["data"]["error"])
        self.assertEqual(self.store.logs("p1"), [])

    def test_content_type_and_unknown_routes(self):
        self.assertEqual(self.request("POST", "/api/logs", {}, "text/plain")["status"], 400)
        self.assertEqual(self.request("POST", "/missing", {})["status"], 404)
        self.assertEqual(self.request("GET", "/missing")["status"], 404)
        self.assertEqual(self.request("GET", "/api/patients/%2E%2E/logs")["status"], 400)

    def test_trend_route_for_empty_patient(self):
        response = self.request("GET", "/api/patients/p1/trends")
        self.assertEqual(response, {"status": 200, "data": {"days": []}})

    def test_directory_and_range_routes(self):
        self.store.add({"patient_id": "p1", "description": "Pain", "severity": 4})
        response = self.request("GET", "/api/patients")
        self.assertEqual(response["status"], 200)
        self.assertEqual(response["data"]["patients"][0]["patient_id"], "p1")
        self.assertEqual(response["data"]["patients"][0]["entry_count"], 1)
        self.assertEqual(self.request("GET", "/api/patients/p1/trends?days=7")["status"], 200)
        self.assertEqual(self.request("GET", "/api/patients/p1/trends?days=999")["status"], 400)


if __name__ == "__main__":
    unittest.main()
