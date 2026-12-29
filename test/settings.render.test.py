"""Settings window (src/settings.html, headless): python test/settings.render.test.py
Expects a finished build in dist/ (npm run build). The main process side
(files, encryption) is mocked."""
import http.server, threading, functools, os

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
handler.log_message = lambda *a, **k: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8131), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

MOCK = """
  window.__saved = [];
  window.__stored = { gamelogPath: "C:\\\\Games\\\\LIVE\\\\Game.log", playerName: "TestPilot", hasPassphrase: false };
  window.scSettings = {
    get: async () => ({ ...window.__stored, defaultGamelogPath: "C:\\\\default\\\\Game.log" }),
    browse: async () => window.__browse,
    openEditor: async () => { window.__editor = true; },
    close: async () => { window.__closed = true; },
    save: async (s) => {
      window.__saved.push(s);
      if (s.playerName === "bad name") return { ok: false, errors: ["Player name is wrong.", "Second problem."] };
      window.__stored = { gamelogPath: s.gamelogPath, playerName: s.playerName,
        hasPassphrase: s.passphrase === undefined ? window.__stored.hasPassphrase : s.passphrase !== "" };
      return { ok: true };
    },
  };
"""

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 640, "height": 600})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "favicon" not in str(m.location) else None)
    page.add_init_script(MOCK)
    page.goto("http://127.0.0.1:8131/settings.html")
    page.wait_for_timeout(300)

    path, name, secret = page.get_by_label("Game.log"), page.get_by_label("Player name"), page.get_by_label("Telemetry passphrase")
    message, save = page.locator("#message"), page.get_by_role("button", name="Save")
    remove = page.get_by_role("button", name="Remove")
    last = lambda: page.evaluate("window.__saved.at(-1)")

    assert path.input_value() == "C:\\Games\\LIVE\\Game.log" and name.input_value() == "TestPilot"
    assert secret.get_attribute("type") == "password", "passphrase must be hidden"
    assert not remove.is_visible(), "nothing to remove yet"

    # untouched passphrase field: the stored one must be kept, so it is not sent
    save.click()
    page.wait_for_timeout(100)
    assert "passphrase" not in last(), last()
    assert message.inner_text() == "Saved."

    # browse: cancel keeps the path, a file replaces it
    page.evaluate("window.__browse = null")
    page.get_by_role("button", name="Browse").click()
    assert path.input_value() == "C:\\Games\\LIVE\\Game.log"
    page.evaluate("window.__browse = 'D:\\\\SC\\\\Game.log'")
    page.get_by_role("button", name="Browse").click()
    page.wait_for_timeout(50)
    assert path.input_value() == "D:\\SC\\Game.log"

    # new passphrase: sent once, then gone from the page
    secret.fill("abc 123")
    secret.press("Enter")
    page.wait_for_timeout(100)
    assert last() == {"gamelogPath": "D:\\SC\\Game.log", "playerName": "TestPilot", "passphrase": "abc 123"}, last()
    assert secret.input_value() == "" and "Saved" in secret.get_attribute("placeholder")

    # errors are shown and nothing typed is lost
    name.fill("bad name")
    save.click()
    page.wait_for_timeout(100)
    assert message.inner_text() == "Player name is wrong.\nSecond problem.", message.inner_text()
    assert name.input_value() == "bad name"
    name.fill("TestPilot")

    # remove: only takes effect with save
    count = page.evaluate("window.__saved.length")
    remove.click()
    assert page.evaluate("window.__saved.length") == count, "remove must not save by itself"
    save.click()
    page.wait_for_timeout(100)
    assert last()["passphrase"] == "", last()
    assert not remove.is_visible()

    page.get_by_role("button", name="Edit deck").click()
    assert page.evaluate("window.__editor") is True
    page.get_by_role("button", name="Close").click()
    assert page.evaluate("window.__closed") is True
    assert not errors, errors
    browser.close()
srv.shutdown()
print("SETTINGS TEST OK")
