# SSL 11 portal: deployment status

This is a prototype, not yet ready for a real online auction. The server stores auction state, private access links and uploaded images together in a local data.json file. Most free app hosts erase local files on restart or deployment. Before using it online for real data, add durable database and image storage, secure authentication and concurrency testing. GitHub Pages cannot run the Node server.

Never commit data.json: it contains the admin and manager access keys. The included .gitignore excludes it.

To run locally, install Node.js and run npm start. Open the admin URL printed in the terminal. A new installation automatically populates the supplied teams and players. The setup script refuses to overwrite existing data.

Images selected in the application are currently stored in data.json, and are limited to 500 KB each. This is for local testing; replace this implementation with persistent object storage before online use.

For a future deployment, Render can run the Node service and a database/storage provider such as Supabase can persist the data and images. This integration has not been implemented yet. Do not expose the current private links or data file publicly.
