# README assets

Images used by `README.md` and `README.es.md`.

| Path                       | What it is                                                                                 | Source                            |
| -------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------- |
| `screenshots/*.png`        | **Real** screenshots of the running app (sample meeting from `AI_PROVIDERS=fixtures`)      | `pnpm screenshots`                |
| `concepts/*.png`           | **Design concepts** of screens that don't exist yet (always labeled as such in the README) | `concepts/*.html`                 |
| `hero.png` / `hero-es.png` | README banner (EN / ES) with the real recording view                                       | `concepts/hero.html` (`?lang=es`) |

## Regenerate

```bash
# .env with AI_PROVIDERS=fixtures (no API keys needed)
docker compose up -d --build
pnpm screenshots    # needs Google Chrome (override the path with CHROME_PATH)
```

`scripts/screenshots.mjs` seeds a demo user, uploads a synthetic 52-minute audio, waits for the pipeline and captures every view in light, dark and mobile. Session cookies are minted locally with `AUTH_SECRET`, so no Google login is needed.

## At the end of every phase

1. Add the new screens to `scripts/screenshots.mjs`.
2. Replace the matching concept image in both READMEs with the real screenshot and delete the concept.
3. Update the status callout, the features table and the roadmap in **both** `README.md` and `README.es.md`.

## Demo GIF

`docs/assets/demo.gif` is recorded from the real app with `node scripts/demo-gif.mjs` (after `pnpm screenshots`, which seeds the demo). Frames are captured with Chrome and encoded with the ffmpeg that ships in the worker image, so no local ffmpeg is needed. `DEMO_LANG=en` records the English UI to `demo-en.gif`.

## Vídeo de presentación

`opennotetaker-tour.mp4` (1920×1080, 0:30, con música original generada por código, sin derechos de terceros) se montó con [HyperFrames](https://hyperframes.studio) a partir de capturas reales de la app con los datos de ejemplo (`AI_PROVIDERS=fixtures`). `video-poster.jpg` es un fotograma del propio vídeo con el botón de reproducir. Si cambia la interfaz de forma visible, vuelve a grabarlo con las capturas nuevas.
