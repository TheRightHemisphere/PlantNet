# Ordered Backlog

## 1. Workspace foundation

Set up the pnpm workspace, strict TypeScript configuration, Vite React shell, root scripts, lint/test configuration, and CI.

**Gate:** A clean checkout installs and `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.

## 5. PWA shell and local history

Implement the installable app shell, offline page, Workbox caching, and IndexedDB history with deletion.

**Checkpoint:** Add and verify 192×192 and 512×512 PNG PWA icons, then test installability and app-shell reload while offline. The current manifest has only an SVG icon and does not establish Android installability.
