// Pure: which game action a widget triggers ("trigger" in config.json).

/** Has neither keys nor an action of its own to run: display only. */
export const isIndicator = (widget) =>
  !widget.keys && widget.actionOnly !== true && widget.type !== "quantum";

/**
 * @param {object} widget
 * @param {boolean} [target] the state a toggle should get
 * @returns {string | null} action name; null = no trigger, the keys are sent
 */
export function triggerFor(widget, target) {
  const { trigger } = widget;
  if (typeof trigger === "string") return trigger;
  if (!trigger || typeof target !== "boolean") return null;
  return (target ? trigger.on : trigger.off) ?? null;
}
