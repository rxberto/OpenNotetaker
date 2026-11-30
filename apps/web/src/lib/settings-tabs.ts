/** Settings sections, in menu order (each needs settings.nav.<tab> and <tab>Hint texts). */
export const SETTINGS_TABS = [
  "profile",
  "connections",
  "alerts",
  "sharing",
  "api",
  "admin",
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];
