// src/db.js — simple JSON file-based database
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../data/db.json');

const defaultDB = {
  settings: {
    fb_app_id: '',
    fb_app_secret: '',
    image_api: 'falai',
    caption_ai: 'claude',
    caption_template: 'Write a viral, engaging Facebook caption for this news: {headline}. Keep it under 3 sentences. Add 3 relevant hashtags.',
    languages: ['en'],
    features: {
      text_overlay: true,
      duplicate_filter: true,
      ai_caption: true,
      multi_language: false
    },
    keyword_blacklist: [],
    api_keys: {}
  },
  fb_accounts: [],
  pages: [],
  posted_hashes: [],
  activity_log: []
};

function load() {
  try {
    if (!fs.existsSync(path.dirname(DB_PATH))) {
      fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      fs.writeFileSync(DB_PATH, JSON.stringify(defaultDB, null, 2));
      return JSON.parse(JSON.stringify(defaultDB));
    }
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch (e) {
    return JSON.parse(JSON.stringify(defaultDB));
  }
}

function save(data) {
  if (!fs.existsSync(path.dirname(DB_PATH))) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function get() { return load(); }

function set(updater) {
  const db = load();
  const updated = updater(db);
  save(updated);
  return updated;
}

function logActivity(type, message) {
  set(db => {
    db.activity_log.unshift({ time: new Date().toISOString(), type, message });
    if (db.activity_log.length > 100) db.activity_log = db.activity_log.slice(0, 100);
    return db;
  });
}

module.exports = { get, set, logActivity };
