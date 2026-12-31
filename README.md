# Coffee bean experiment

An interactive, local web visualization of the coffee bean experiment. Python generates each random draw and applies the replacement rule. The web page animates the beans and lets you explore without showing a predicted result or explanation.

## Run

Requires Python 3.10 or later. No packages to install.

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

- `simulation.py`: Python simulation and input validation.
- `server.py`: local web server and JSON API.
- `web/`: page, styles, and animation controls.
- `test_simulation.py`: simulation and server checks.

## Check

```sh
python3 -m unittest -v
```

The server listens on your own computer only. The app uses no external services, fonts, or scripts.
