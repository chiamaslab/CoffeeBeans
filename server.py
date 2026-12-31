"""Run the coffee bean experiment locally using only Python's standard library."""

import argparse
from functools import partial
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import socket
from urllib.parse import unquote, urlsplit

from simulation import ValidationError, simulate_request


MAX_BODY_BYTES = 16_384
WEB_ROOT = Path(__file__).resolve().parent / "docs"


def _invalid_json_constant(value):
    raise ValueError(f"Invalid JSON number: {value}")


class ExperimentHandler(BaseHTTPRequestHandler):
    server_version = "CoffeeBeans/1.0"
    sys_version = ""

    def __init__(self, *args, web_root=WEB_ROOT, **kwargs):
        self.web_root = Path(web_root).resolve()
        super().__init__(*args, **kwargs)

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def _respond(self, status, body, content_type, *, head=False):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if not head:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _json(self, status, payload, *, head=False):
        self._respond(
            status,
            json.dumps(payload, separators=(",", ":"), allow_nan=False).encode("utf-8"),
            "application/json; charset=utf-8",
            head=head,
        )

    def _error(self, status, message, *, head=False):
        self._json(status, {"error": message}, head=head)

    def send_error(self, code, message=None, explain=None):
        # Keep errors structured, including unsupported HTTP methods.
        self._error(code, message or HTTPStatus(code).phrase, head=self.command == "HEAD")

    def _path(self):
        try:
            path = unquote(urlsplit(self.path).path, errors="strict")
        except (ValueError, UnicodeError):
            return None
        if "\x00" in path or "\\" in path:
            return None
        return path

    def do_GET(self):
        self._get()

    def do_HEAD(self):
        self._get(head=True)

    def _get(self, *, head=False):
        path = self._path()
        if path is None:
            self._error(400, "Invalid request path.", head=head)
            return
        if path == "/api/health":
            self._json(200, {"status": "ok"}, head=head)
            return
        if path == "/api/simulate":
            self._error(405, "Use POST to start a simulation.", head=head)
            return
        if path.startswith("/api/"):
            self._error(404, "API endpoint not found.", head=head)
            return

        relative = "index.html" if path == "/" else path.lstrip("/")
        if ".." in relative.split("/") or any(part.startswith(".") for part in relative.split("/")):
            self._error(404, "File not found.", head=head)
            return
        try:
            file_path = (self.web_root / relative).resolve()
            file_path.relative_to(self.web_root)
            if not file_path.is_file():
                raise FileNotFoundError
            body = file_path.read_bytes()
        except (OSError, ValueError, RuntimeError):
            self._error(404, "File not found.", head=head)
            return
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self._respond(200, body, content_type, head=head)

    def do_POST(self):
        path = self._path()
        if path is None:
            self._error(400, "Invalid request path.")
            return
        if path != "/api/simulate":
            self._error(404, "API endpoint not found.")
            return
        if self.headers.get("Transfer-Encoding"):
            self._error(400, "Send a request with a Content-Length header.")
            return
        lengths = self.headers.get_all("Content-Length", [])
        if not lengths:
            self._error(411, "A Content-Length header is required.")
            return
        if len(lengths) != 1 or not lengths[0].isascii() or not lengths[0].isdigit():
            self._error(400, "Invalid Content-Length header.")
            return
        try:
            length = int(lengths[0])
        except ValueError:
            self._error(400, "Invalid Content-Length header.")
            return
        if length > MAX_BODY_BYTES:
            self._error(413, "Request body is too large.")
            return
        if self.headers.get_content_type() != "application/json":
            self._error(415, "Send the request as application/json.")
            return
        try:
            body = self.rfile.read(length)
        except (socket.timeout, ConnectionError):
            self._error(408, "The request body was not received in time.")
            return
        if len(body) != length:
            self._error(400, "The request body is incomplete.")
            return
        try:
            payload = json.loads(body.decode("utf-8"), parse_constant=_invalid_json_constant)
        except (ValueError, UnicodeError, RecursionError):
            self._error(400, "Send valid JSON with whole-number bean counts.")
            return
        try:
            result = simulate_request(payload)
        except ValidationError as error:
            self._error(400, str(error))
            return
        self._json(200, result)


def create_server(host="127.0.0.1", port=8765, web_root=None):
    handler = partial(ExperimentHandler, web_root=WEB_ROOT if web_root is None else web_root)
    return ThreadingHTTPServer((host, port), handler)


def main():
    parser = argparse.ArgumentParser(description="Run the coffee bean experiment in your browser.")
    parser.add_argument("--port", type=int, default=8765, help="local port (default: 8765)")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    try:
        server = create_server(port=args.port)
    except OSError as error:
        parser.exit(1, f"Could not open local port {args.port}: {error}\n")
    print(f"Coffee bean experiment: http://127.0.0.1:{args.port}", flush=True)
    print("Press Ctrl+C to stop.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
