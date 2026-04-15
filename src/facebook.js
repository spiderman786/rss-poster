// src/facebook.js — Facebook Graph API posting + account management
const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');
const db = require('./db');

const GRAPH = 'https://graph.facebook.com/v19.0';

// ─── OAuth URL ────────────────────────────────────────────────
function getOAuthUrl(appId, redirectUri) {
  const scopes = 'pages_manage_posts,pages_read_engagement,pages_show_list,public_profile,email';
  return `https://www.facebook.com/v19.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scopes}&response_type=code`;
}

// ─── Exchange code for long-lived token ───────────────────────
async function exchangeCodeForToken(code, redirectUri) {
  const data = db.get();
  const appId = data.settings.fb_app_id || process.env.FB_APP_ID;
  const appSecret = data.settings.fb_app_secret || process.env.FB_APP_SECRET;

  // Short-lived token
  const shortRes = await axios.get(`${GRAPH}/oauth/access_token`, {
    params: { client_id: appId, redirect_uri: redirectUri, client_secret: appSecret, code }
  });
  const shortToken = shortRes.data.access_token;

  // Exchange for long-lived token (60 days)
  const longRes = await axios.get(`${GRAPH}/oauth/access_token`, {
    params: { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: shortToken }
  });

  return longRes.data.access_token;
}

// ─── Get user profile (full, with picture) ───────────────────
async function getUserProfile(userToken) {
  const res = await axios.get(`${GRAPH}/me`, {
    params: {
      access_token: userToken,
      fields: 'id,name,email,picture.width(200).height(200)'
    }
  });
  return res.data;
}

// ─── Fetch all pages the user manages (with tokens + pictures) ─
async function fetchUserPages(userToken) {
  const res = await axios.get(`${GRAPH}/me/accounts`, {
    params: {
      access_token: userToken,
      fields: 'id,name,category,fan_count,access_token,picture.width(100).height(100)',
      limit: 100
    }
  });
  return res.data.data || [];
}

// ─── Get page follower count ──────────────────────────────────
async function getPageFollowers(pageId, pageToken) {
  try {
    const res = await axios.get(`${GRAPH}/${pageId}`, {
      params: { access_token: pageToken, fields: 'fan_count' }
    });
    return res.data.fan_count || 0;
  } catch (e) { return 0; }
}

// ─── Post photo + caption to page ────────────────────────────
async function postToPage(pageId, pageToken, imagePath, caption) {
  const form = new FormData();
  form.append('source', fs.createReadStream(imagePath));
  form.append('caption', caption);
  form.append('access_token', pageToken);

  const res = await axios.post(
    `${GRAPH}/${pageId}/photos`,
    form,
    { headers: form.getHeaders(), timeout: 60000 }
  );
  return res.data;
}

// ─── Verify app credentials ───────────────────────────────────
async function verifyAppCredentials(appId, appSecret) {
  try {
    const res = await axios.get(`${GRAPH}/oauth/access_token`, {
      params: { client_credentials: true, client_id: appId, client_secret: appSecret, grant_type: 'client_credentials' }
    });
    return !!res.data.access_token;
  } catch (e) { return false; }
}

module.exports = {
  getOAuthUrl,
  exchangeCodeForToken,
  getUserProfile,
  fetchUserPages,
  getPageFollowers,
  postToPage,
  verifyAppCredentials
};
