"""Local HTTP API and static file server for HealthTrack."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from .store import Store, ValidationError, daily_trends

STATIC = Path(__file__).resolve().parent.parent / "static"
MAX_BODY = 16_384


def make_handler(store):
    class Handler(BaseHTTPRequestHandler):
        def respond(self, status, body, content_type="application/json; charset=utf-8"):
            if not isinstance(body, bytes):
                body = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            url = urlsplit(self.path)
            path = url.path
            parts = path.strip("/").split("/")
            if path == "/api/patients":
                self.respond(200, {"patients": store.patients()})
                return
            if len(parts) == 4 and parts[:2] == ["api", "patients"] and parts[3] in ("logs", "trends"):
                try:
                    window = 30
                    if parts[3] == "trends":
                        raw = parse_qs(url.query, keep_blank_values=True).get("days", ["30"])
                        if len(raw) != 1 or raw[0] not in ("7", "30", "90"):
                            raise ValidationError("Trend range must be 7, 30, or 90 days.")
                        window = int(raw[0])
                    logs = store.logs(unquote(parts[2]))
                    if parts[3] == "trends":
                        self.respond(200, {"days": daily_trends(logs, window=window)})
                    else:
                        self.respond(200, {"logs": logs})
                except ValidationError as exc:
                    self.respond(400, {"error": str(exc)})
                return
            files = {"/": "index.html", "/app.js": "app.js", "/weekly.js": "weekly.js", "/styles.css": "styles.css",
                     "/favicon.svg": "favicon.svg"}
            if path in files:
                file = STATIC / files[path]
                if file.is_file():
                    kind = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
                    self.respond(200, file.read_bytes(), kind + "; charset=utf-8")
                    return
            self.respond(404, {"error": "Not found."})

        def do_POST(self):
            if urlsplit(self.path).path != "/api/logs":
                self.respond(404, {"error": "Not found."})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length < 1 or length > MAX_BODY:
                    raise ValidationError("Request body must be between 1 and 16384 bytes.")
                if self.headers.get_content_type() != "application/json":
                    raise ValidationError("Content-Type must be application/json.")
                try:
                    data = json.loads(self.rfile.read(length))
                except (ValueError, UnicodeError):
                    raise ValidationError("Request body must contain valid JSON.") from None
                log = store.add(data)
                self.respond(201, {"message": "Symptom logged successfully.", "log": log})
            except (ValidationError, ValueError) as exc:
                self.respond(400, {"error": str(exc)})
            except Exception:
                self.respond(500, {"error": "Could not save the symptom. Please try again."})

    return Handler


def main():
    parser = argparse.ArgumentParser(description="Run HealthTrack locally")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", default="data/healthtrack.sqlite3")
    parser.add_argument("--no-demo", action="store_true", help="Do not seed sample patient data")
    args = parser.parse_args()
    store = Store(args.db)
    if not args.no_demo:
        store.seed_demo()
    server = ThreadingHTTPServer((args.host, args.port), make_handler(store))
    print(f"HealthTrack is running at http://{args.host}:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
