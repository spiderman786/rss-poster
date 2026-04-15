// src/scheduler.js — per-page cron scheduling
const cron = require('node-cron');
const db = require('./db');
const { runForPage } = require('./poster');

const activeJobs = new Map();

function frequencyToCron(freq) {
  // freq: '1h', '2h', '3h', '6h', '12h', '30m'
  if (freq === '30m') return '*/30 * * * *';
  const hours = parseInt(freq);
  if (!isNaN(hours)) return `0 */${hours} * * *`;
  return '0 */2 * * *'; // default 2h
}

function startScheduler() {
  // Reset daily counts at midnight
  cron.schedule('0 0 * * *', () => {
    db.set(data => {
      data.pages.forEach(p => { p.posts_today = 0; });
      return data;
    });
    console.log('[Scheduler] Daily counters reset');
  });

  refreshJobs();
  console.log('[Scheduler] Started');
}

function refreshJobs() {
  const data = db.get();

  // Stop jobs for removed/paused pages
  for (const [pageId, job] of activeJobs.entries()) {
    const page = data.pages.find(p => p.id === pageId);
    if (!page || !page.active) {
      job.stop();
      activeJobs.delete(pageId);
      console.log(`[Scheduler] Stopped job for page ${pageId}`);
    }
  }

  // Start jobs for new active pages
  for (const page of data.pages.filter(p => p.active)) {
    if (!activeJobs.has(page.id)) {
      const cronExpr = frequencyToCron(page.frequency || '2h');
      const job = cron.schedule(cronExpr, async () => {
        console.log(`[Scheduler] Triggered for page: ${page.name}`);
        // Reload page from db to get latest config
        const fresh = db.get().pages.find(p => p.id === page.id);
        if (fresh && fresh.active) await runForPage(fresh);
      });
      activeJobs.set(page.id, job);
      console.log(`[Scheduler] Started job for "${page.name}" (${page.frequency || '2h'} → ${cronExpr})`);
    }
  }
}

function stopAll() {
  for (const job of activeJobs.values()) job.stop();
  activeJobs.clear();
}

module.exports = { startScheduler, refreshJobs, stopAll };
