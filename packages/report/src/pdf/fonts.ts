import { existsSync } from "node:fs";
import path from "node:path";
import { Font } from "@react-pdf/renderer";

let registered = false;

/** Geist (SIL OFL, see fonts/OFL.txt), the same typeface as the app. */
export function registerFonts() {
  if (registered) return;
  const candidates = [
    path.join(process.cwd(), "packages/report/fonts"), // tests, web standalone build (cwd = /app)
    path.join(process.cwd(), "../../packages/report/fonts"), // next dev, worker (cwd = apps/*)
  ];
  const dir = candidates.find((d) => existsSync(path.join(d, "Geist-Regular.ttf")));
  if (!dir) throw new Error("PDF fonts not found");
  Font.register({
    family: "Geist",
    fonts: [
      { src: path.join(dir, "Geist-Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "Geist-Medium.ttf"), fontWeight: 500 },
      { src: path.join(dir, "Geist-SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(dir, "Geist-Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.register({ family: "GeistMono", src: path.join(dir, "GeistMono-Regular.ttf") });
  // No automatic hyphenation: Spanish words break badly with the default English rules.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
