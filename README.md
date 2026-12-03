# Star Wars Galactic Cartography Hub

An interactive Star Wars galaxy map with a PostgreSQL-backed data layer: a zoomable, pannable map with planet markers, sector overlays, hyperspace lanes, fleets, warzone theatres, an editor sidebar and a hyperspace travel-time calculator. Live at [galaxymap.space](https://galaxymap.space).

## Architecture

- **Frontend:** React + TypeScript, Vite, Tailwind CSS, react-zoom-pan-pinch
- **Backend:** Express 5 + TypeScript (single process serves the API and the built client)
- **Database:** PostgreSQL via Drizzle ORM and node-postgres (Neon in production, a local container in development)
- **Styling:** Orbitron/Rajdhani sci-fi fonts, dark theme with cyan accent

### Key files

| Path | Purpose |
|---|---|
| `shared/schema.ts` | Drizzle schema and insert schemas (used for request validation) |
| `server/index.ts` | Express setup: sessions, logging, graceful shutdown |
| `server/routes.ts` | REST API, permissions and validation |
| `server/cache.ts` | In-memory cache for the public list endpoints, cleared on every write |
| `server/uploads.ts` | Editor image uploads (converted to WebP, stored in `uploads/`) |
| `server/storage.ts` | Database access layer |
| `client/src/lib/MapProvider.tsx` | Client state and API sync (debounced writes) |
| `client/src/components/GalaxyMap.tsx` | The interactive map |
| `client/src/components/Sidebar.tsx` | Detail and edit sidebar |
| `client/src/components/TopBar.tsx` | Search, filters, travel calculator, login and admin panel |

## Development

Requirements: Node.js 24, Podman (or Docker) and ImageMagick (`convert`, used for image conversion).

1. Start a local PostgreSQL 18 database:
   ```sh
   podman run -d --name galaxymap-db -e POSTGRES_USER=galaxymap -e POSTGRES_PASSWORD=<password> \
     -e POSTGRES_DB=galaxymap -p 127.0.0.1:5432:5432 -v galaxymap-pgdata:/var/lib/postgresql \
     docker.io/library/postgres:18
   ```
   After a reboot: `podman start galaxymap-db`.
2. Load data from a backup (`pg_dump -Fc` format):
   ```sh
   pg_restore --no-owner --no-acl -h 127.0.0.1 -U galaxymap -d galaxymap <backup>.dump
   ```
3. Create `.env` (never committed):
   ```sh
   DATABASE_URL="postgresql://galaxymap:<password>@127.0.0.1:5432/galaxymap"
   SESSION_SECRET=<random string, e.g. openssl rand -hex 32>
   ```
4. Install and run:
   ```sh
   npm install
   set -a; . ./.env; set +a
   npm run dev          # http://localhost:5000
   ```

Other commands: `npm test` (node:test suites), `npm run check` (type check), `npm run build`.

On first start with an empty database the server creates the default factions and an `admin` user with password `admin123`. Change it immediately.

## Production

The live server runs the app in Docker behind nginx (HTTPS), with the database on Neon.

- Deploy: push to `main`, then on the server run `/root/galaxy-map/update.sh`. It fast-forwards the checkout, rebuilds the image, restarts the container and prunes old images.
- `docker-compose.yml` binds the app to `127.0.0.1:5000` (nginx proxies to it), rotates logs, and mounts `./uploads` for editor uploads.
- The server's `.env` needs `DATABASE_URL` (or `CUSTOM_DATABASE_URL`) and `SESSION_SECRET`. The app refuses to start in production without a session secret.
- nginx must send `X-Forwarded-For` / `X-Forwarded-Proto` (login rate limiting and secure cookies rely on them) and allow request bodies of at least 15 MB (overlay uploads).

## Images

- `client/public/images/` holds the self-hosted marker and planet images (WebP, markers capped at 512 px). Files are named by content hash, so identical images share one file.
- Editors can upload marker and planet images from the sidebar; uploads are converted to WebP and stored in `uploads/` (outside git and outside the Docker image, so they survive deploys). Include this folder in backups.
- `script/localize-images.ts` with `script/image-map.json` moved the database from external image URLs to the self-hosted copies. It is a dry run unless given `--apply`, and only changes fields that still hold their original value.

## API

All endpoints are under `/api`. Writes require a logged-in session with the matching permission.

- `GET /planets` (list without descriptions), `GET /planets/:id` (full planet), `POST /planets`, `PATCH/DELETE /planets/:id`
- `GET/POST /sectors`, `PATCH/DELETE /sectors/:id`
- `GET/POST /lanes`, `PATCH/DELETE /lanes/:id`
- `GET/POST /fleets`, `PATCH/DELETE /fleets/:id`
- `GET/POST /factions`, `PATCH/DELETE /factions/:id`
- `GET/POST /overlays`, `PATCH/DELETE /overlays/:id`
- `POST /uploads` (editor image upload)
- `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password` (rate limited)
- `GET/POST /admin/users`, `PATCH/DELETE /admin/users/:id` (admin session only)

## Map configuration

- Canvas 5000×5000 px representing 120,000 light years; the galaxy image fits the canvas 1:1
- Zoom 0.15× to 10×, 6000×6000 total canvas with 500 px padding
- The galaxy image fades at the edges via a radial gradient mask over a tiled starfield

## Features

- Planet markers (circle or custom image), capital and power-base planets with crown icons
- Sector polygons (colour-coded, draggable vertices), contested sectors with striped fills
- Pencil tool for sector borders and freehand hyperlane paths
- Hyperspace lanes (Major/Minor/Dangerous) and a Dijkstra-based travel calculator
- Fleet markers with custom images and capital-ship designation
- Warzone theatres with system layouts, objectives and forces
- Settlements per planet with administration, defence and infrastructure ratings
- Map overlays (e.g. region reference) for accurate planet placement
- Planet position locking, sector overlap handling (erase overlap or mark contested), automatic faction assignment from sectors
- User accounts with per-area permissions, an admin panel for user management and self-service password changes

## Factions

Built-in: Galactic Republic, Empire, Hutt Cartel, Chiss Ascendancy, Independent. Admins can add and remove custom factions; the built-in ones are protected.
