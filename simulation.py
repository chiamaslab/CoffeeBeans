"""Seeded, event-based simulation for the coffee bean experiment."""

import random
import secrets


MAX_BEANS = 1_000
MAX_SEED = (1 << 53) - 1


class ValidationError(ValueError):
    """A starting condition cannot be used for a simulation."""


def _integer(value, name, minimum, maximum):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValidationError(
            f"{name} must be a whole number between {minimum:,} and {maximum:,}."
        )
    return value


def simulate(black, white, seed=None):
    """Return initial beans and replayable draw events for one complete run."""
    black = _integer(black, "Black beans", 0, MAX_BEANS)
    white = _integer(white, "White beans", 0, MAX_BEANS)
    total = black + white
    if not 1 <= total <= MAX_BEANS:
        raise ValidationError(f"Start with between 1 and {MAX_BEANS:,} beans in total.")
    if seed is None:
        seed = secrets.randbelow(MAX_SEED + 1)
    else:
        seed = _integer(seed, "Seed", -MAX_SEED, MAX_SEED)

    rng = random.Random(seed)
    initial = [
        {"id": f"bean-{index}", "color": "black" if index < black else "white"}
        for index in range(total)
    ]
    rng.shuffle(initial)
    pool = initial.copy()
    events = []
    remaining_black, remaining_white = black, white

    def draw():
        # Swap/pop makes each uniformly random draw constant-time.
        index = rng.randrange(len(pool))
        bean = pool[index]
        pool[index] = pool[-1]
        pool.pop()
        return bean

    for step in range(1, total):
        first, second = draw(), draw()
        color = "white" if first["color"] == second["color"] else "black"
        removed_black = (first["color"] == "black") + (second["color"] == "black")
        remaining_black += (color == "black") - removed_black
        remaining_white += (color == "white") - (2 - removed_black)
        added = {"id": f"bean-{total + step - 1}", "color": color}
        pool.append(added)
        events.append(
            {
                "step": step,
                "removed": [first["id"], second["id"]],
                "added": added,
                "black": remaining_black,
                "white": remaining_white,
            }
        )

    return {"seed": seed, "initial": initial, "events": events, "black": black, "white": white}


def simulate_request(payload):
    """Validate a JSON request object before running an experiment."""
    if not isinstance(payload, dict):
        raise ValidationError("Send a JSON object with black and white bean counts.")
    if "black" not in payload or "white" not in payload:
        raise ValidationError("Both black and white bean counts are required.")
    if set(payload) - {"black", "white", "seed"}:
        raise ValidationError("Only black, white, and seed are accepted.")
    return simulate(payload["black"], payload["white"], payload.get("seed"))
