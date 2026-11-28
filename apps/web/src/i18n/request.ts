import { getRequestConfig } from "next-intl/server";

// Spanish only until the launch phase; English arrives in phase 5.
export const DEFAULT_LOCALE = "es";

export default getRequestConfig(async () => ({
  locale: DEFAULT_LOCALE,
  timeZone: "Europe/Madrid",
  messages: (await import(`../../messages/${DEFAULT_LOCALE}.json`)).default,
}));
