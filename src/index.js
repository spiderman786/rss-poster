// src/index.js — Main entry point
require('dotenv').config();
const express = require('express');
const path = require('path');
const db = require('./db');
const routes = require('./routes');
const { startScheduler } = require('./scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// API routes
app.use('/api', routes);

// Serve dashboard for all other routes (SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 RSS AutoPoster running at http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
  console.log(`🔗 API: http://localhost:${PORT}/api\n`);

  // Init DB
  const data = db.get();
  console.log(`📁 DB loaded — ${data.pages.length} pages, ${data.fb_accounts.length} FB accounts`);

  // Start scheduler
  startScheduler();
  console.log('⏰ Scheduler started\n');
});
