"""Shared by the UI suites (no suite itself): a mocked telemetry source for window.scDeck.

Without live telemetry and a known seat the deck is locked (docs/adr/0022), so a suite
that taps widgets starts seated:

  page.add_init_script(f"window.scDeck = {{ ..., {telemetry_js()} }};")   # live and seated
  send(page, LIVE); send(page, frame(sit("ORIG_M80", "Origin M80")))      # later events

Importing suites set sys.dont_write_bytecode first, so no test/__pycache__ is left behind."""
import json

LOCOMOTION = "actor.state.locomotion"
SEATED = "ACTOR_LOCOMOTION_STATE_SEATED"
ON_FOOT = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
LEAVE_SEAT = "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT"
CLASS_NAME = "vehicle.state.class_name"
SHIP_NAME = "vehicle.state.name"


def status(state, detail=None):
    """telemetry-status event"""
    return {"type": "telemetry-status", "state": state, **({"detail": detail} if detail is not None else {})}


LIVE = status("live")


def frame(changes, *events):
    """telemetry event with changed values (None = unknown)"""
    return {"type": "telemetry", "changes": changes, "events": list(events)}


def sit(cls=None, name=None):
    """values while seated; without cls the ship data is not there yet"""
    return {LOCOMOTION: SEATED, **({CLASS_NAME: cls, SHIP_NAME: name or cls.replace("_", " ")} if cls else {})}


def on_foot():
    """values after standing up"""
    return {LOCOMOTION: ON_FOOT, CLASS_NAME: None, SHIP_NAME: None}


def telemetry_js(state="live", values=None, detail=None):
    """getTelemetry and onTelemetryEvent for the window.scDeck mock; default: live and seated.
    Callbacks are collected in window.__tm."""
    if values is None:
        values = sit() if state == "live" else {}
    st = {k: v for k, v in status(state, detail).items() if k != "type"}
    return (f"getTelemetry: async () => ({json.dumps({'status': st, 'values': values})}), "
            "onTelemetryEvent: (cb) => { (window.__tm = window.__tm || []).push(cb); return () => {}; }")


def send(page, *events, wait=150):
    """delivers telemetry events to the page, one after the other"""
    page.evaluate("evs => evs.forEach((ev) => window.__tm.forEach((cb) => cb(ev)))", list(events))
    page.wait_for_timeout(wait)
