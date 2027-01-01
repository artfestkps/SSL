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

## Pool tournament

Deploy the Node service against the existing season database. Confirm storage is connected before entering results. From Tournament data → Dashboard, review the eight squad assignments against the poster and generate the fixtures once. The draw is locked after confirmation. Old league matches and events remain under Fixtures → League archive. The setup preserves manager links and team IDs.

Each club plays three matches. Open a fixture to enter kickoff and venue or use Match centre to select a match. Start the clock, select a team and player, then add a goal. Enter an assist separately. Stop and resume exclude the stoppage. Reset clears only the timer. Undo removes the most recent live event. Manual score changes do not create or remove player events.

Finish each match to award points (3/1/0). Equal points are ranked by goal difference. After all six matches in a pool finish, use Tournament data → Stats to assign each tied team a place and save the decision. Reopening or correcting a pool result clears that pool’s decisions. After all 12 pool results and any qualifying ties are settled, the semi-finals are A1 vs B2 and A2 vs B1. For drawn knockout matches select a shootout winner before finishing. Corrections that would replace a participant in a started knockout are blocked.

Run `node competition.test.js` to verify the draw, scoring, clock and qualification rules.

## Kickoffs and late squad additions

Existing and new fixtures show local kickoff times from 6:00 PM in 15-minute intervals through 9:30 PM. Saving a new order updates the automatic slots. A date and time set in Match centre overrides that match's automatic time. Clear the override to return to the automatic slot. Start the live clock manually.

If the Auction area is hidden, turn on Settings → Views → Admin → Auction. In Auction → Players or Auction → Auction, use Assign directly to a team. Select an available player or enter a new name and choose the team. Direct assignment costs nothing. Confirming an extra player on a full squad leaves the normal bid and draw limits unchanged.
