// src/imageGen.js — AI image generation (fal.ai, Replicate, Stability, Together, OpenAI, Gemini)
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const db = require('./db');

const TMP_DIR = path.join(__dirname, '../tmp');
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

function buildPrompt(headline, page) {
  const stylePrefix = page.image_style_prefix || 'News article illustration for: ';
  const niche = page.niche || 'general';
  const styles = {
    Technology: 'Futuristic digital tech art, blue tones, clean modern design',
    Sports: 'Dynamic sports action photography style, dramatic lighting',
    Celebrity: 'Glamorous entertainment magazine style, vibrant colors',
    Finance: 'Professional financial chart aesthetic, dark mode, green accents',
    Travel: 'Stunning travel photography style, vivid landscape colors',
    Health: 'Clean medical illustration, soft blue and white tones',
    General: 'Editorial news illustration, professional journalistic style'
  };
  const nicheStyle = styles[niche] || styles.General;
  return `${stylePrefix}${headline}. ${nicheStyle}. High quality, detailed, no text in image.`;
}

async function generateWithFalai(prompt, apiKey) {
  const res = await axios.post(
    'https://fal.run/fal-ai/flux/schnell',
    { prompt, image_size: 'landscape_16_9', num_inference_steps: 4, num_images: 1 },
    { headers: { 'Authorization': `Key ${apiKey}`, 'Content-Type': 'application/json' } }
  );
  const imageUrl = res.data.images[0].url;
  return await downloadImage(imageUrl);
}

async function generateWithReplicate(prompt, apiKey) {
  // Start prediction
  const start = await axios.post(
    'https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions',
    { input: { prompt, aspect_ratio: '16:9', output_format: 'webp' } },
    { headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' } }
  );
  const predictionId = start.data.id;
  // Poll for result
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const poll = await axios.get(
      `https://api.replicate.com/v1/predictions/${predictionId}`,
      { headers: { 'Authorization': `Bearer ${apiKey}` } }
    );
    if (poll.data.status === 'succeeded') {
      return await downloadImage(poll.data.output[0]);
    }
    if (poll.data.status === 'failed') throw new Error('Replicate generation failed');
  }
  throw new Error('Replicate timeout');
}

async function generateWithStability(prompt, apiKey) {
  const res = await axios.post(
    'https://api.stability.ai/v2beta/stable-image/generate/core',
    { prompt, output_format: 'jpeg', aspect_ratio: '16:9' },
    {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    }
  );
  const base64 = res.data.image;
  const filePath = path.join(TMP_DIR, `img_${Date.now()}.jpg`);
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
  return filePath;
}

async function generateWithTogether(prompt, apiKey) {
  const res = await axios.post(
    'https://api.together.xyz/v1/images/generations',
    { model: 'black-forest-labs/FLUX.1-schnell-Free', prompt, width: 1024, height: 576, steps: 4, n: 1 },
    { headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' } }
  );
  const imageUrl = res.data.data[0].url;
  return await downloadImage(imageUrl);
}

async function generateWithOpenAI(prompt, apiKey) {
  const res = await axios.post(
    'https://api.openai.com/v1/images/generations',
    { model: 'dall-e-3', prompt, n: 1, size: '1792x1024', quality: 'standard' },
    { headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' } }
  );
  return await downloadImage(res.data.data[0].url);
}

async function generateWithGemini(prompt, apiKey) {
  const res = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${apiKey}`,
    {
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: '16:9' }
    },
    { headers: { 'Content-Type': 'application/json' } }
  );
  const base64 = res.data.predictions[0].bytesBase64Encoded;
  const filePath = path.join(TMP_DIR, `img_${Date.now()}.jpg`);
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
  return filePath;
}

async function downloadImage(url) {
  const res = await axios.get(url, { responseType: 'arraybuffer' });
  const filePath = path.join(TMP_DIR, `img_${Date.now()}.jpg`);
  fs.writeFileSync(filePath, Buffer.from(res.data));
  return filePath;
}

async function addTextOverlay(imagePath, text) {
  const maxLen = 80;
  const truncated = text.length > maxLen ? text.slice(0, maxLen) + '...' : text;

  // Word wrap
  const words = truncated.split(' ');
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > 38) {
      lines.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) lines.push(current);

  const lineHeight = 36;
  const padding = 20;
  const boxHeight = lines.length * lineHeight + padding * 2;

  const svgLines = lines.map((line, i) =>
    `<text x="20" y="${padding + 28 + i * lineHeight}" font-family="Arial,sans-serif" font-size="24" font-weight="bold" fill="white">${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text>`
  ).join('');

  const meta = await sharp(imagePath).metadata();
  const w = meta.width || 1024;
  const h = meta.height || 576;

  const svgOverlay = `<svg width="${w}" height="${boxHeight}">
    <rect x="0" y="0" width="${w}" height="${boxHeight}" fill="rgba(0,0,0,0.65)"/>
    ${svgLines}
  </svg>`;

  const outPath = imagePath.replace(/\.jpg$/, '_overlay.jpg');
  await sharp(imagePath)
    .composite([{
      input: Buffer.from(svgOverlay),
      gravity: 'south'
    }])
    .jpeg({ quality: 90 })
    .toFile(outPath);

  return outPath;
}

async function generateImage(headline, page) {
  const data = db.get();
  const apiName = page.image_api || data.settings.image_api || 'falai';
  const keys = data.settings.api_keys || {};
  const prompt = buildPrompt(headline, page);

  let imagePath;
  if (apiName === 'falai') imagePath = await generateWithFalai(prompt, keys.falai || process.env.FAL_API_KEY);
  else if (apiName === 'replicate') imagePath = await generateWithReplicate(prompt, keys.replicate || process.env.REPLICATE_API_TOKEN);
  else if (apiName === 'stability') imagePath = await generateWithStability(prompt, keys.stability || process.env.STABILITY_API_KEY);
  else if (apiName === 'together') imagePath = await generateWithTogether(prompt, keys.together || process.env.TOGETHER_API_KEY);
  else if (apiName === 'openai') imagePath = await generateWithOpenAI(prompt, keys.openai || process.env.OPENAI_API_KEY);
  else if (apiName === 'gemini') imagePath = await generateWithGemini(prompt, keys.gemini || process.env.GEMINI_API_KEY);
  else throw new Error(`Unknown image API: ${apiName}`);

  if (data.settings.features.text_overlay) {
    imagePath = await addTextOverlay(imagePath, headline);
  }

  return imagePath;
}

function cleanupImage(filePath) {
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) {}
  const overlay = filePath.replace(/\.jpg$/, '_overlay.jpg');
  try { if (fs.existsSync(overlay)) fs.unlinkSync(overlay); } catch (e) {}
}

module.exports = { generateImage, cleanupImage };
