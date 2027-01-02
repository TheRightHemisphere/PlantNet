# PlantNet

A camera-first plant observation app. Users can record a short plant video,
review locally sampled frames, and submit chosen images for real identification.

## Photo-to-result flow

- Camera access starts only after the user selects **Start camera**.
- A recording ends after at most 20 seconds; users may stop sooner.
- The browser samples one frame per second and prepares JPEG frames locally.
- Users can remove frames, exclude them, and label the visible plant part.
- Up to five reviewed frames are sent per identification, with an aggregate 8 MB
  image limit. A clip can produce 20 locally reviewable frames; the user chooses
  which five to submit.
- Still-image selection is available as a fallback. Images are decoded and
  re-encoded to JPEG locally to reduce dimensions and strip embedded metadata.
- The original video is never uploaded. Images are sent only after the user
  selects **Analyze selected frames**.
- Ranked candidates are normalized from Pl@ntNet's response. Scores are shown as
  provider ranking scores, not calibrated probabilities.

## Local development

Use Node.js 22.12 or newer and pnpm 9.15.0. Install dependencies:

```sh
pnpm install
```

Start the frontend in one terminal:

```sh
pnpm dev
```

Start the API and static-file server in a second terminal:

```sh
pnpm --filter @flora/web server:dev
```

The frontend proxies `/api` requests to `http://127.0.0.1:8787`. Camera capture
requires HTTPS or localhost and a browser that supports `getUserMedia`,
`MediaRecorder`, and local video decoding. If capture is unsupported or denied,
choose supported JPEG, PNG, or WebP photos.

## Server configuration

Set `PLANTNET_API_KEY` in the server process environment. Never put it in a
`VITE_*` variable, browser storage, source control, or chat. The account
allowance provided for this project is 500 requests per day; the server
conservatively enforces a persistent rolling 24-hour limit of 500 requests.
Each analysis request is counted before forwarding, including requests that time
out or fail upstream. The ledger stores timestamps only, not image data.
This server-side cap only tracks this app instance; the provider may count usage
from other clients against the same account allowance.

By default, the ledger is written to
`$HOME/.local/share/plant-identification-pwa/usage.json`. On a server, set
`PLANTNET_USAGE_FILE` to a persistent, writable path outside the repository.
The filesystem lock coordinates processes on one host that share this file.
Multiple hosts must share a lock-capable persistent filesystem or use one API
instance; do not run independent ledgers against one provider key.

For local development, allowed origins include localhost on ports 5173 and 8787.
For deployment, set `NODE_ENV=production`, `PUBLIC_ORIGIN` to the exact HTTPS
site origin, and `ALLOWED_ORIGINS` to the comma-separated set of approved
origins. Run the app behind a TLS-terminating reverse proxy, bind the Node
service to loopback, and keep the ledger path persistent and private.

Build the static client and run the server:

```sh
pnpm build
```

Set `PLANTNET_API_KEY`, `NODE_ENV=production`, `PUBLIC_ORIGIN`,
`ALLOWED_ORIGINS`, and `PLANTNET_USAGE_FILE` through the server's secret manager
or service environment, then start with:

```sh
pnpm --filter @flora/web server:start
```

## Privacy and limitations

- The API proxy validates method, origin, image type, image count, image size,
  and request timeout.
- The proxy never persists uploaded images or logs image contents, provider
  URLs, or the API key. The quota ledger contains request timestamps only.
- Provider HTTP 429 is terminal for that attempt; the client does not auto-retry.
- No result is presented when the provider response is malformed or unavailable.
- Plant identification can be wrong. Results do not establish edibility, safe
  handling, or medical suitability.
- The provider quota is account-level; use from another client may exhaust it
  before this server's local ledger reaches its cap.

Run quality checks with `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm build`, and `pnpm test:e2e`.
