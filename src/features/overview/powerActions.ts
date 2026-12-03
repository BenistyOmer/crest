export const POWER_ACTIONS = ["lock", "displayOff", "sleep", "hibernate", "restart", "shutdown"] as const;
export type OverviewPowerAction = (typeof POWER_ACTIONS)[number];
export type OverviewPowerButton = { id: OverviewPowerAction; visible: boolean };

export function normalizeOverviewPowerButtons(saved: unknown): OverviewPowerButton[] {
  const buttons = new Map<OverviewPowerAction, OverviewPowerButton>();
  if (Array.isArray(saved)) {
    for (const entry of saved) {
      if (!entry || !POWER_ACTIONS.includes(entry.id) || buttons.has(entry.id)) continue;
      buttons.set(entry.id, { id: entry.id, visible: entry.visible !== false });
    }
  }
  // Keep saved order and visibility, and add any actions introduced since the settings were saved.
  for (const id of POWER_ACTIONS) {
    if (!buttons.has(id)) buttons.set(id, { id, visible: true });
  }
  return [...buttons.values()];
}

export function supportsOverviewPowerButton(id: OverviewPowerAction, windows: boolean): boolean {
  return windows || (id !== "displayOff" && id !== "hibernate");
}

export function visibleOverviewPowerButtons(buttons: OverviewPowerButton[], windows: boolean, hibernateAvailable: boolean): OverviewPowerButton[] {
  return buttons.filter(({ id, visible }) =>
    visible && supportsOverviewPowerButton(id, windows) && (id !== "hibernate" || hibernateAvailable),
  );
}
