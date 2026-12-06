# fanPit

fanPit is a fan-made music festival built from 2026 Spotify Wrapped artist cards. Your top artists get stages on a festival map, and your Wrapped stats give you a spot in each artist’s crowd.

[Explore fanPit](https://fanpit-festival.vercel.app/)

![The fanPit festival entrance with the 2026 Wrapped headline and grainy contour artwork](docs/screenshots/entrance.webp)

## Build your lineup

In **My Festival**, choose **Add a stage** and upload a screenshot of a Top Artist Trading Card. Check the artist and stats, then publish with a display name to open that artist’s stage. If artists share the same name, paste the Spotify artist link during review. Your map holds up to five artists. You can browse the public lineup in **All stages** without uploading a card.

![The festival map with five artist stages and the My Festival lineup open](docs/screenshots/map.webp)

## Find your spot

Open an artist’s stage to see their illustrated crowd. A Top 0.1% fan stands closer to the stage than a Top 5% fan. Select a fan in the crowd or open the rankings to see submitted stats, pin fans to compare, and share the stage with friends. Stages with a Spotify embed can also play music.

![An artist’s stage with fan markers in the crowd and a rankings panel](docs/screenshots/crowd.webp)

The lineup and crowd screenshots use example cards.

Your screenshot stays on your device. The display name, artist, and stats you confirm appear publicly. Use the browser you published from to edit or remove cards in **My Festival**, or delete your fanPit data in **Settings**.

## Run locally

Use Node.js 22.13 or newer.

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm run dev
```

The dev command builds the React app, prepares browser OCR, and applies the local D1 migrations. Re-run `npm run build` after changing frontend files. [Open the local app](http://127.0.0.1:8787/)

```sh
npm run check
npm test
npm run build
```

<details>
<summary>Deploy to Vercel</summary>

Connect separate Turso databases for Preview and Production. The Vercel API reads `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

```sh
vercel link
vercel env run -e preview -- node worker/migrate-turso.mjs
vercel deploy --target preview
vercel env run -e production -- node worker/migrate-turso.mjs
vercel deploy --prod
```

Run the migration command before deploying schema changes. To review reports or hide a card, see [the moderation queries](worker/moderation.sql).

</details>

<details>
<summary>Run the optional portrait processor</summary>

Run `npm run portraits` in one terminal and `npm run dev -- --var PORTRAIT_PROCESSOR_URL:http://127.0.0.1:8798` in another. The first portrait job downloads and verifies its model files. Set `PORTRAIT_MODEL_DIR` to change the model cache location.

Stages start with an illustrated performer. The processor tries to isolate a single artist’s head from a licensed Wikimedia Commons photo and credits the source. If it cannot isolate a usable head, the illustrated performer stays on stage. [YuNet face detector](https://github.com/opencv/opencv_zoo/tree/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet) · [MediaPipe selfie segmenter](https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX/tree/6db8421a7150ac20558f2c24675078eb3a1a04d0)

</details>
