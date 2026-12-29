# kitaabie

a living book that forgets with you — until you explain it back out loud.

Built for the **Sarvam Year-End Hackathon 2026** · Track: **Read More Books**

<!-- Add your live link, demo video, and 2-3 screenshots right here once deployed! -->

---

Most reading apps turn a book into bullet points and call it a day.
Kitaabie opens like a real book under a cobalt pixel sky and butter-yellow meadow — lets you read, listen, interrupt in Hinglish or Gujlish, and actually keep what you read weeks later.

### Why it feels different

- **Fading ink.** Chapters wash out as your spaced-repetition timer slips (`1 → 3 → 7 → 14 → 30 days`). Explain the idea back aloud and watch the ink bloom back.
- **Zero-toggle mirroring.** Speak or type in Hinglish, Gujlish, Tamil, English — whatever feels like home. Kitaabie detects language and script on the fly and answers in the same voice.
- **Real book feel.** Slim 3D-tilting spines, cover swings open, folded corner curls, synthesized paper-flip sound, auto-pagination for long PDFs, and 8 real pressed-flower bookmarks that peek from the left or right edge as you flip.
- **Built for one link.** FastAPI serves the API and responsive PWA together — zero Node build, no login wall, works on phone, iPad, and laptop.

### Sarvam stack

7 products, one `sarvamai` Python client (`backend/sarvam_service.py`):

| Product | What it does here |
| --- | --- |
| **Document AI** | Reads book page photos and PDFs (`doc_ai.parse`, English + Indic scripts) |
| **Sarvam 105B** | Margin notes, chapter concepts, two-host chat, barge-in replies, recall coaching |
| **Mayura** | Colloquial adaptation across 12 languages + `identify_language` (language + script) |
| **Bulbul v4 Flash** | Read-aloud narration with golden line tracking + spoken replies & feedback |
| **Saaras v4** | Code-mixed voice input (`codemix`) with book/chapter keyterm boosting |
| **Sarvam Prism** | Single-pass recall grading (`choice` + `score` + `noul` analogy bonus) → rubber ink stamp |
| **Dictate** | Auto-formatted spoken margin notes |

Languages: English, Hinglish, Hindi, Marathi, Tamil, Gujarati, Bengali, Kannada, Telugu, Punjabi, Malayalam, Odia.

### Run locally

```bash
git clone https://github.com/jankipatel20/kitaabie.git
cd kitaabie
pip install -r requirements.txt
cp .env.example .env   # add your SARVAM_API_KEY
uvicorn backend.main:app --reload --port 8001
```

Open `http://127.0.0.1:8001` (API docs at `/docs`).

### Deploy

Includes a `Procfile` and root `requirements.txt` for **Railway** or **Render** — just connect the repo and set `SARVAM_API_KEY`.

*v1 uses local JSON persistence (`data/`) so anyone can launch in one command. Postgres/Supabase + accounts are planned for v2.*

---

Made by [jankipatel20](https://github.com/jankipatel20).
