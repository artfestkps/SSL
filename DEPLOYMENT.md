# SSL 11 portal: deployment status

This is a prototype, not yet ready for a real online auction. The server stores auction state, private access links and uploaded images together in a local data.json file. Most free app hosts erase local files on restart or deployment. Before using it online for real data, add durable database and image storage, secure authentication and concurrency testing. GitHub Pages cannot run the Node server.

Never commit data.json: it contains the admin and manager access keys. The included .gitignore excludes it.

To run locally, install Node.js and run npm start. Open the admin URL printed in the terminal. A new installation automatically populates the supplied teams and players. The setup script refuses to overwrite existing data.

Images selected in the application are currently stored in data.json, and are limited to 500 KB each. This is for local testing; replace this implementation with persistent object storage before online use.

For a future deployment, Render can run the Node service and a database/storage provider such as Supabase can persist the data and images. This integration has not been implemented yet. Do not expose the current private links or data file publicly.

## Live video setup

The two live match slots use LiveKit, a separate live video service. Create a LiveKit Cloud project and obtain its project WebSocket URL, API key and API secret. In the Render web service's Environment section, set LIVEKIT_URL (the wss:// project URL), LIVEKIT_API_KEY and LIVEKIT_API_SECRET. Keep the secret in Render, never in GitHub or client code. Set the Render build command to npm ci and the start command to npm start, then redeploy. This redeploy may erase current local test data.

Admins can open camera and microphone, enter a match name, choose a slot and go live. Spectators can select a live slot to watch. Each broadcaster uses a separate phone or browser; the current app uses a shared admin key, not separate admin accounts. Both must keep the Live & Gallery tab open. Camera and microphone require HTTPS and user permission. Browsers, mobile data networks, quotas and connection quality should be tested with actual devices before a match. LiveKit is not configured automatically.

The current database and image storage remain local to the app and can be erased on Render restart. Configuring LiveKit does not connect Supabase or fix storage.
