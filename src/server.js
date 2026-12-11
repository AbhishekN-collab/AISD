const { initDb } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

const db = initDb();
const app = createApp({ db });

const server = app.listen(PORT, () => {
  console.log(`Talent Hub server running at http://localhost:${PORT}`);
});

module.exports = { app, server };
