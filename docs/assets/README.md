# README assets

Images used by `README.md` and `README.es.md`.

| Path                       | What it is                                                                                 | Source                            |
| -------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------- |
| `screenshots/*.png`        | **Real** screenshots of the current build                                                  | The running web app               |
| `concepts/*.png`           | **Design concepts** of screens that don't exist yet (always labeled as such in the README) | `concepts/*.html`                 |
| `hero.png` / `hero-es.png` | README banner (EN / ES)                                                                    | `concepts/hero.html` (`?lang=es`) |

## Regenerate

```bash
pnpm build          # the screenshots use the production build
pnpm screenshots    # needs Google Chrome (override the path with CHROME_PATH)
```

`scripts/screenshots.mjs` starts the built app with throwaway secrets and a minted session cookie. It needs no Google login and no database. It then captures every image.

## At the end of every phase

1. Add real screenshots of the new screens to `scripts/screenshots.mjs`.
2. Replace the matching concept image in both READMEs with the real screenshot and delete the concept.
3. Update the status callout, the features table and the roadmap in **both** `README.md` and `README.es.md`.
