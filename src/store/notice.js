import { noticeDelayOf, telemetryProblemOf } from "../telemetryNotice";

// ---- Warning bar: telemetry missing (docs/adr/0022) ----
// Locking and dimming act at once, the bar waits (noticeDelayOf) so a short
// reconnect does not flash it. A changed reason does not restart the wait.
export function watchTelemetryNotice(store) {
  let noticeTimer = null;

  function updateNotice(now = false) {
    const state = store.getState();
    if (!state.ready) return; // app start: the real status is not known yet
    const problem = telemetryProblemOf(state);
    if (problem && !now && !state.telemetryNotice && noticeDelayOf(problem) > 0) {
      noticeTimer ??= setTimeout(() => updateNotice(true), noticeDelayOf(problem));
      return;
    }
    clearTimeout(noticeTimer);
    noticeTimer = null;
    if (problem !== state.telemetryNotice) store.setState({ telemetryNotice: problem });
  }

  store.subscribe((state, prev) => {
    if (state.telemetryState !== prev.telemetryState || state.telemetry !== prev.telemetry || state.ready !== prev.ready) {
      updateNotice();
    }
  });
}
