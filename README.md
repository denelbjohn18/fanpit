# fanPit

A public festival map and 360° crowd built from fan-submitted Spotify Wrapped 2026 artist cards. Visit [fanPit](https://fanpit-festival.vercel.app/) to explore the grounds without submitting a card. Join an artist stage with a display name and an artist card, then share the link to compare with friends.

## Run locally

Use Node.js 22.13 or newer.

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm run dev
```

Open <http://127.0.0.1:8787/>. The dev command builds the React app, generates the self-hosted OCR assets, applies the SQLite migrations to local D1, and starts Wrangler. Changes to the Worker reload automatically. Run `npm run build` again after changing frontend files.

```sh
npm run check
npm test
npm run build
```

## Stage music

The compact [Spotify Embed](https://developer.spotify.com/documentation/embeds) uses public tracks and artist links without developer credentials. A stage uses its selected track or its stored Spotify artist link. Other stages offer a Spotify search link.

Entering from a stage on the map or lineup asks the Embed to start when ready. Visitors can use Spotify's Play button when the browser blocks autoplay or when they open a direct link. Spotify determines whether the player can stream the full track or a preview. Playback stops when visitors leave the stage.

## Performer portraits

To run background portrait processing alongside local Wrangler, start `npm run portraits` in one terminal and run `npm run dev -- --var PORTRAIT_PROCESSOR_URL:http://127.0.0.1:8798` in a second. The first job downloads and verifies its pinned model files. Set `PORTRAIT_MODEL_DIR` on the processor to override their default temporary cache location.

The crowd opens with an illustrated singer. The first stage visit looks up a Wikidata identity and checks the license on the associated Wikimedia Commons photo. A verified artist shares one cached head image across stage aliases. The stage credits the resulting crop. Failed generation waits at least an hour before a new visit can retry. Missing, unusable or ambiguous results wait seven days.

The Node processor uses the MIT-licensed [YuNet detector](https://github.com/opencv/opencv_zoo/tree/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet) and an Apache-2.0 ONNX conversion of [Google's MediaPipe selfie segmenter](https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX/tree/6db8421a7150ac20558f2c24675078eb3a1a04d0). The Vercel API runs the same processor in the background. Apply the portrait migration before deploying.

## Deploy to Vercel

The production API uses the same SQLite schema through Turso. Connect distinct Turso databases to the project's Preview and Production environments. The integration supplies `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to the Vercel function.

```sh
vercel link
vercel env run -e preview -- node worker/migrate-turso.mjs
vercel deploy --target preview
vercel env run -e production -- node worker/migrate-turso.mjs
vercel deploy --prod
```

The migration command tracks applied migrations. Run it again before deploying a release with schema changes. `worker/moderation.sql` has queries to review reports and hide a specific public entry.

## How cards work

OCR runs in the browser. Submitters review the artist, top-fan percentage, and global rank before publishing. Screenshots stay on the device. Public cards contain the chosen display name and confirmed stats. The browser session owns the card's edit and remove actions. The labels distinguish fan submissions from Spotify rankings. The crowd uses percentage for distance and exact rank for head-to-head comparisons where both cards show one.
