require('dotenv').config();
const { connectDB } = require('./src/config/db');
const { createApp } = require('./src/app');
const { seedDatabase } = require('./src/scripts/seed');

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDB();

    // Ensure initial Super Admin, sample employees, and office settings exist on first boot
    await seedDatabase({ closeConnection: false });

    const app = createApp();
    app.listen(PORT, () => {
      console.log(`[Server] Employee Task Management System running at http://localhost:${PORT}`);
      console.log(`[Server] API base URL: http://localhost:${PORT}/api/v1`);
    });
  } catch (err) {
    console.error('[Server] Startup error:', err.message);
    process.exit(1);
  }
}

start();
