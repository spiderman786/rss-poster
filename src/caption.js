// src/caption.js — AI caption generation (Claude, GPT-4o, Gemini)
const axios = require('axios');
const db = require('./db');

async function generateCaption(headline, language, page) {
  const data = db.get();
  const ai = data.settings.caption_ai || 'claude';
  const keys = data.settings.api_keys || {};
  let template = data.settings.caption_template ||
    'Write a viral Facebook caption for this news: {headline}. Max 3 sentences. Add 3 hashtags.';

  const langInstructions = {
    en: '',
    ar: ' Write the caption in Arabic.',
    fr: ' Write the caption in French.',
    es: ' Write the caption in Spanish.',
    ur: ' Write the caption in Urdu.',
    hi: ' Write the caption in Hindi.',
    de: ' Write the caption in German.',
    tr: ' Write the caption in Turkish.'
  };

  const prompt = template.replace('{headline}', headline) + (langInstructions[language] || '');

  if (ai === 'claude') {
    return await generateWithClaude(prompt, keys.anthropic || process.env.ANTHROPIC_API_KEY);
  } else if (ai === 'openai') {
    return await generateWithOpenAI(prompt, keys.openai || process.env.OPENAI_API_KEY);
  } else if (ai === 'gemini') {
    return await generateWithGemini(prompt, keys.gemini || process.env.GEMINI_API_KEY);
  }
  return `📰 ${headline}\n\n#News #Breaking #Trending`;
}

async function generateWithClaude(prompt, apiKey) {
  const res = await axios.post(
    'https://api.anthropic.com/v1/messages',
    {
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }]
    },
    {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      }
    }
  );
  return res.data.content[0].text;
}

async function generateWithOpenAI(prompt, apiKey) {
  const res = await axios.post(
    'https://api.openai.com/v1/chat/completions',
    {
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 300
    },
    { headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' } }
  );
  return res.data.choices[0].message.content;
}

async function generateWithGemini(prompt, apiKey) {
  const res = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
    { contents: [{ parts: [{ text: prompt }] }] },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return res.data.candidates[0].content.parts[0].text;
}

module.exports = { generateCaption };
