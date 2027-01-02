# Ordered Backlog

## 1. Workspace foundation

Set up the pnpm workspace, strict TypeScript configuration, Vite React shell, root scripts, lint/test configuration, and CI.

**Gate:** A clean checkout installs and `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.

## 2. Video-first evidence capture

**Status:** Capture prototype implemented; provider submission is not connected.

Record up to 20 seconds after an explicit camera action, sample one frame per second on-device, support still-image fallback, and let users review, remove, include/exclude, and label each frame by plant part.

**Gate:** Verify camera denial and unsupported-browser recovery, stop/retake behavior, frame extraction across supported mobile browsers, and aggregate payload sizing. Confirm no video or image is uploaded before explicit submission.

## 3. Identification provider integration

**Status:** Pl@ntNet proxy implemented with user-reported 500 requests/day; server-side credential configuration is still required to run real provider analysis.

Use a real image-analysis provider behind the server proxy. Normalize ranked candidates and errors; never fabricate results. The active Pl@ntNet account reports 500 requests/day. The server enforces a persistent rolling 24-hour limit of 500 requests. The provider's current API terms, image constraints, retention policy, and account settings must still be reviewed before public deployment.

**Gate:** Server credential is configured outside source control. Tests cover request construction, normalization, quota exhaustion, timeout, missing configuration, malformed provider responses, payload validation, and origin allowlisting. Keep provider credentials server-side.

## 4. Self-hosted model evaluation

Evaluate a locally hosted plant-identification model for future use as an alternative or complement to the provider. Record license, provenance, species coverage, inference hardware, operational cost, and measured quality before implementation. Do not claim local inference until the selected model is deployed and validated.

## 5. PWA shell and local history

Implement the installable app shell, offline page, Workbox caching, and IndexedDB history with deletion.

**Checkpoint:** Add and verify 192×192 and 512×512 PNG PWA icons, then test installability and app-shell reload while offline. The current manifest has only an SVG icon and does not establish Android installability.
