import "server-only";
import { intlLocale } from "@opennotetaker/report/format";
import { getLocale } from "next-intl/server";

/** BCP 47 tag for Intl formatting in server components and routes ("es-ES" / "en-US"). */
export const getIntlLocale = async () => intlLocale(await getLocale());
