# SSL portal deployment

## Database

The app can persist all season data in a single PostgreSQL JSONB row. Team, player, bid, match, photo, and private link data are stored there. Photos currently count against database space; they are not in a Supabase Storage bucket. Treat database access as sensitive.

1. Run the supplied supabase-setup.sql in the target Supabase project's SQL Editor. It creates the table and blocks access through the public and authenticated data API roles.
2. Obtain the Supabase session-pooler PostgreSQL connection string (IPv4-compatible) and add the database password; URL-encode reserved characters in the password.
3. In Render, add DATABASE_URL as a secret environment variable with that string. Set build command npm ci and start command npm start. Keep ADMIN_KEY set for the initial database setup. Deploy.
4. Verify the admin Dashboard shows 'Storage: connected'; make a test change, restart Render, and check the change remains.

The first successful connection initializes the database if it has no existing row, using the app's local state at that moment. On a fresh Render deploy that will normally be the supplied starter roster. It does not copy test data from a prior ephemeral instance. Once initialized the database row is never replaced by startup seeding. The admin key is saved in the database on first initialization; changing ADMIN_KEY later alone does not rotate it.

Until DATABASE_URL is set, the service uses local data.json and Render may erase it. If DATABASE_URL is set but unavailable or schema missing, the service fails to start rather than silently using temporary storage. Use a single app instance: live update notifications are currently in-process.

PostgreSQL uses row-level transactions to serialize auction changes. A real multi-device and Supabase integration test, recovery plan and backup procedure remain necessary before a real auction.

## Live video

Create a LiveKit Cloud project. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in Render. Keep these and DATABASE_URL out of GitHub. Camera and microphone need HTTPS and permission. Two broadcasters can use the two slots; both keep the live tab open. Test on actual phones. Supabase does not provide the video transmission.
