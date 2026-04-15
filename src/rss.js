// src/rss.js — RSS feed fetcher + duplicate filter
const Parser = require('rss-parser');
const crypto = require('crypto');
const db = require('./db');

const parser = new Parser({
  timeout: 10000,
  headers: { 'User-Agent': 'RSSAutoPoster/1.0' }
});

function hashTitle(title) {
  return crypto.createHash('md5').update(title.toLowerCase().trim()).digest('hex');
}

function isDuplicate(title) {
  const data = db.get();
  if (!data.settings.features.duplicate_filter) return false;
  const hash = hashTitle(title);
  return data.posted_hashes.includes(hash);
}

function markPosted(title) {
  db.set(data => {
    const hash = hashTitle(title);
    if (!data.posted_hashes.includes(hash)) {
      data.posted_hashes.push(hash);
      // keep last 5000 hashes
      if (data.posted_hashes.length > 5000) {
        data.posted_hashes = data.posted_hashes.slice(-5000);
      }
    }
    return data;
  });
}

function isBlacklisted(title) {
  const data = db.get();
  const blacklist = data.settings.keyword_blacklist || [];
  const lower = title.toLowerCase();
  return blacklist.some(kw => lower.includes(kw.toLowerCase()));
}

async function fetchFeed(url) {
  try {
    const feed = await parser.parseURL(url);
    return feed.items.map(item => ({
      title: item.title || '',
      link: item.link || '',
      pubDate: item.pubDate || item.isoDate || '',
      source: feed.title || url
    }));
  } catch (e) {
    console.error(`RSS fetch error for ${url}:`, e.message);
    return [];
  }
}

async function getLatestForPage(page) {
  const feeds = page.rss_feeds || [];
  const allItems = [];

  for (const feedUrl of feeds) {
    const items = await fetchFeed(feedUrl);
    allItems.push(...items);
  }

  // Sort by date, newest first
  allItems.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

  // Filter duplicates and blacklisted
  const filtered = allItems.filter(item => {
    if (!item.title) return false;
    if (isDuplicate(item.title)) return false;
    if (isBlacklisted(item.title)) return false;
    return true;
  });

  return filtered[0] || null;
}

module.exports = { fetchFeed, getLatestForPage, markPosted, isDuplicate };
