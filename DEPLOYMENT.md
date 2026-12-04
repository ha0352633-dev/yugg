# Deployment checklist

1. Create a managed PostgreSQL database with automated backups.
2. Deploy the Node server to a Node-compatible host with persistent environment variables.
3. Set `DATABASE_URL`, a long random `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CLIENT_ORIGIN`, and `PGSSL` if required.
4. Build the frontend (`npm run build --prefix client`) and deploy the server with the `client/dist` folder included. The server serves this folder.
5. Add HTTPS and a custom domain.
6. Test registration, report creation, a second user confirming the report, admin status changes, and live updates in two separate browsers.
7. Configure database backups, uptime monitoring, logs, and abuse reporting.

Do not launch publicly until the privacy policy, terms, moderation process, contact channel, and emergency-service disclaimer are ready. Public users must not be encouraged to rely on NABD for urgent safety decisions.
