# RSS AutoPoster

AI-powered RSS → Image → Facebook auto-posting tool.

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
Edit `.env` and fill in your keys.

### 3. Facebook App Setup
1. Go to https://developers.facebook.com/apps
2. Create a new app → "Business" type
3. Add "Facebook Login" product
4. Add OAuth redirect URI: `http://localhost:3000/api/auth/facebook/callback`
5. Copy your App ID and App Secret into the dashboard Settings page

### 4. Get an image API key (cheapest first)
| API | Cost | Sign up |
|-----|------|---------|
| fal.ai FLUX Schnell | ~$0.001/img | https://fal.ai |
| Replicate FLUX | ~$0.002/img | https://replicate.com |
| Stability AI | ~$0.003/img | https://stability.ai |
| Together AI | ~$0.002/img | https://together.ai |
| OpenAI DALL-E 3 | ~$0.040/img | https://platform.openai.com |
| Google Gemini Imagen | varies | https://ai.google.dev |

### 5. Start the server
```bash
npm start
# or for development with auto-restart:
npm run dev
```

### 6. Open dashboard
Visit: http://localhost:3000

## Usage Flow

1. **Settings** → Enter FB App ID + App Secret → Click "Verify & Save"
2. **FB Accounts** → Click "Connect Facebook Account" → OAuth login
3. **Pages** → Click "+ Add Page" → Select account → Select pages → configure RSS feeds per page
4. Each page starts automating on its schedule (every 1h, 2h, etc.)

## How it works

```
RSS Feed → Latest headline
    ↓
Duplicate filter (MD5 hash check)
    ↓
AI Image Generation (your chosen API)
    ↓
Text overlay on image (headline burned in)
    ↓
AI Caption Generation (Claude/GPT-4o/Gemini)
    ↓
Translate caption (if multi-language enabled)
    ↓
Post to Facebook Page via Graph API
    ↓
Mark as posted, log activity
```

## File structure
```
rss-autoposter/
├── src/
│   ├── index.js      # Express server entry point
│   ├── db.js         # JSON file database
│   ├── rss.js        # RSS fetcher + duplicate filter
│   ├── imageGen.js   # All 6 image generation APIs + text overlay
│   ├── caption.js    # AI caption writing
│   ├── facebook.js   # FB Graph API (OAuth, posting)
│   ├── poster.js     # Core automation logic
│   ├── scheduler.js  # Cron job per page
│   └── routes.js     # REST API routes
├── public/
│   └── index.html    # Full dashboard UI
├── data/
│   └── db.json       # Auto-created, stores all config
├── tmp/              # Temporary image files (auto-cleaned)
├── .env.example
└── package.json
```
