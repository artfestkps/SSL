SSL 11 LEAGUE PORTAL

Run locally: npm ci, then npm start. If DATABASE_URL is not configured,
the application stores its data in local data.json. Keep that file private;
it contains admin and manager keys and must never be uploaded to GitHub.

See DEPLOYMENT.md and supabase-setup.sql for persistent database setup.
The first database connection starts with the local state available on
that instance; it does not automatically import a previous Render instance.

The application still requires testing with a real Supabase project and
multiple users before running an actual auction.
