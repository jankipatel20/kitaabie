# kitaabie

a living book that forgets with you — until you explain it back out loud.

Built for the **Sarvam Year-End Hackathon 2026** · Track: **Read More Books**

<!-- Live link, demo video, and screenshots go here after Railway deploy -->

---

Most reading apps turn a book into bullet points and call it a day.
Kitaabie opens like a real book under a cobalt pixel sky and butter-yellow meadow (or a starry indigo night sky with fireflies) — lets you read, listen, interrupt in Hinglish or Gujlish, and keep what you read weeks later.

### Features & thoughtful details

**Bookshelf & themes**
- **Standing 3D book stack:** Slim, varied-height spines with deterministic vibrant colors, memory pips, and forward 3D hover tilt. New uploads drop onto the shelf with a pop-in animation.
- **Day & night worlds:** Cobalt daylight sky with drifting pixel clouds, butter-yellow meadow, daisies, tulips, ladybug, mushroom, snail, butterfly, and bee — flips into a starry indigo night sky with a pixel moon and glowing fireflies.
- **Today's 2 Pages ritual:** Surfaces one fading page to restore and one calm page to read, stamped with a crimson wax seal once you complete a recall that day.
- **Live clock & quick guide:** Device time (`12h` or `24h`), optional `?` three-step guide (no forced onboarding popup), and one-click clear/restore for the three labeled sample books.

**Reading & real-book physics**
- **Pull-from-shelf open:** Clicking a spine flies the hardcover to center screen, swings the front cover open, and reveals a full-screen `Lora` two-page spread (single page with swipe on phones).
- **Auto chapter splitting & pagination:** Uploaded PDFs split automatically on real chapter headings (`Chapter 1`, `Prologue`, `Epilogue`, `अध्याय`, etc.) and paginate into ~115-word spreads (`pp. 1–2 → 3–4 → ...`) with pinned opaque headers/footers and dog-ear corner curls.
- **Table of contents & bookmarks:** Tap `contents` or the bottom page counter to jump straight to any chapter or bookmarked spread across large novels.
- **Per-spread pressed-flower bookmarks:** Choose from 8 real pressed flowers in Settings. A bookmarked page shows the full flower resting along the right margin; flipping past it tucks the flower behind the **left** top edge (or **right** if ahead), with count pips and click-to-jump.
- **Tap-to-explain margins & Dictate notes:** Tap any sentence for a concise contextual explanation tucked into the margin. Jot typed notes or speak hands-free margin notes formatted via Sarvam Dictate.

**Living audio & zero-toggle code-mixing**
- **Read aloud & discuss:** Hear the actual book page read aloud across 12 languages with golden live sentence highlighting and automatic page turns, or launch an optional two-host breakdown (*Meera* and *Kabir*).
- **Honest language picker:** Custom two-column script card shows all 12 native scripts. Switching languages while audio plays clearly labels the active voice and relabels the button (`switch to ...`) instead of wasting an accidental API call.
- **Hands-free live barge-in:** Interrupt by tapping *ask aloud*, typing, or toggling *live barge-in*. Playback ducks to 14% volume on voice onset; brief coughs under 450ms fade right back up, while real interruptions pause, transcribe, answer, and resume smoothly.
- **Zero-toggle mirroring:** Speak or type in Hinglish, Gujlish, Tamil, English, or any supported mix. Kitaabie detects both language and script automatically and answers in the same style.

**Memory & tactile polish**
- **Fading ink (why new chapters start at 40%):** Chapter opacity reflects retention from spaced repetition (`1 → 3 → 7 → 14 → 30 days`). New un-recalled chapters start at **40% ink** — nodding to the forgetting curve for passive reading and keeping the unverified state visibly pale so the first recall visibly blooms the ink back to crisp dark type.
- **Sarvam Prism ink stamp:** Teach a chapter back aloud in *recall*. Prism grades it in a single forward pass (`choice` verdict, `score` mastery, `noul` analogy bonus), slams a double-bordered rubber ink stamp onto the page with calibrated probability bars, and plays spoken coaching feedback.
- **Your own voice bookmark:** Winning spoken recalls (`nailed_it` / `partial`) save your actual audio clip on that chapter so you can replay your past self explaining the idea weeks later.
- **Native PWA feel:** 1-second 4-frame pixel book opening splash (once per tab), custom favicon and installable app icons, service worker, mobile haptics, synthesized Web Audio paper-flip / stamp-thud / wax-seal chime effects, and remembered last chapter per book.

### Sarvam AI stack

7 products wired through one `sarvamai` Python client (`backend/sarvam_service.py`):

| Product | What it does here |
| --- | --- |
| **Document AI** | Reads book page photos and PDFs (`doc_ai.parse`, English + Indic scripts) |
| **Sarvam 105B** | Chapter structuring, margin notes, two-host chat, barge-in answers, recall coaching |
| **Mayura** | Colloquial adaptation across 12 languages + `identify_language` (language + script) |
| **Bulbul v4 Flash** | Conversational narration, two-host dialogue, interruption replies, coach feedback |
| **Saaras v4** | Code-mixed speech input (`codemix`) with book/chapter keyterm boosting |
| **Sarvam Prism** | Single-pass calibrated recall grading (`choice` + `score` + `noul` analogy bonus) |
| **Dictate** | Auto-formatted spoken margin notes |

Languages (12): English, Hinglish, Hindi, Marathi, Tamil, Gujarati, Bengali, Kannada, Telugu, Punjabi, Malayalam, and Odia.

### Run locally

```bash
git clone https://github.com/jankipatel20/kitaabie.git
cd kitaabie
pip install -r requirements.txt
cp .env.example .env   # add your SARVAM_API_KEY
uvicorn backend.main:app --reload --port 8001
```

Open `http://127.0.0.1:8001` (interactive API docs at `/docs`).

### Deploy

Includes a `Procfile` and root `requirements.txt` for **Railway** or **Render** — one Python service serves both the API and the responsive PWA over HTTPS (required for microphone access on phones and iPads). Just connect the repo and set `SARVAM_API_KEY`.

*v1 stores books, margin notes, recall history, and voice bookmarks locally in `data/` (git-ignored) so anyone can launch in one command with zero DB or login friction. Postgres/Supabase, user accounts, cloud audio storage, and distinguishing `unread` vs `fading` chapters are planned for v2.*

---

Made by [jankipatel20](https://github.com/jankipatel20).
