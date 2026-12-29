// Settings window: plain DOM, no React. Runs in its own focusable window
// (main/windows.js: openSettings) with its own bridge (settingsPreload.js).
const $ = (id) => document.getElementById(id);
const api = window.scSettings;
let removePassphrase = false;

function show(text, kind) {
  $("message").textContent = text;
  $("message").className = kind;
}

function showPassphraseState(stored) {
  $("passphrase").value = "";
  $("passphrase").placeholder = stored ? "Saved - enter a new one to replace it" : "";
  $("clear").hidden = !stored;
  removePassphrase = false;
}

async function load() {
  const s = await api.get();
  $("gamelogPath").value = s.gamelogPath;
  $("gamelogPath").placeholder = s.defaultGamelogPath;
  $("playerName").value = s.playerName;
  showPassphraseState(s.hasPassphrase);
}

$("browse").addEventListener("click", async () => {
  const file = await api.browse();
  if (file) $("gamelogPath").value = file;
});

$("clear").addEventListener("click", () => {
  showPassphraseState(false);
  removePassphrase = true;
  show("The passphrase is removed when you save.", "ok");
});

$("edit").addEventListener("click", () => api.openEditor());

$("close").addEventListener("click", () => api.close());

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const typed = $("passphrase").value;
  const result = await api.save({
    gamelogPath: $("gamelogPath").value,
    playerName: $("playerName").value,
    ...(typed ? { passphrase: typed } : removePassphrase ? { passphrase: "" } : {}),
  });
  if (!result.ok) {
    show(result.errors.join("\n"), "error");
    return;
  }
  await load();
  show("Saved.", "ok");
});

load().catch((err) => show(String(err), "error"));
