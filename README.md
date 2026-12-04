# NABD | نبض

A real, internet-connected MVP for community service reports in Iraq. The application uses a PostgreSQL database, a Node.js/Express API, Socket.IO live updates, and OpenStreetMap tiles. It does **not** pretend to know official electricity/water/telecom status: reports are user-submitted and clearly labeled by verification state.

## What works

- User registration and login (bcrypt password hashing + JWT).
- Create reports with Iraqi governorate, area, category, description and map coordinates.
- Select a point by clicking the map or use browser GPS after explicit permission.
- Reports are persisted in PostgreSQL and visible to other users.
- Live report creation/status updates through Socket.IO.
- Community confirmation; three distinct signed-in users move a pending report to community-verified.
- Admin can change a report to verified, resolved or rejected.
- Live statistics and filters.
- Responsive Arabic RTL UI.
- Rate limits and server-side input validation.

## Requirements

- Node.js 20+
- PostgreSQL 14+
- Internet access for OpenStreetMap map tiles and Google Fonts (the app itself runs locally too, but the map/font assets need internet).

## Run locally

1. Create a PostgreSQL database named `nabd`.
2. Copy `server/.env.example` to `server/.env` and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
3. From the project root:

   ```bash
   npm install
   npm install --prefix server
   npm install --prefix client
   npm install --save-dev concurrently
   npm run dev
   ```

4. Open `http://localhost:5173`.

The API runs at `http://localhost:4000`. The server creates its tables and the initial admin account on first start.

## Production build

```bash
npm install
npm install --prefix server
npm install --prefix client
npm run build
npm start
```

Set `CLIENT_ORIGIN` to your deployed site origin and `DATABASE_URL` to a managed PostgreSQL database. If your provider requires PostgreSQL SSL, set `PGSSL=true`. The server serves the built React app and API from the same origin by default.

## Admin account

Set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` in the server environment **before the first launch**. The initial admin is created if the email does not exist. Do not publish these values or commit `.env`.

## Important data and safety notes

- A report is a community observation, not an official government confirmation.
- The app does not have direct live feeds from Iraqi electricity, water, road or telecom authorities. Such feeds require formal data access/API agreements or trusted published sources. Do not describe community reports as official service status.
- The map uses OpenStreetMap's public tile service; follow its usage policy before a high-traffic production launch. A commercial tile provider may be needed at scale.
- GPS is requested only when the user presses the location button. Coordinates are shown to the user before submitting.
- Public report descriptions should not contain phone numbers, private names, identity numbers or sensitive personal information. Add moderation and abuse-report workflows before a broad public launch.
- For production, add email verification, password reset, account deletion/export, audit logs, moderation queues, image scanning, backup/restore, monitoring, and a formal privacy policy/terms.

## API overview

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/me` (JWT)
- `GET /api/reports`
- `POST /api/reports` (JWT)
- `POST /api/reports/:id/confirm` (JWT)
- `PATCH /api/reports/:id/status` (admin JWT)
- `GET /api/stats`
