// src/routes.js — REST API routes for the dashboard
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();
const db = require('./db');
const fb = require('./facebook');
const { runForPage, runAll } = require('./poster');
const { refreshJobs } = require('./scheduler');

// ─── SETTINGS ─────────────────────────────────────────────────
router.get('/settings', (req, res) => {
  const data = db.get();
  // Never expose raw secret
  const s = { ...data.settings };
  if (s.fb_app_secret) s.fb_app_secret = '●●●●●●●●●●●●●';
  res.json(s);
});

router.post('/settings', async (req, res) => {
  try {
    db.set(data => { data.settings = { ...data.settings, ...req.body }; return data; });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/settings/verify-byoc', async (req, res) => {
  try {
    const { app_id, app_secret } = req.body;
    const valid = await fb.verifyAppCredentials(app_id, app_secret);
    if (valid) {
      db.set(data => {
        data.settings.fb_app_id = app_id;
        data.settings.fb_app_secret = app_secret;
        return data;
      });
      db.logActivity('SUCCESS', 'App credentials verified');
    }
    res.json({ verified: valid });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── FB OAUTH ─────────────────────────────────────────────────
router.get('/auth/facebook', (req, res) => {
  const data = db.get();
  const appId = data.settings.fb_app_id || process.env.FB_APP_ID;
  const redirectUri = `${req.protocol}://${req.get('host')}/api/auth/facebook/callback`;
  const url = fb.getOAuthUrl(appId, redirectUri);
  res.json({ url });
});

router.get('/auth/facebook/callback', async (req, res) => {
  try {
    const { code } = req.query;
    const redirectUri = `${req.protocol}://${req.get('host')}/api/auth/facebook/callback`;

    // 1. Exchange code → long-lived user token
    const userToken = await fb.exchangeCodeForToken(code, redirectUri);

    // 2. Fetch full profile (name, email, picture)
    const profile = await fb.getUserProfile(userToken);

    // 3. Auto-fetch all managed pages with their own tokens
    const managedPages = await fb.fetchUserPages(userToken);

    const accountId = uuidv4();

    db.set(data => {
      const existingIdx = data.fb_accounts.findIndex(a => a.fb_id === profile.id);
      const accountData = {
        id: existingIdx >= 0 ? data.fb_accounts[existingIdx].id : accountId,
        fb_id: profile.id,
        name: profile.name,
        email: profile.email || '',
        user_token: userToken,
        connected_at: new Date().toISOString(),
        picture: profile.picture?.data?.url || '',
        managed_pages: managedPages.map(p => ({
          page_id: p.id,
          name: p.name,
          category: p.category || '',
          fan_count: p.fan_count || 0,
          page_token: p.access_token,
          picture: p.picture?.data?.url || ''
        }))
      };

      if (existingIdx >= 0) {
        data.fb_accounts[existingIdx] = accountData;
      } else {
        data.fb_accounts.push(accountData);
      }
      return data;
    });

    db.logActivity('SUCCESS', `FB Account connected: ${profile.name} — ${managedPages.length} pages fetched automatically`);
    res.redirect('/?connected=1&pages=' + managedPages.length);
  } catch (e) {
    console.error('OAuth callback error:', e.message);
    res.redirect('/?fb_error=' + encodeURIComponent(e.message));
  }
});

// ─── FB ACCOUNTS ──────────────────────────────────────────────
router.get('/fb-accounts', (req, res) => {
  const data = db.get();
  // Never expose raw user tokens to frontend
  const safe = data.fb_accounts.map(a => ({
    ...a,
    user_token: undefined,
    // managed_pages tokens also stripped
    managed_pages: (a.managed_pages || []).map(p => ({ ...p, page_token: undefined }))
  }));
  res.json(safe);
});

router.delete('/fb-accounts/:id', (req, res) => {
  db.set(data => {
    data.fb_accounts = data.fb_accounts.filter(a => a.id !== req.params.id);
    return data;
  });
  res.json({ ok: true });
});

// Returns cached managed pages (fetched at OAuth time) — no extra API call needed
router.get('/fb-accounts/:id/pages', (req, res) => {
  const data = db.get();
  const account = data.fb_accounts.find(a => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found' });
  const pages = (account.managed_pages || []).map(p => ({ ...p, page_token: undefined }));
  res.json(pages);
});

// Re-fetch pages from FB API (refresh button)
router.post('/fb-accounts/:id/refresh', async (req, res) => {
  try {
    const data = db.get();
    const account = data.fb_accounts.find(a => a.id === req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    const [profile, managedPages] = await Promise.all([
      fb.getUserProfile(account.user_token),
      fb.fetchUserPages(account.user_token)
    ]);

    db.set(d => {
      const acc = d.fb_accounts.find(a => a.id === req.params.id);
      if (acc) {
        acc.name = profile.name;
        acc.email = profile.email || acc.email;
        acc.picture = profile.picture?.data?.url || acc.picture;
        acc.managed_pages = managedPages.map(p => ({
          page_id: p.id,
          name: p.name,
          category: p.category || '',
          fan_count: p.fan_count || 0,
          page_token: p.access_token,
          picture: p.picture?.data?.url || ''
        }));
      }
      return d;
    });

    db.logActivity('INFO', `Refreshed profile & pages for ${profile.name} — ${managedPages.length} pages`);
    res.json({ ok: true, pages: managedPages.length, name: profile.name });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── PAGES ────────────────────────────────────────────────────
router.get('/pages', (req, res) => {
  res.json(db.get().pages);
});

router.post('/pages', (req, res) => {
  const page = {
    id: uuidv4(),
    name: req.body.name || 'New Page',
    page_id: req.body.page_id,
    page_token: req.body.page_token,
    fb_account_id: req.body.fb_account_id,
    niche: req.body.niche || 'General',
    rss_feeds: req.body.rss_feeds || [],
    frequency: req.body.frequency || '2h',
    image_api: req.body.image_api || 'falai',
    image_style_prefix: req.body.image_style_prefix || '',
    languages: req.body.languages || ['en'],
    active: true,
    added_at: new Date().toISOString(),
    posts_today: 0,
    posts_total: 0,
    failed_total: 0
  };
  db.set(data => { data.pages.push(page); return data; });
  db.logActivity('INFO', `Page added: ${page.name}`);
  refreshJobs();
  res.json(page);
});

router.post('/pages/bulk', async (req, res) => {
  // Bulk add pages — page_token is looked up from the stored managed_pages (fetched at OAuth time)
  const items = req.body.pages || [];
  const added = [];
  db.set(data => {
    for (const item of items) {
      const existing = data.pages.find(p => p.page_id === item.page_id);
      if (!existing) {
        // Look up the stored page token from the FB account's managed_pages
        const account = data.fb_accounts.find(a => a.id === item.fb_account_id);
        const storedPage = (account?.managed_pages || []).find(p => p.page_id === item.page_id);
        const page = {
          id: uuidv4(),
          name: item.name || storedPage?.name || 'Page',
          page_id: item.page_id,
          page_token: storedPage?.page_token || item.page_token || '',
          fb_account_id: item.fb_account_id,
          niche: item.niche || 'General',
          rss_feeds: item.rss_feeds || [],
          frequency: item.frequency || '2h',
          image_api: item.image_api || 'falai',
          image_style_prefix: item.image_style_prefix || '',
          languages: item.languages || ['en'],
          fan_count: storedPage?.fan_count || 0,
          page_picture: storedPage?.picture || '',
          active: false,
          added_at: new Date().toISOString(),
          posts_today: 0,
          posts_total: 0,
          failed_total: 0
        };
        data.pages.push(page);
        added.push(page);
      }
    }
    return data;
  });
  db.logActivity('INFO', `Bulk added ${added.length} page automation(s) via fetch`);
  refreshJobs();
  res.json({ added: added.length, pages: added });
});

router.patch('/pages/:id', (req, res) => {
  db.set(data => {
    const p = data.pages.find(p => p.id === req.params.id);
    if (p) Object.assign(p, req.body);
    return data;
  });
  refreshJobs();
  res.json({ ok: true });
});

router.delete('/pages/:id', (req, res) => {
  db.set(data => {
    data.pages = data.pages.filter(p => p.id !== req.params.id);
    return data;
  });
  refreshJobs();
  res.json({ ok: true });
});

// ─── MANUAL TRIGGER ───────────────────────────────────────────
router.post('/pages/:id/run', async (req, res) => {
  const data = db.get();
  const page = data.pages.find(p => p.id === req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  res.json({ ok: true, message: 'Running...' });
  runForPage(page).catch(console.error); // run async
});

router.post('/run-all', async (req, res) => {
  res.json({ ok: true, message: 'Running all pages...' });
  runAll().catch(console.error);
});

// ─── STATS & ACTIVITY ─────────────────────────────────────────
router.get('/stats', (req, res) => {
  const data = db.get();
  const postsToday = data.pages.reduce((s, p) => s + (p.posts_today || 0), 0);
  const totalPages = data.pages.length;
  const activePages = data.pages.filter(p => p.active).length;
  const fbAccounts = data.fb_accounts.length;
  res.json({ postsToday, totalPages, activePages, fbAccounts });
});

router.get('/activity', (req, res) => {
  const data = db.get();
  res.json(data.activity_log.slice(0, 50));
});

module.exports = router;
