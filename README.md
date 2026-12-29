# Kitaabie

A living open book built for the **Sarvam Year-End Hackathon 2026** (Track: **Read More Books**).

Most reading apps stop at summarizing a PDF into bullet points. Kitaabie tries to feel like holding a real book that actually helps you finish it and remember what mattered weeks later.

## What it does

- **Living bookshelf:** Books stand as slim colorful spines under a pixel daylight sky and butter-yellow meadow (or a starry indigo night sky with fireflies). Hovering lifts a spine forward; adding a new book drops it onto the stack.
- **Tactile open book:** Clicking a spine pulls it off the shelf, swings the cover open, and spreads the chapter across two cream pages (single page on phones). Long PDFs and chapters auto-paginate into comfortable spreads with dog-ear corner curls, diagonal page peels, and a synthesized Web Audio paper-flip sound.
- **Fading ink:** Chapter ink opacity reflects retention from spaced repetition (1, 3, 7, 14, and 30 days). Chapters you haven't revisited visibly wash out; recalling them aloud blooms the ink back to crisp dark type.
- **Read, listen, or interrupt:** Tap any sentence for a quiet margin explanation. Switch to *listen* to hear the actual page read aloud across 12 languages with live golden line highlighting and automatic page turns, or open an optional two-host breakdown. Interrupt by tapping *ask aloud*, typing, or toggling hands-free *live barge-in* (which ducks volume before pausing so short coughs don't break playback).
- **Zero-toggle code-mix mirroring:** Speak or type in Hinglish, Gujlish, Tamil, English, or any supported mix. Kitaabie detects both language and script automatically and replies in the same style without asking you to flip a mode switch.
- **Recall stamp and voice bookmarks:** In *recall*, teach the chapter back aloud. Sarvam Prism grades the explanation in one pass, presses a rubber ink stamp onto the page with calibrated probabilities and next review date, plays spoken coaching feedback, and saves your own winning voice clip on that chapter.
- **Pressed-flower bookmarks:** Bookmark any chapter with your choice of 8 real pressed flowers from Settings. On the bookmarked page the full flower rests in the right margin; on earlier or later pages its petals peek behind the matching left or right top edge, with click-to-jump and count pips for large books.

## Sarvam AI stack

All 7 products are wired through the official `sarvamai` Python SDK inside `backend/sarvam_service.py`:

| Product | SDK call / model | Role in Kitaabie |
| --- | --- | --- |
| Document AI | `doc_ai.parse` | Extracts reading-order text from book page photos and PDFs (English and Indic scripts) |
| Sarvam 105B | `chat.completions` (`sarvam-105b`, `sarvam-105b-conversations`) | Chapter structuring, margin explanations, optional two-host script, barge-in answers, and recall coaching |
| Mayura | `text.translate` (`mayura:v1`) and `text.identify_language` | Colloquial adaptation across 12 languages plus language + script detection for code-mixed mirroring |
| Bulbul | `text_to_speech.convert` (`bulbul:v4-flash`) | Expressive conversational narration, two-host dialogue, interruption replies, and recall coaching |
| Saaras | `speech_to_text.transcribe` (`saaras:v4`, `codemix`) | Transcribes Hinglish, Gujlish, and regional speech with book/chapter keyterm boosting |
| Sarvam Prism | `decisions.create` (`sarvam-prism`) | Single-pass calibrated grading (`choice` verdict, `score` mastery, `noul` analogy check) |
| Dictate | `dictate.transcribe` | Cleans and formats quick spoken margin notes |

Supported voice and translation languages (12): English, Hinglish, Hindi, Marathi, Tamil, Gujarati, Bengali, Kannada, Telugu, Punjabi, Malayalam, and Odia.

## Architecture

No Node build step is required. FastAPI serves both the REST API and the static responsive web UI from one process.

```text
kitaabie/
  backend/
    config.py           # Env loader, 12-language Bulbul voice map, SM-2 intervals
    store.py            # Local JSON persistence, sample seeding, voice bookmarks
    sarvam_service.py   # Single wrapper around all 7 Sarvam AI APIs
    main.py             # FastAPI routes + static mount for /web
    requirements.txt
  web/
    index.html          # Shell, shelf, modals, open book, pixel intro splash
    styles.css          # Sky & meadow shelf, themes, settings, responsive layout
    reader.css          # Open book spread, cover hinge, page peel, stamp, tabs
    app.js              # Shelf rendering, clock, ingestion, sample management
    reader.js           # Pagination, pull-from-shelf animation, flowers, Dictate
    audio.js            # Read aloud, discuss page, language picker, live barge-in
    recall.js           # Feynman mic, Prism ink stamp, ink bloom, voice bookmark
    settings.js         # Flower gallery, language, theme, sound, clock format
    native.js           # Splash sprite, haptics, Web Audio SFX, last-chapter state
    sw.js               # Minimal service worker for home-screen install
    manifest.json
    assets/             # PWA icons and 8 pressed-flower PNGs
  .env.example
  Procfile
  requirements.txt
```

## Run locally

```bash
git clone https://github.com/jankipatel20/kitaabie.git
cd kitaabie
pip install -r requirements.txt
cp .env.example .env   # then add your SARVAM_API_KEY
uvicorn backend.main:app --reload --port 8001
```

Open `http://127.0.0.1:8001` (interactive API docs live at `/docs`).

## Deploy on Railway or Render

The repo includes a `Procfile` and root `requirements.txt`, so one service hosts both the API and the UI over HTTPS (required for microphone access on phones and iPads).

1. Connect `jankipatel20/kitaabie` as a Python Web Service.
2. Add the environment variable `SARVAM_API_KEY`.
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`

## Design notes

- **Zero-setup storage in v1:** Books, margin notes, recall history, and voice bookmarks persist in `data/kitaabie_store.json` and `data/voice_bookmarks/` (git-ignored) so anyone can clone and run without configuring a database or creating an account. Three labeled sample books are seeded on first load and can be cleared or restored in one click.
- **v2 roadmap:** Postgres/Supabase persistence, user accounts, cloud audio storage for voice bookmarks, and background chapter splitting for very large multi-hundred-page PDFs.

## Author

Built by [jankipatel20](https://github.com/jankipatel20) with Sarvam AI.
