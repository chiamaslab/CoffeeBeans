# Coffee bean experiment

[**Run the experiment in your browser**](https://chiamaslab.github.io/CoffeeBeans/)

Fill a can with black and white beans. Draw two at random. If they match, put back a white bean. Otherwise, put back a black one. Can you predict the color of the last bean?

The simulation runs entirely in your browser. You can change the starting counts, watch one draw at a time, or replay a sequence using its seed.

## Run

To run locally, open `docs/index.html` in a browser. To serve the same page and the Python API on your computer, use Python 3.10 or later. No packages to install.

```sh
python3 server.py
```

Open http://127.0.0.1:8765 in your browser. Leave the terminal running while using the app. Stop it with Ctrl+C.

To use another port:

```sh
python3 server.py --port 8766
```

## Explore

- Set the starting black and white counts, then select **Fill can**. The total can be 1–1,000 beans.
- **Run experiment** animates the draws. **Pause** freezes the current draw; **Resume** continues it.
- **Step** performs one complete draw at the selected speed.
- Change the speed at any time, from **0.25 to 30 Hz** (complete draws per second).
- **Reset** replays the same starting beans and sequence. **Fill can** starts a fresh random sequence when the seed field is blank.
- Expand **Repeat a random sequence** and supply a seed to reproduce a run with the same counts.

The page pauses automatically when its browser tab is hidden. Motion is simplified when the system's reduced-motion setting is enabled. On small screens or with many beans, individual marks become smaller; every bean is still represented, and exact counts remain visible.

## Files

GitHub Pages publishes `docs/` from the `main` branch. The page uses no external services, fonts, or scripts.

- `docs/simulation.js` generates draws in the browser.
- `docs/index.html`, `docs/style.css`, and `docs/app.js` provide the interface and animation.
- `simulation.py` generates the same draws from the same counts and seed in Python.
- `server.py` serves the page and the local `POST /api/simulate` endpoint.

## Check

```sh
python3 -m unittest -v
```

The tests cover the Python simulation and local server. When Node.js is installed, they also compare the browser and Python simulations draw by draw.
