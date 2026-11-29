import { intlLocale } from "@opennotetaker/report/format";
import { useLocale } from "next-intl";

/** BCP 47 tag for Intl formatting in client components ("es-ES" / "en-US"). */
export const useIntlLocale = () => intlLocale(useLocale());
