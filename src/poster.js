// src/poster.js — Core automation: fetch RSS → generate image → write caption → post to FB
const db = require('./db');
const rss = require('./rss');
const { generateImage, cleanupImage } = require('./imageGen');
const { generateCaption } = require('./caption');
const { postToPage } = require('./facebook');

async function runForPage(page) {
  if (!page.active) return;
  if (!page.page_token) { console.log(`[${page.name}] No page token — skipping`); return; }

  console.log(`\n[${page.name}] Starting automation run...`);
  db.logActivity('INFO', `[${page.name}] Checking RSS feeds...`);

  // 1. Fetch latest unposted headline
  const item = await rss.getLatestForPage(page);
  if (!item) {
    console.log(`[${page.name}] No new items found`);
    return;
  }

  console.log(`[${page.name}] Headline: ${item.title}`);
  db.logActivity('INFO', `[${page.name}] Processing: "${item.title}"`);

  let imagePath = null;
  try {
    // 2. Generate image
    console.log(`[${page.name}] Generating image via ${page.image_api || 'falai'}...`);
    db.logActivity('IMAGE', `[${page.name}] Generating image — "${item.title}"`);
    imagePath = await generateImage(item.title, page);
    console.log(`[${page.name}] Image ready: ${imagePath}`);

    // 3. Generate captions (one per language)
    const languages = page.languages || ['en'];

    for (const lang of languages) {
      console.log(`[${page.name}] Writing caption (${lang})...`);
      const caption = await generateCaption(item.title, lang, page);

      // 4. Post to Facebook
      console.log(`[${page.name}] Posting to Facebook (${lang})...`);
      await postToPage(page.page_id, page.page_token, imagePath, caption);

      console.log(`[${page.name}] ✓ Posted (${lang})`);
      db.logActivity('SUCCESS', `[${page.name}] Posted "${item.title.slice(0, 60)}..." (${lang.toUpperCase()})`);

      // Small delay between language posts
      if (languages.indexOf(lang) < languages.length - 1) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }

    // 5. Mark as posted
    rss.markPosted(item.title);

    // 6. Update page stats
    db.set(data => {
      const p = data.pages.find(pg => pg.id === page.id);
      if (p) {
        p.posts_today = (p.posts_today || 0) + 1;
        p.posts_total = (p.posts_total || 0) + 1;
        p.last_posted = new Date().toISOString();
      }
      return data;
    });

  } catch (err) {
    console.error(`[${page.name}] Error:`, err.message);
    db.logActivity('ERROR', `[${page.name}] Failed: ${err.message}`);

    db.set(data => {
      const p = data.pages.find(pg => pg.id === page.id);
      if (p) p.failed_total = (p.failed_total || 0) + 1;
      return data;
    });
  } finally {
    if (imagePath) cleanupImage(imagePath);
  }
}

async function runAll() {
  const data = db.get();
  const activePages = data.pages.filter(p => p.active);
  console.log(`\n=== Running automation for ${activePages.length} active pages ===`);
  for (const page of activePages) {
    await runForPage(page);
    await new Promise(r => setTimeout(r, 2000));
  }
}

module.exports = { runForPage, runAll };
