"""Checks for experiment rules, replay data, and the local HTTP interface."""

import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from server import ExperimentHandler, MAX_BODY_BYTES, create_server
from simulation import MAX_SEED, ValidationError, simulate, simulate_request


class SimulationTests(unittest.TestCase):
    def test_two_bean_transitions(self):
        for black, white, expected in [(2, 0, "white"), (0, 2, "white"), (1, 1, "black")]:
            with self.subTest(black=black, white=white):
                result = simulate(black, white, 10)
                self.assertEqual(len(result["events"]), 1)
                self.assertEqual(result["events"][0]["added"]["color"], expected)

    def test_events_replay_without_missing_or_duplicate_beans(self):
        for black, white in [(1, 0), (0, 1), (0, 17), (21, 0), (23, 29), (500, 500)]:
            with self.subTest(black=black, white=white):
                result = simulate(black, white, 123)
                active = {bean["id"]: bean["color"] for bean in result["initial"]}
                seen_ids = set(active)
                self.assertEqual(len(active), black + white)
                self.assertEqual(sum(color == "black" for color in active.values()), black)
                self.assertEqual(len(result["events"]), black + white - 1)
                for expected_step, event in enumerate(result["events"], start=1):
                    self.assertEqual(event["step"], expected_step)
                    first_id, second_id = event["removed"]
                    self.assertNotEqual(first_id, second_id)
                    first, second = active.pop(first_id), active.pop(second_id)
                    added = event["added"]
                    self.assertNotIn(added["id"], seen_ids)
                    self.assertEqual(added["color"], "white" if first == second else "black")
                    active[added["id"]] = added["color"]
                    seen_ids.add(added["id"])
                    self.assertEqual(len(active), black + white - expected_step)
                    self.assertEqual(event["black"], sum(color == "black" for color in active.values()))
                    self.assertEqual(event["white"], sum(color == "white" for color in active.values()))
                self.assertEqual(len(active), 1)
                self.assertEqual((result["black"], result["white"]), (black, white))

    def test_seed_replays_the_entire_run(self):
        self.assertEqual(simulate(30, 40, -52), simulate(30, 40, -52))
        self.assertNotEqual(simulate(30, 40, 51)["events"], simulate(30, 40, 52)["events"])
        generated = simulate(30, 40)
        self.assertEqual(generated, simulate(30, 40, generated["seed"]))
        self.assertTrue(0 <= generated["seed"] <= MAX_SEED)

    def test_valid_seed_boundaries(self):
        for seed in [-MAX_SEED, 0, MAX_SEED, None]:
            self.assertEqual(len(simulate(1, 0, seed)["initial"]), 1)

    def test_invalid_starting_counts(self):
        for invalid in [True, False, -1, 1001, 1.0, float("nan"), float("inf"), "3", None, [], {}]:
            for black, white in [(invalid, 1), (1, invalid)]:
                with self.subTest(black=black, white=white), self.assertRaises(ValidationError):
                    simulate(black, white)
        for black, white in [(0, 0), (501, 500)]:
            with self.assertRaises(ValidationError):
                simulate(black, white)

    def test_invalid_seeds(self):
        for seed in [True, False, 1.0, float("nan"), float("inf"), "1", MAX_SEED + 1, -MAX_SEED - 1]:
            with self.subTest(seed=seed), self.assertRaises(ValidationError):
                simulate(1, 1, seed)

    def test_request_shape(self):
        for payload in [None, [], "beans", 4, {}, {"black": 1}, {"white": 1}, {"black": 1, "white": 0, "extra": 0}]:
            with self.subTest(payload=payload), self.assertRaises(ValidationError):
                simulate_request(payload)
        self.assertEqual(simulate_request({"black": 1, "white": 1, "seed": 2}), simulate(1, 1, 2))


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp_dir.name)
        cls.web = cls.root / "web"
        cls.web.mkdir()
        (cls.web / "index.html").write_text("<!doctype html><title>Experiment</title>")
        (cls.web / "app.js").write_text("'use strict';")
        (cls.root / "secret.txt").write_text("outside the static root")
        (cls.web / "escape.txt").symlink_to(cls.root / "secret.txt")
        cls.log_patch = patch.object(ExperimentHandler, "log_message")
        cls.log_patch.start()
        cls.server = create_server(port=0, web_root=cls.web)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.log_patch.stop()
        cls.temp_dir.cleanup()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def post(self, body, **headers):
        return self.request("POST", "/api/simulate", body, {"Content-Type": "application/json", **headers})

    def test_health_and_static_files(self):
        status, headers, body = self.request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"status": "ok"})
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertNotIn("Access-Control-Allow-Origin", headers)
        status, headers, body = self.request("GET", "/?anything=1")
        self.assertEqual(status, 200)
        self.assertIn(b"<title>Experiment</title>", body)
        self.assertTrue(headers["Content-Type"].startswith("text/html"))
        status, headers, body = self.request("HEAD", "/app.js")
        self.assertEqual(status, 200)
        self.assertEqual(body, b"")
        self.assertGreater(int(headers["Content-Length"]), 0)

    def test_simulation_api(self):
        status, headers, body = self.post(json.dumps({"black": 6, "white": 7, "seed": 123}))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), simulate(6, 7, 123))
        self.assertEqual(headers["Cache-Control"], "no-store")

    def test_bad_api_requests_have_json_errors(self):
        for raw in [b"", b"{", b"[]", b'{"black":true,"white":1}', b'{"black":1.0,"white":1}', b'{"black":NaN,"white":1}', b'{"black":1,"white":Infinity}', b"\xff", b"[" * 2000]:
            with self.subTest(raw=raw[:60]):
                status, headers, body = self.post(raw)
                self.assertEqual(status, 400)
                self.assertTrue(json.loads(body)["error"])
                self.assertNotIn(b"Traceback", body)
        status, _, body = self.post(b"{}", **{"Content-Type": "text/plain"})
        self.assertEqual(status, 415)
        self.assertIn("error", json.loads(body))
        status, _, body = self.post(b"{}", **{"Content-Length": str(MAX_BODY_BYTES + 1)})
        self.assertEqual(status, 413)
        self.assertIn("error", json.loads(body))
        status, _, body = self.post(b"{}", **{"Content-Length": "-1"})
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(body))

    def test_static_paths_cannot_escape_root(self):
        for path in ["/../secret.txt", "/%2e%2e/secret.txt", "/%2e%2e%2fsecret.txt", "/escape.txt", "/server.py", "/.hidden", "/missing/"]:
            with self.subTest(path=path):
                status, _, body = self.request("GET", path)
                self.assertEqual(status, 404)
                self.assertNotIn(b"outside the static root", body)
        status, _, _ = self.request("GET", "/%00")
        self.assertEqual(status, 400)

    def test_wrong_routes_and_methods(self):
        for method, path, expected in [("GET", "/api/simulate", 405), ("POST", "/api/health", 404), ("GET", "/api/missing", 404), ("DELETE", "/", 501)]:
            with self.subTest(method=method, path=path):
                status, _, body = self.request(method, path)
                self.assertEqual(status, expected)
                self.assertIn("error", json.loads(body))


if __name__ == "__main__":
    unittest.main()
