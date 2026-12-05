// Vercel serverless entry point.
// Every /api/* request is routed here and handed to the existing Express app.
// The app's own routes (registered before the static fallback) do the rest.
const { app, ready } = require('../server.js');

module.exports = (req, res) => {
  return ready
    .then(() => app(req, res))
    .catch((error) => {
      console.error('MAHSR API init failed:', error);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Server initialisation failed' }));
    });
};
