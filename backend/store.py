"""Lightweight local JSON persistence + spaced-repetition scheduling for Kitaabie.

Zero external database setup: everything saves cleanly to data/kitaabie_store.json
and comes pre-seeded with 3 rich sample books so the app feels alive on first load.
"""

from __future__ import annotations

import json
import re
import uuid
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .config import BOOKMARKS_DIR, DATA_DIR, DB_PATH, SM2_INTERVALS

# Per-visitor session isolation (zero login wall!). Each browser gets an
# HttpOnly cookie `kitaabie_sid` pointing to its own private JSON file and
# voice_bookmarks folder under data/sessions/<sid>/.
SESSIONS_DIR = DATA_DIR / "sessions"
_SAFE_SID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")
_current_sid: ContextVar[Optional[str]] = ContextVar("kitaabie_sid", default=None)


def set_current_session(sid: Optional[str]) -> None:
    if sid and _SAFE_SID_RE.match(sid):
        _current_sid.set(sid)
    else:
        _current_sid.set(None)


def _active_db_path() -> Path:
    sid = _current_sid.get()
    if sid:
        return SESSIONS_DIR / sid / "store.json"
    return DB_PATH


def _active_bookmarks_dir() -> Path:
    sid = _current_sid.get()
    if sid:
        return SESSIONS_DIR / sid / "voice_bookmarks"
    return BOOKMARKS_DIR


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _days_from_now(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _seed_data() -> Dict[str, Any]:
    """Initial demo library with realistic retention states (fresh, fading, due)."""
    return {
        "profile": {
            "streak_days": 0,
            "preferred_language": "hinglish",
            "total_recalls": 0,
            "minutes_listened": 0,
        },
        "books": [
            {
                "id": "atomic-habits",
                "is_sample": True,
                "title": "Atomic Habits",
                "author": "James Clear",
                "cover_color": "#D97757",
                "accent_color": "#FDE6DC",
                "language": "en-IN",
                "tag": "Self-Growth",
                "progress": 68,
                "retention": 81,
                "created_at": _days_from_now(-12),
                "chapters": [
                    {
                        "id": "ah-ch1",
                        "number": 1,
                        "title": "The Surprising Power of Tiny Habits",
                        "content": (
                            "Improving by 1 percent each day compounds dramatically over a year, "
                            "leaving you roughly 37 times better by the end. Habits are the compound "
                            "interest of self-improvement: you rarely notice a single good or bad "
                            "choice today, but repeated choices bend your trajectory. Focus on "
                            "systems (the daily process) instead of obsessing only over goals "
                            "(the outcome). Goals set direction, but systems drive progress. "
                            "Real change often stays hidden until you cross the Plateau of Latent "
                            "Potential—like an ice cube sitting at -4C, -2C, and -1C before finally "
                            "melting at 0C."
                        ),
                        "core_concepts": [
                            "1% daily compounding leads to massive long-term gains (37x over a year)",
                            "Systems matter more than goals because winners and losers share the same goals",
                            "Plateau of Latent Potential: results are delayed before a visible breakthrough",
                        ],
                        "feynman_prompt": (
                            "Imagine a friend says they tried going to the gym for 2 weeks and saw "
                            "zero results so they want to quit. Explain the 1% rule and the Plateau "
                            "of Latent Potential to them in your own words."
                        ),
                        "last_reviewed_at": _days_from_now(-1),
                        "next_review_at": _days_from_now(2),
                        "interval_step": 1,
                        "retention": 88,
                        "status": "fresh",
                    },
                    {
                        "id": "ah-ch2",
                        "number": 2,
                        "title": "How Your Habits Shape Your Identity",
                        "content": (
                            "Lasting behavior change happens in three layers: outcomes (what you get), "
                            "processes (what you do), and identity (what you believe about yourself). "
                            "Outcome-based habits ask 'what do I want to achieve?' while identity-based "
                            "habits ask 'who do I wish to become?' Every small action is a vote for the "
                            "type of person you want to be. You do not need unanimous votes to win an "
                            "election—you just need a majority. Reading two pages before bed casts a "
                            "vote for 'I am a reader.'"
                        ),
                        "core_concepts": [
                            "Three layers of change: outcomes, processes, and identity",
                            "Identity-based habits start with who you want to become, not just a target",
                            "Every small action is a vote toward your new identity",
                        ],
                        "feynman_prompt": (
                            "What is the difference between outcome-based habits and identity-based "
                            "habits? Use the 'every action is a vote' metaphor."
                        ),
                        "last_reviewed_at": _days_from_now(-6),
                        "next_review_at": _days_from_now(-1),
                        "interval_step": 1,
                        "retention": 62,
                        "status": "due",
                    },
                ],
                "margin_notes": [
                    {
                        "id": "note-1",
                        "page": "p. 21",
                        "text": "Ice cube analogy hits hard—stop checking the mirror on day 5.",
                        "source": "dictate",
                        "created_at": _days_from_now(-2),
                    }
                ],
            },
            {
                "id": "psychology-of-money",
                "is_sample": True,
                "title": "The Psychology of Money",
                "author": "Morgan Housel",
                "cover_color": "#2E6F5E",
                "accent_color": "#DCEEE8",
                "language": "en-IN",
                "tag": "Finance",
                "progress": 42,
                "retention": 54,
                "created_at": _days_from_now(-8),
                "chapters": [
                    {
                        "id": "pom-ch1",
                        "number": 1,
                        "title": "Rich vs Wealthy & Room for Error",
                        "content": (
                            "Spending money to show people how much money you have is the fastest way "
                            "to have less money. Being rich is current income—cars, watches, visible "
                            "lifestyle. Being wealthy is hidden income: the money you did NOT spend, "
                            "which buys you freedom, options, and control over your time. Because the "
                            "future is unpredictable, the most important part of every financial plan "
                            "is planning on your plan not going according to plan. That gap is room "
                            "for error—also called margin of safety."
                        ),
                        "core_concepts": [
                            "Rich is visible current income; wealthy is unspent money that buys freedom",
                            "Highest dividend of money is control over your own time",
                            "Room for error (margin of safety) protects you when plans go wrong",
                        ],
                        "feynman_prompt": (
                            "Explain the difference between looking rich and actually being wealthy, "
                            "and why 'room for error' beats a perfect spreadsheet."
                        ),
                        "last_reviewed_at": _days_from_now(-9),
                        "next_review_at": _days_from_now(-2),
                        "interval_step": 0,
                        "retention": 48,
                        "status": "fading",
                    }
                ],
                "margin_notes": [],
            },
            {
                "id": "wings-of-fire",
                "is_sample": True,
                "title": "Wings of Fire",
                "author": "A.P.J. Abdul Kalam",
                "cover_color": "#3B5998",
                "accent_color": "#DFE7F6",
                "language": "en-IN",
                "tag": "Biography",
                "progress": 30,
                "retention": 76,
                "created_at": _days_from_now(-4),
                "chapters": [
                    {
                        "id": "wof-ch1",
                        "number": 1,
                        "title": "Handling Failure & Ownership of Success",
                        "content": (
                            "When the SLV-3 rocket launch failed and dropped into the Bay of Bengal "
                            "in 1979, Satish Dhawan—then ISRO chairman—stepped up to the press himself "
                            "and took full responsibility for the failure, shielding the team. When the "
                            "next launch succeeded in 1980, Dhawan stepped back and pushed Abdul Kalam "
                            "forward to announce the triumph. True leadership absorbs blame during "
                            "failure and passes credit to the team during success."
                        ),
                        "core_concepts": [
                            "Leaders absorb responsibility when a team fails",
                            "Leaders share the spotlight and give credit when a team succeeds",
                            "Psychological safety after failure enables the next breakthrough",
                        ],
                        "feynman_prompt": (
                            "Tell the SLV-3 launch story briefly and explain what Satish Dhawan's "
                            "two reactions teach about leadership."
                        ),
                        "last_reviewed_at": _days_from_now(-3),
                        "next_review_at": _days_from_now(0),
                        "interval_step": 1,
                        "retention": 76,
                        "status": "due",
                    }
                ],
                "margin_notes": [],
            },
        ],
        "recall_history": [],
    }


def _compute_status(chapter: Dict[str, Any]) -> str:
    try:
        due = datetime.fromisoformat(chapter["next_review_at"])
    except Exception:
        return "due"
    now = datetime.now(timezone.utc)
    if chapter.get("retention", 50) < 55:
        return "fading"
    if due <= now:
        return "due"
    return "fresh"


def load_store() -> Dict[str, Any]:
    db_path = _active_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if not db_path.exists():
        data = _seed_data()
        save_store(data)
        return data
    return json.loads(db_path.read_text(encoding="utf-8"))


def save_store(data: Dict[str, Any]) -> None:
    db_path = _active_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    db_path.write_text(
        json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def _compute_streak_days(history: List[Dict[str, Any]]) -> int:
    """Count consecutive UTC days with at least one recall ending today or yesterday."""
    days = set()
    for r in history or []:
        ts = str(r.get("created_at", ""))
        if len(ts) >= 10:
            try:
                days.add(datetime.fromisoformat(ts).astimezone(timezone.utc).date())
            except Exception:
                continue
    if not days:
        return 0
    today = datetime.now(timezone.utc).date()
    if today in days:
        cursor = today
    elif (today - timedelta(days=1)) in days:
        cursor = today - timedelta(days=1)
    else:
        return 0
    streak = 0
    while cursor in days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def list_books_summary() -> Dict[str, Any]:
    store = load_store()
    due_queue: List[Dict[str, Any]] = []
    books_out: List[Dict[str, Any]] = []

    for book in store["books"]:
        chapters = book.get("chapters", [])
        for ch in chapters:
            ch["status"] = _compute_status(ch)
            if ch["status"] in ("due", "fading"):
                due_queue.append(
                    {
                        "book_id": book["id"],
                        "book_title": book["title"],
                        "cover_color": book["cover_color"],
                        "chapter_id": ch["id"],
                        "chapter_number": ch["number"],
                        "chapter_title": ch["title"],
                        "retention": ch.get("retention", 50),
                        "status": ch["status"],
                        "feynman_prompt": ch.get("feynman_prompt", ""),
                    }
                )
        if chapters:
            avg_ret = round(
                sum(c.get("retention", 50) for c in chapters) / len(chapters)
            )
        else:
            avg_ret = 0
        book_copy = dict(book)
        book_copy["retention"] = avg_ret
        books_out.append(book_copy)

    due_queue.sort(key=lambda item: item["retention"])

    # Compute Today's 2 Pages ritual (1 fading/due page + 1 fresh/new page to keep reading).
    today_iso = datetime.now(timezone.utc).date().isoformat()
    history = store.get("recall_history", [])
    reviewed_today = sum(
        1 for r in history if str(r.get("created_at", "")).startswith(today_iso)
    )
    store["profile"]["streak_days"] = _compute_streak_days(history)
    store["profile"]["total_recalls"] = len(history)
    restore_pick = due_queue[0] if due_queue else None
    fresh_candidates: List[Dict[str, Any]] = []
    for book in books_out:
        for ch in book.get("chapters", []):
            if not restore_pick or ch["id"] != restore_pick["chapter_id"]:
                fresh_candidates.append(
                    {
                        "book_id": book["id"],
                        "book_title": book["title"],
                        "cover_color": book["cover_color"],
                        "chapter_id": ch["id"],
                        "chapter_number": ch["number"],
                        "chapter_title": ch["title"],
                        "retention": ch.get("retention", 50),
                        "status": ch["status"],
                    }
                )
    read_pick = fresh_candidates[0] if fresh_candidates else None

    return {
        "profile": store["profile"],
        "books": books_out,
        "due_queue": due_queue,
        "today_ritual": {
            "restore_page": restore_pick,
            "read_page": read_pick,
            "reviewed_today": reviewed_today,
            "wax_seal_earned": reviewed_today >= 1,
        },
        "recent_recalls": store.get("recall_history", [])[:10],
    }


def get_book_and_chapter(
    book_id: str, chapter_id: Optional[str] = None
) -> tuple[Dict[str, Any], Optional[Dict[str, Any]], Dict[str, Any]]:
    store = load_store()
    for book in store["books"]:
        if book["id"] == book_id:
            if chapter_id is None:
                return book, None, store
            for ch in book.get("chapters", []):
                if ch["id"] == chapter_id:
                    return book, ch, store
            return book, None, store
    raise KeyError(f"Book '{book_id}' not found")


def create_book_with_chapter(
    *,
    title: str,
    author: str,
    chapter_title: str,
    content: str,
    core_concepts: List[str],
    feynman_prompt: str,
    language: str = "en-IN",
    tag: str = "Uploaded",
    extra_chapters: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    store = load_store()
    palette = [
        ("#C46D5E", "#F8E5E1"),
        ("#4A6FA5", "#E2EAF5"),
        ("#5D7A52", "#E4EFE0"),
        ("#8B5F8D", "#EFE3F0"),
        ("#B87B3B", "#F6E9DA"),
    ]
    cover_color, accent_color = palette[len(store["books"]) % len(palette)]
    book_id = f"book-{uuid.uuid4().hex[:8]}"

    chapters_list: List[Dict[str, Any]] = []
    if extra_chapters and len(extra_chapters) >= 2:
        for idx, item in enumerate(extra_chapters):
            chapters_list.append(
                {
                    "id": f"ch-{uuid.uuid4().hex[:8]}",
                    "number": idx + 1,
                    "title": item["title"],
                    "content": item["content"],
                    "core_concepts": core_concepts if idx == 0 else [],
                    "feynman_prompt": (
                        feynman_prompt
                        if idx == 0
                        else f"Explain the main idea from {item['title']} in your own words."
                    ),
                    "last_reviewed_at": None,
                    "next_review_at": _now_iso(),
                    "interval_step": 0,
                    "retention": 40,
                    "status": "due",
                }
            )
    else:
        chapters_list.append(
            {
                "id": f"ch-{uuid.uuid4().hex[:8]}",
                "number": 1,
                "title": chapter_title,
                "content": content,
                "core_concepts": core_concepts,
                "feynman_prompt": feynman_prompt,
                "last_reviewed_at": None,
                "next_review_at": _now_iso(),
                "interval_step": 0,
                "retention": 40,
                "status": "due",
            }
        )

    book = {
        "id": book_id,
        "is_sample": False,
        "title": title,
        "author": author,
        "cover_color": cover_color,
        "accent_color": accent_color,
        "language": language,
        "tag": tag,
        "progress": 10,
        "retention": 40,
        "created_at": _now_iso(),
        "chapters": chapters_list,
        "margin_notes": [],
    }
    store["books"].insert(0, book)
    save_store(store)
    return book


def record_recall_result(
    *,
    book_id: str,
    chapter_id: str,
    verdict: str,
    score: int,
    confidence: float,
    transcript: str,
    feedback: str,
) -> Dict[str, Any]:
    book, chapter, store = get_book_and_chapter(book_id, chapter_id)
    if chapter is None:
        raise KeyError(f"Chapter '{chapter_id}' not found")

    intervals = SM2_INTERVALS.get(verdict, [1])
    prev_step = chapter.get("interval_step", 0)
    if verdict == "nailed_it":
        next_step = min(prev_step + 1, len(intervals) - 1)
    elif verdict == "partial":
        next_step = min(prev_step, len(intervals) - 1)
    else:
        next_step = 0

    next_days = intervals[next_step]
    chapter["interval_step"] = next_step
    chapter["last_reviewed_at"] = _now_iso()
    chapter["next_review_at"] = _days_from_now(next_days)
    # Blend previous retention with new score so progress feels organic.
    old_ret = chapter.get("retention", 50)
    chapter["retention"] = max(15, min(100, round(old_ret * 0.35 + score * 0.65)))
    chapter["status"] = _compute_status(chapter)

    chapters = book.get("chapters", [])
    book["retention"] = round(
        sum(c.get("retention", 50) for c in chapters) / max(len(chapters), 1)
    )

    store["profile"]["total_recalls"] = store["profile"].get("total_recalls", 0) + 1
    entry = {
        "id": f"rec-{uuid.uuid4().hex[:8]}",
        "book_id": book_id,
        "chapter_id": chapter_id,
        "chapter_title": chapter["title"],
        "verdict": verdict,
        "score": score,
        "confidence": round(confidence, 3),
        "transcript": transcript,
        "feedback": feedback,
        "next_review_days": next_days,
        "created_at": _now_iso(),
    }
    store.setdefault("recall_history", []).insert(0, entry)
    store["profile"]["streak_days"] = _compute_streak_days(store["recall_history"])
    store["profile"]["total_recalls"] = len(store["recall_history"])
    save_store(store)
    return {
        "entry": entry,
        "chapter": chapter,
        "book_retention": book["retention"],
        "next_review_days": next_days,
    }


def add_margin_note(
    *, book_id: str, text: str, page: str = "", source: str = "dictate"
) -> Dict[str, Any]:
    book, _, store = get_book_and_chapter(book_id)
    note = {
        "id": f"note-{uuid.uuid4().hex[:8]}",
        "page": page or "Note",
        "text": text,
        "source": source,
        "created_at": _now_iso(),
    }
    book.setdefault("margin_notes", []).insert(0, note)
    save_store(store)
    return note


def save_voice_bookmark(
    *,
    book_id: str,
    chapter_id: str,
    audio_bytes: bytes,
    ext: str,
    transcript: str,
) -> Optional[str]:
    """Save the reader's own winning recall clip on disk and attach metadata to the chapter."""
    if not audio_bytes:
        return None
    bm_dir = _active_bookmarks_dir()
    bm_dir.mkdir(parents=True, exist_ok=True)
    safe_ext = ext if ext in (".webm", ".mp3", ".wav", ".m4a", ".ogg") else ".webm"
    # Remove any previous clip for this chapter with a different extension.
    for old in bm_dir.glob(f"{chapter_id}.*"):
        old.unlink(missing_ok=True)
    dest = bm_dir / f"{chapter_id}{safe_ext}"
    dest.write_bytes(audio_bytes)

    _, chapter, store = get_book_and_chapter(book_id, chapter_id)
    if chapter is not None:
        url = f"/api/bookmarks/{chapter_id}"
        chapter["voice_bookmark"] = {
            "url": url,
            "transcript": transcript[:280],
            "recorded_at": _now_iso(),
        }
        save_store(store)
        return url
    return None


def find_voice_bookmark_path(chapter_id: str) -> Optional[Any]:
    bm_dir = _active_bookmarks_dir()
    if not bm_dir.exists():
        return None
    matches = sorted(bm_dir.glob(f"{chapter_id}.*"))
    return matches[0] if matches else None


def delete_book(book_id: str) -> None:
    store = load_store()
    target = next((b for b in store["books"] if b["id"] == book_id), None)
    if target is None:
        raise KeyError(f"Book '{book_id}' not found")
    for ch in target.get("chapters", []):
        bm = find_voice_bookmark_path(ch["id"])
        if bm is not None:
            bm.unlink(missing_ok=True)
    store["books"] = [b for b in store["books"] if b["id"] != book_id]
    store["recall_history"] = [
        r for r in store.get("recall_history", []) if r.get("book_id") != book_id
    ]
    if "explain_cache" in store:
        store["explain_cache"] = {
            k: v
            for k, v in store["explain_cache"].items()
            if v.get("book_id") != book_id
        }
    save_store(store)


def clear_sample_books() -> int:
    store = load_store()
    sample_books = [b for b in store["books"] if b.get("is_sample")]
    sample_ids = {b["id"] for b in sample_books}
    for b in sample_books:
        for ch in b.get("chapters", []):
            bm = find_voice_bookmark_path(ch["id"])
            if bm is not None:
                bm.unlink(missing_ok=True)
    store["books"] = [b for b in store["books"] if not b.get("is_sample")]
    store["recall_history"] = [
        r for r in store.get("recall_history", []) if r.get("book_id") not in sample_ids
    ]
    if "explain_cache" in store:
        store["explain_cache"] = {
            k: v
            for k, v in store["explain_cache"].items()
            if v.get("book_id") not in sample_ids
        }
    save_store(store)
    return len(sample_ids)


def _explain_cache_key(
    book_id: str, chapter_id: str, selected_line: str, language: str
) -> str:
    import hashlib

    norm_line = " ".join((selected_line or "").split()).strip().lower()
    raw = f"{book_id}::{chapter_id}::{language or 'auto'}::{norm_line}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def get_cached_explanation(
    book_id: str, chapter_id: str, selected_line: str, language: str
) -> Optional[Dict[str, Any]]:
    store = load_store()
    entry = store.get("explain_cache", {}).get(
        _explain_cache_key(book_id, chapter_id, selected_line, language)
    )
    if not entry:
        return None
    return entry.get("result")


def save_cached_explanation(
    book_id: str,
    chapter_id: str,
    selected_line: str,
    language: str,
    result: Dict[str, Any],
) -> None:
    store = load_store()
    cache = store.setdefault("explain_cache", {})
    key = _explain_cache_key(book_id, chapter_id, selected_line, language)
    cache[key] = {
        "book_id": book_id,
        "chapter_id": chapter_id,
        "result": result,
        "saved_at": _now_iso(),
    }
    save_store(store)


def restore_sample_books() -> int:
    """Restore any missing sample books without removing user-added books."""
    store = load_store()
    existing_ids = {b["id"] for b in store["books"]}
    seed_books = _seed_data()["books"]
    added = 0
    for sb in seed_books:
        if sb["id"] not in existing_ids:
            store["books"].append(sb)
            added += 1
    save_store(store)
    return added
