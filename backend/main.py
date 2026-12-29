"""FastAPI entrypoint for Kitaabie backend.

Run locally from the project root with:
    uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

from pathlib import Path
import re
import uuid
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import sarvam_service as sarvam
from . import store
from .config import LANGUAGE_PROFILES, PROJECT_ROOT, has_sarvam_api_key

app = FastAPI(title="Kitaabie API", version="1.0.0")

# Allow our Vite/React frontend (and local dev previews) to call this API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSION_COOKIE_NAME = "kitaabie_sid"
_VALID_SID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")


@app.middleware("http")
async def isolate_visitor_session(request: Request, call_next):
    """Give every browser its own private bookshelf via an HttpOnly cookie (no login)."""
    incoming_sid = request.cookies.get(SESSION_COOKIE_NAME)
    is_new = False
    if incoming_sid and _VALID_SID_RE.match(incoming_sid):
        sid = incoming_sid
    else:
        sid = f"u-{uuid.uuid4().hex}"
        is_new = True

    store.set_current_session(sid)
    try:
        response = await call_next(request)
    finally:
        store.set_current_session(None)

    if is_new:
        response.set_cookie(
            key=SESSION_COOKIE_NAME,
            value=sid,
            max_age=60 * 60 * 24 * 365,
            httponly=True,
            samesite="lax",
            path="/",
        )
    return response


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------

class ShowGenerateRequest(BaseModel):
    book_id: str
    chapter_id: str
    language: str = "hinglish"
    style: str = "debate"  # "debate" or "author"
    include_audio: bool = True


class TranslateRequest(BaseModel):
    text: str
    target_language: str = "hinglish"
    source_language: str = "auto"


class TextNoteRequest(BaseModel):
    book_id: str
    text: str
    page: str = ""


class ReadAloudRequest(BaseModel):
    book_id: str
    chapter_id: str
    language: str = "en-IN"
    include_audio: bool = True


class ExplainLineRequest(BaseModel):
    book_id: str
    chapter_id: str
    selected_line: str
    language: str = "auto"


# ---------------------------------------------------------------------------
# Health & Library
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "kitaabie-backend",
        "sarvam_key_configured": has_sarvam_api_key(),
        "languages": [
            {"code": code, "label": p["label"], "native_label": p["native_label"]}
            for code, p in LANGUAGE_PROFILES.items()
        ],
    }


@app.get("/api/library")
def get_library() -> dict:
    return store.list_books_summary()


@app.get("/api/books/{book_id}")
def get_book(book_id: str) -> dict:
    try:
        book, _, _ = store.get_book_and_chapter(book_id)
        return book
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.delete("/api/books/samples")
def clear_samples() -> dict:
    removed = store.clear_sample_books()
    return {"removed_count": removed}


@app.post("/api/books/restore-samples")
def restore_samples() -> dict:
    added = store.restore_sample_books()
    return {"added_count": added}


@app.delete("/api/books/{book_id}")
def remove_book(book_id: str) -> dict:
    try:
        store.delete_book(book_id)
        return {"deleted": book_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


# ---------------------------------------------------------------------------
# Ingest a book page photo / PDF (Document AI) OR pasted text
# ---------------------------------------------------------------------------

@app.post("/api/books/ingest")
async def ingest_book(
    file: Optional[UploadFile] = File(default=None),
    raw_text: str = Form(default=""),
    title: str = Form(default=""),
    author: str = Form(default=""),
    language: str = Form(default="en-IN"),
) -> dict:
    try:
        used_doc_ai = False
        if file is not None and file.filename:
            data = await file.read()
            if not data:
                raise HTTPException(status_code=400, detail="Uploaded file is empty.")
            content = sarvam.parse_document_bytes(
                file_bytes=data,
                filename=file.filename,
                content_type=file.content_type or "application/octet-stream",
                language=language if language != "hinglish" else "en-IN",
            )
            used_doc_ai = True
        elif raw_text.strip():
            content = raw_text.strip()
        else:
            raise HTTPException(
                status_code=400, detail="Upload a page photo/PDF or paste chapter text."
            )

        detected_chapters = sarvam.split_text_into_chapters(content)
        first_excerpt = detected_chapters[0]["content"] if detected_chapters else content
        meta = sarvam.structure_chapter_from_text(
            raw_text=first_excerpt, title_hint=title, author_hint=author
        )
        book = store.create_book_with_chapter(
            title=meta["title"],
            author=meta["author"],
            chapter_title=meta["chapter_title"],
            content=content,
            core_concepts=meta["core_concepts"],
            feynman_prompt=meta["feynman_prompt"],
            language=language,
            tag="Scanned" if used_doc_ai else "Pasted",
            extra_chapters=detected_chapters if detected_chapters else None,
        )
        return {
            "book": book,
            "used_doc_ai": used_doc_ai,
            "chapters_detected": len(book["chapters"]),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Ingest failed: {exc}")


# ---------------------------------------------------------------------------
# Book Show Studio — 2-host dialogue + Bulbul v4 Flash voices
# ---------------------------------------------------------------------------

@app.post("/api/show/generate")
def generate_show(req: ShowGenerateRequest) -> dict:
    try:
        book, chapter, _ = store.get_book_and_chapter(req.book_id, req.chapter_id)
        if chapter is None:
            raise HTTPException(status_code=404, detail="Chapter not found.")

        turns = sarvam.generate_dialogue_script(
            book_title=book["title"],
            author=book["author"],
            chapter_title=chapter["title"],
            content=chapter["content"],
            core_concepts=chapter.get("core_concepts", []),
            language=req.language,
            style=req.style,
        )

        # Synthesize each turn with its own expressive Bulbul persona voice.
        enriched: List[dict] = []
        for idx, turn in enumerate(turns):
            audio_b64 = None
            if req.include_audio:
                audio_b64 = sarvam.synthesize_speech_b64(
                    text=turn["text"], language=req.language, role=turn["role"]
                )
            enriched.append(
                {
                    "index": idx,
                    "role": turn["role"],
                    "speaker": turn["speaker"],
                    "text": turn["text"],
                    "audio_b64": audio_b64,
                }
            )

        return {
            "book_id": book["id"],
            "book_title": book["title"],
            "chapter_id": chapter["id"],
            "chapter_title": chapter["title"],
            "language": req.language,
            "style": req.style,
            "turns": enriched,
        }
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Show generation failed: {exc}")


# ---------------------------------------------------------------------------
# Live Barge-In Interruption — Saaras v4 -> Sarvam 105B -> Bulbul v4 Flash
# ---------------------------------------------------------------------------

@app.post("/api/show/interrupt")
async def interrupt_show(
    book_id: str = Form(...),
    chapter_id: str = Form(...),
    language: str = Form(default="auto"),
    interrupted_line: str = Form(default=""),
    question_text: str = Form(default=""),
    audio: Optional[UploadFile] = File(default=None),
) -> dict:
    try:
        book, chapter, _ = store.get_book_and_chapter(book_id, chapter_id)
        if chapter is None:
            raise HTTPException(status_code=404, detail="Chapter not found.")

        transcript = question_text.strip()
        audio_detected_lang: Optional[str] = None
        if audio is not None and audio.filename:
            raw_audio = await audio.read()
            if raw_audio:
                keyterms = [book["title"], book["author"], chapter["title"]]
                transcript, audio_detected_lang = sarvam.transcribe_voice(
                    audio_bytes=raw_audio,
                    filename=audio.filename,
                    content_type=audio.content_type or "audio/webm",
                    keyterms=keyterms,
                )

        if not transcript:
            raise HTTPException(
                status_code=400, detail="Couldn't hear a question — try again!"
            )

        mirror_lang, script_code = sarvam.resolve_mirror_language(
            requested_language=language,
            user_text=transcript,
            audio_detected_lang=audio_detected_lang,
            fallback=book.get("language", "en-IN"),
        )

        reply_text = sarvam.generate_barge_in_reply(
            book_title=book["title"],
            chapter_title=chapter["title"],
            content=chapter["content"],
            interrupted_line=interrupted_line,
            user_question=transcript,
            language=mirror_lang,
            script_code=script_code,
        )
        reply_audio_b64 = sarvam.synthesize_speech_b64(
            text=reply_text, language=mirror_lang, role="host_a"
        )
        profile = LANGUAGE_PROFILES.get(mirror_lang, LANGUAGE_PROFILES["en-IN"])
        return {
            "question_transcript": transcript,
            "detected_language": audio_detected_lang or mirror_lang,
            "mirrored_language": mirror_lang,
            "script_code": script_code,
            "speaker": profile["host_a_name"],
            "reply_text": reply_text,
            "reply_audio_b64": reply_audio_b64,
        }
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Interruption failed: {exc}")


# ---------------------------------------------------------------------------
# Feynman Recall Arena — Saaras v4 -> Sarvam Prism -> 105B Coach -> Bulbul
# ---------------------------------------------------------------------------

@app.post("/api/recall/evaluate")
async def evaluate_recall(
    book_id: str = Form(...),
    chapter_id: str = Form(...),
    language: str = Form(default="auto"),
    explanation_text: str = Form(default=""),
    audio: Optional[UploadFile] = File(default=None),
) -> dict:
    try:
        book, chapter, _ = store.get_book_and_chapter(book_id, chapter_id)
        if chapter is None:
            raise HTTPException(status_code=404, detail="Chapter not found.")

        transcript = explanation_text.strip()
        raw_audio = b""
        audio_ext = ".webm"
        audio_detected_lang: Optional[str] = None
        if audio is not None and audio.filename:
            raw_audio = await audio.read()
            audio_ext = Path(audio.filename).suffix.lower() or ".webm"
            if raw_audio:
                keyterms = [book["title"], chapter["title"]]
                transcript, audio_detected_lang = sarvam.transcribe_voice(
                    audio_bytes=raw_audio,
                    filename=audio.filename,
                    content_type=audio.content_type or "audio/webm",
                    keyterms=keyterms,
                )

        if not transcript:
            raise HTTPException(
                status_code=400, detail="Speak or type your explanation first."
            )

        mirror_lang, script_code = sarvam.resolve_mirror_language(
            requested_language=language,
            user_text=transcript,
            audio_detected_lang=audio_detected_lang,
            fallback=book.get("language", "en-IN"),
        )

        evaluation = sarvam.evaluate_recall_with_prism(
            chapter_title=chapter["title"],
            core_concepts=chapter.get("core_concepts", []),
            feynman_prompt=chapter.get("feynman_prompt", ""),
            user_explanation=transcript,
            language=mirror_lang,
            script_code=script_code,
        )
        feedback_audio_b64 = sarvam.synthesize_speech_b64(
            text=evaluation["feedback"], language=mirror_lang, role="coach"
        )
        saved = store.record_recall_result(
            book_id=book_id,
            chapter_id=chapter_id,
            verdict=evaluation["verdict"],
            score=evaluation["score"],
            confidence=evaluation["confidence"],
            transcript=transcript,
            feedback=evaluation["feedback"],
        )

        # Save the reader's own winning clip as a Voice Bookmark on this chapter!
        voice_bookmark_url = None
        if raw_audio and evaluation["verdict"] in ("nailed_it", "partial"):
            voice_bookmark_url = store.save_voice_bookmark(
                book_id=book_id,
                chapter_id=chapter_id,
                audio_bytes=raw_audio,
                ext=audio_ext,
                transcript=transcript,
            )

        return {
            "transcript": transcript,
            "mirrored_language": mirror_lang,
            "script_code": script_code,
            "verdict": evaluation["verdict"],
            "score": evaluation["score"],
            "confidence": evaluation["confidence"],
            "probabilities": evaluation["probabilities"],
            "used_example": evaluation["used_example"],
            "feedback": evaluation["feedback"],
            "feedback_audio_b64": feedback_audio_b64,
            "next_review_days": saved["next_review_days"],
            "chapter": saved["chapter"],
            "book_retention": saved["book_retention"],
            "voice_bookmark_url": voice_bookmark_url,
        }
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Recall evaluation failed: {exc}")


# ---------------------------------------------------------------------------
# Voice Margin Notes (Dictate) & Colloquial Translation (Mayura)
# ---------------------------------------------------------------------------

@app.post("/api/notes/dictate")
async def create_dictated_note(
    book_id: str = Form(...),
    page: str = Form(default=""),
    audio: UploadFile = File(...),
) -> dict:
    try:
        raw_audio = await audio.read()
        if not raw_audio:
            raise HTTPException(status_code=400, detail="Audio clip is empty.")
        clean_text, lang = sarvam.dictate_margin_note(
            audio_bytes=raw_audio,
            filename=audio.filename or "note.webm",
            content_type=audio.content_type or "audio/webm",
        )
        note = store.add_margin_note(
            book_id=book_id, text=clean_text, page=page, source="dictate"
        )
        return {"note": note, "detected_language": lang}
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Dictation failed: {exc}")


@app.post("/api/notes/text")
def create_text_note(req: TextNoteRequest) -> dict:
    try:
        note = store.add_margin_note(
            book_id=req.book_id, text=req.text.strip(), page=req.page, source="typed"
        )
        return {"note": note}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/translate")
def translate_text(req: TranslateRequest) -> dict:
    try:
        translated = sarvam.translate_colloquial(
            text=req.text,
            target_language=req.target_language,
            source_language=req.source_language,
        )
        return {"translated_text": translated, "target_language": req.target_language}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Translation failed: {exc}")


# ---------------------------------------------------------------------------
# Living Page: Read Aloud, Explain Selected Line, & Voice Bookmarks
# ---------------------------------------------------------------------------

@app.post("/api/show/read-aloud")
def read_aloud_page(req: ReadAloudRequest) -> dict:
    try:
        book, chapter, _ = store.get_book_and_chapter(req.book_id, req.chapter_id)
        if chapter is None:
            raise HTTPException(status_code=404, detail="Chapter not found.")
        segments = sarvam.generate_read_aloud_segments(
            content=chapter["content"],
            language=req.language,
            source_language=book.get("language", "en-IN"),
            include_audio=req.include_audio,
        )
        return {
            "book_id": book["id"],
            "chapter_id": chapter["id"],
            "chapter_title": chapter["title"],
            "language": req.language,
            "segments": segments,
        }
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Read aloud failed: {exc}")


@app.post("/api/page/explain")
def explain_page_line(req: ExplainLineRequest) -> dict:
    try:
        book, chapter, _ = store.get_book_and_chapter(req.book_id, req.chapter_id)
        if chapter is None:
            raise HTTPException(status_code=404, detail="Chapter not found.")
        line = req.selected_line.strip()
        if not line:
            raise HTTPException(status_code=400, detail="Select a sentence first.")

        cached = store.get_cached_explanation(
            book_id=book["id"],
            chapter_id=chapter["id"],
            selected_line=line,
            language=req.language,
        )
        if cached is not None:
            return {**cached, "cached": True}

        result = sarvam.explain_selected_line(
            book_title=book["title"],
            chapter_title=chapter["title"],
            selected_line=line,
            chapter_content=chapter["content"],
            language=req.language,
        )
        store.save_cached_explanation(
            book_id=book["id"],
            chapter_id=chapter["id"],
            selected_line=line,
            language=req.language,
            result=result,
        )
        return {**result, "cached": False}
    except HTTPException:
        raise
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Explain failed: {exc}")


@app.get("/api/bookmarks/{chapter_id}")
def get_voice_bookmark(chapter_id: str):
    path = store.find_voice_bookmark_path(chapter_id)
    if path is None or not path.exists():
        raise HTTPException(status_code=404, detail="No voice bookmark saved yet.")
    return FileResponse(path)


# Serve Kitaabie's responsive open-book web UI from /web when present.
WEB_DIR = PROJECT_ROOT / "web"
if WEB_DIR.exists():
    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")
