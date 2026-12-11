const IS_MAC = /Mac|iPhone|iPad/u.test(navigator.userAgent);

/** The modifier key for shortcuts, as the platform writes it. */
export const MOD = IS_MAC ? "⌘" : "Ctrl+";
