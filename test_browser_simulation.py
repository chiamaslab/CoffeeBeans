"""Compare browser simulations with the Python implementation using optional Node.js."""

import json
from pathlib import Path
import shutil
import subprocess
import unittest

from simulation import MAX_SEED, ValidationError, simulate_request


NODE_RUNNER = """
if (!globalThis.crypto) globalThis.crypto = require("crypto").webcrypto;
require("./docs/simulation.js");
const requests = JSON.parse(require("fs").readFileSync(0, "utf8"));
const results = requests.map(request => {
  try { return CoffeeBeansSimulation.simulate(request); }
  catch (error) { return {error: error.message}; }
});
process.stdout.write(JSON.stringify(results));
"""


def browser_runs(requests):
    result = subprocess.run(
        ["node", "-e", NODE_RUNNER], cwd=Path(__file__).resolve().parent,
        input=json.dumps(requests), text=True, stdout=subprocess.PIPE, check=True, timeout=10,
    )
    return json.loads(result.stdout)


@unittest.skipUnless(shutil.which("node"), "Browser simulation checks require Node.js")
class BrowserSimulationTests(unittest.TestCase):
    def test_seeded_runs_match_every_draw(self):
        cases = [
            (1, 0, 0), (0, 12, 42), (12, 0, -42), (12, 12, 0),
            (8, 15, 2**32), (15, 8, -MAX_SEED), (500, 500, MAX_SEED),
        ]
        requests = [dict(black=b, white=w, seed=s) for b, w, s in cases]
        for request, result in zip(requests, browser_runs(requests), strict=True):
            with self.subTest(request=request):
                self.assertEqual(result, simulate_request(request))

    def test_generated_seeds_replay_in_python(self):
        requests = [dict(black=7, white=12), dict(black=7, white=12, seed=None)]
        for request, result in zip(requests, browser_runs(requests), strict=True):
            with self.subTest(request=request):
                self.assertTrue(0 <= result["seed"] <= MAX_SEED)
                self.assertEqual(result, simulate_request({**request, "seed": result["seed"]}))

    def test_validation(self):
        requests = [
            None, {}, dict(black=1), dict(black=1, white=1, extra=1),
            dict(black=True, white=1), dict(black=1, white=-1), dict(black=1.5, white=0),
            dict(black=0, white=0), dict(black=501, white=500),
            dict(black=1, white=1, seed="1"), dict(black=1, white=1, seed=MAX_SEED + 1),
        ]
        for request, result in zip(requests, browser_runs(requests), strict=True):
            with self.subTest(request=request):
                with self.assertRaises(ValidationError) as caught:
                    simulate_request(request)
                self.assertEqual(result, {"error": str(caught.exception)})


if __name__ == "__main__":
    unittest.main()
