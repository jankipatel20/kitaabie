"""Unified Sarvam AI service layer for Kitaabie.

Wraps every Sarvam product we use in one clean, readable module:
  1. Document AI (doc_ai)          -> Snap book pages & upload PDFs
  2. Sarvam 105B (chat)            -> Structure chapters, dialogue scripts, feedback
  3. Mayura (text.translate)       -> Warm colloquial Indian-language adaptation
  4. Bulbul v4 Flash (TTS)         -> Distinct expressive 2-host & coach voices
  5. Saaras v4 (STT)               -> Hinglish & regional voice input (barge-in / recall)
  6. Sarvam Prism (decisions)      -> Instant calibrated Feynman recall grading
  7. Dictate (dictate.transcribe)  -> Cleanly formatted voice margin notes
"""

from __future__ import annotations

import json
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from sarvamai import SarvamAI

from .config import LANGUAGE_PROFILES, get_sarvam_api_key

_client: Optional[SarvamAI] = None


def get_client() -> SarvamAI:
    """Create the Sarvam SDK client lazily using SARVAM_API_KEY from .env."""
    global _client
    if _client is None:
        _client = SarvamAI(api_subscription_key=get_sarvam_api_key())
    return _client


def _get_profile(lang_key: str) -> Dict[str, str]:
    if lang_key in LANGUAGE_PROFILES:
        return LANGUAGE_PROFILES[lang_key]
    return LANGUAGE_PROFILES["en-IN"]


def detect_language_and_script(
    text: str, fallback: str = "en-IN"
) -> Tuple[str, str]:
    """Use Sarvam's built-in language detector to identify both language & script.

    Example: "bhai aa habit mast che" -> ("gu-IN", "Latn") so we know it's Gujlish
    and can mirror the reader's exact style with zero toggles!
    """
    sample = (text or "").strip()[:500]
    if not sample:
        return fallback, "Latn"
    try:
        resp = get_client().text.identify_language(input=sample)
        lang = resp.language_code or fallback
        script = resp.script_code or "Latn"
        if lang not in LANGUAGE_PROFILES:
            lang = fallback if fallback in LANGUAGE_PROFILES else "en-IN"
        return lang, script
    except Exception:
        return (fallback if fallback in LANGUAGE_PROFILES else "en-IN"), "Latn"


def resolve_mirror_language(
    *,
    requested_language: str,
    user_text: str,
    audio_detected_lang: Optional[str] = None,
    fallback: str = "en-IN",
) -> Tuple[str, str]:
    """Return (language_key, script_code) to mirror the user naturally.

    - If the caller passed language="auto", we detect from audio (Saaras v4) and/or
      text (identify_language) so Gujlish/Hinglish/Tanglish/English just works.
    - If the caller passed an explicit language, we honor it directly.
    """
    if requested_language and requested_language != "auto":
        return (
            requested_language
            if requested_language in LANGUAGE_PROFILES
            else fallback,
            "Latn" if requested_language in ("en-IN", "hinglish") else "Native",
        )

    detected_text_lang, script_code = detect_language_and_script(
        user_text, fallback=audio_detected_lang or fallback
    )
    if audio_detected_lang and audio_detected_lang in LANGUAGE_PROFILES:
        # Trust Saaras audio detection if text detector only returned English for
        # short Romanized code-mixed utterances (e.g., "bro aa concept explain kar").
        if detected_text_lang == "en-IN" and audio_detected_lang != "en-IN":
            return audio_detected_lang, script_code
    return detected_text_lang, script_code


def _extract_json(raw_text: str) -> Any:
    """Parse JSON safely even if the LLM wraps it in ```json fences."""
    cleaned = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        # Fallback: locate the outermost JSON object or array.
        obj_match = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])", cleaned)
        if obj_match:
            return json.loads(obj_match.group(1))
        raise


# ---------------------------------------------------------------------------
# 1. Document AI — Parse book pages & PDFs (English + Indic scripts)
# ---------------------------------------------------------------------------

def parse_document_bytes(
    file_bytes: bytes,
    filename: str,
    content_type: str = "application/octet-stream",
    language: Optional[str] = None,
    poll_timeout_s: int = 90,
) -> str:
    """Upload a book page photo or PDF to Sarvam Doc AI and return reading-order text."""
    client = get_client()
    job = client.doc_ai.parse(
        file=[(filename, file_bytes, content_type)],
        language=language or "en-IN",
        output_format="md",
        content_type="mixed",
        auto_orient=True,
    )

    deadline = time.time() + poll_timeout_s
    while time.time() < deadline:
        status_resp = client.doc_ai.get_status(job.job_id)
        if status_resp.status in ("completed", "partially_completed"):
            break
        if status_resp.status in ("failed", "rejected"):
            raise RuntimeError(f"Document AI job failed: {status_resp.error}")
        time.sleep(1.5)
    else:
        raise TimeoutError("Document AI took too long to parse the page.")

    results = client.doc_ai.get_results(job.job_id, format="json")
    chunks: List[str] = []
    if getattr(results, "documents", None):
        for doc in results.documents:
            for page in doc.pages or []:
                blocks = sorted(
                    page.blocks or [], key=lambda b: b.reading_order or 0
                )
                for block in blocks:
                    if block.text:
                        chunks.append(block.text.strip())
    extracted = "\n\n".join(chunks).strip()
    if not extracted:
        raise RuntimeError("No readable text was extracted from this document.")
    return extracted


# ---------------------------------------------------------------------------
# 2. Automatic Chapter Splitter + Sarvam 105B structuring & dialogue
# ---------------------------------------------------------------------------

_CHAPTER_HEADING_RE = re.compile(
    r"^\s*(?:#{1,3}\s*)?"
    r"((?:chapter|chap\.?|part|book|section|prologue|epilogue|preface|अध्याय|प्रकरण)\s*"
    r"(?:\d+|[IVXLCDM]+)?(?:\s*[:.\-–—]\s*.*)?)"
    r"\s*$",
    re.IGNORECASE,
)


def split_text_into_chapters(raw_text: str) -> List[Dict[str, str]]:
    """Split a full-length PDF/novel into real chapters when headings are present."""
    lines = (raw_text or "").splitlines()
    chapters: List[Dict[str, str]] = []
    cur_title: Optional[str] = None
    cur_lines: List[str] = []

    def _flush() -> None:
        body = "\n".join(cur_lines).strip()
        if len(body) >= 80:
            chapters.append({"title": cur_title or "Opening", "content": body})

    for line in lines:
        stripped = line.strip()
        # Ignore overly long sentences that merely start with the word "Chapter"
        if 3 <= len(stripped) <= 90 and _CHAPTER_HEADING_RE.match(stripped):
            _flush()
            cur_title = re.sub(r"^#{1,3}\s*", "", stripped).strip()
            cur_lines = []
        else:
            cur_lines.append(line)
    _flush()

    # Keep single chapter if no reliable chapter headings were detected.
    if len(chapters) < 2:
        return []
    return chapters[:80]


def structure_chapter_from_text(
    raw_text: str, title_hint: str = "", author_hint: str = ""
) -> Dict[str, Any]:
    """Use Sarvam 105B to distill raw page/chapter text into structured study metadata."""
    client = get_client()
    prompt = (
        "Analyze this book excerpt and return ONLY valid JSON with these keys:\n"
        '  "title": book title (guess cleanly if missing, or use hint),\n'
        '  "author": author name (or "Unknown" if not stated),\n'
        '  "chapter_title": concise catchy title for this excerpt,\n'
        '  "core_concepts": list of exactly 3 sharp bullet concepts,\n'
        '  "feynman_prompt": one conversational real-world question asking the reader '
        "to teach this concept back in their own words.\n\n"
        f"Title hint: {title_hint or 'none'}\n"
        f"Author hint: {author_hint or 'none'}\n\n"
        f"Excerpt:\n{raw_text[:6000]}"
    )
    resp = client.chat.completions(
        model="sarvam-105b",
        messages=[
            {
                "role": "system",
                "content": "You are a precise reading-science editor. Return strictly valid JSON only.",
            },
            {"role": "user", "content": prompt},
        ],
        temperature=0.3,
        max_tokens=700,
    )
    parsed = _extract_json(resp.choices[0].message.content or "{}")
    return {
        "title": str(parsed.get("title") or title_hint or "Untitled Book").strip(),
        "author": str(parsed.get("author") or author_hint or "Unknown").strip(),
        "chapter_title": str(parsed.get("chapter_title") or "Chapter Notes").strip(),
        "core_concepts": [str(c) for c in parsed.get("core_concepts", [])][:4]
        or ["Key idea extracted from your uploaded pages."],
        "feynman_prompt": str(
            parsed.get("feynman_prompt")
            or "Explain the main idea from this excerpt to a friend in 30 seconds."
        ).strip(),
    }


def generate_dialogue_script(
    *,
    book_title: str,
    author: str,
    chapter_title: str,
    content: str,
    core_concepts: List[str],
    language: str = "hinglish",
    style: str = "debate",
) -> List[Dict[str, str]]:
    """Generate a lively 6-turn 2-host audio script using Sarvam 105B Conversations."""
    client = get_client()
    profile = _get_profile(language)
    host_a = profile["host_a_name"]
    host_b = profile["host_b_name"]

    if language == "hinglish":
        lang_instruction = (
            "Write in natural, crisp Hinglish (Roman script, everyday Indian phrasing "
            "like friends chatting over chai). Keep common English words natural."
        )
    elif language == "en-IN":
        lang_instruction = (
            "Write in warm, natural Indian English—conversational, zero textbook stiffness."
        )
    else:
        lang_instruction = (
            f"Write naturally in everyday spoken {profile['label']}—the way real friends "
            "talk over chai in India today (NOT stiff formal/textbook prose). Let common "
            "English concepts like habit, compounding, goal, system, or money blend in "
            "naturally whenever that sounds more authentic. Use native script for "
            f"{profile['label']} words so TTS pronunciation sounds great."
        )

    if style == "author":
        role_desc = (
            f"{host_a} is playing the author ({author}) defending the big idea. "
            f"{host_b} is a skeptical Indian reader poking holes and asking practical questions."
        )
    else:
        role_desc = (
            f"{host_a} explains the book's big idea with a relatable everyday Indian example "
            f"(chai, metro, cricket, UPI, hostel, or startup). {host_b} pushes back curiously "
            "and asks the questions the listener is silently thinking."
        )

    prompt = (
        f"Book: {book_title} by {author}\n"
        f"Chapter: {chapter_title}\n"
        f"Core concepts: {json.dumps(core_concepts)}\n"
        f"Excerpt: {content[:3500]}\n\n"
        f"Format: {role_desc}\n"
        f"Language rule: {lang_instruction}\n\n"
        "Create a tight 6-turn dialogue (alternating host_a and host_b). "
        "Each turn MUST be 1-2 short punchy spoken sentences (under 30 words) so it feels "
        "snappy when spoken aloud. End with a mini challenge inviting the listener to teach it back.\n\n"
        'Return ONLY a valid JSON array like:\n'
        '[{"role": "host_a", "speaker": "' + host_a + '", "text": "..."}, '
        '{"role": "host_b", "speaker": "' + host_b + '", "text": "..."}]'
    )

    resp = client.chat.completions(
        model="sarvam-105b-conversations",
        messages=[
            {
                "role": "system",
                "content": (
                    "You write brilliant, natural, short-form book discussion audio scripts. "
                    "Return strictly a JSON array, nothing else."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        temperature=0.75,
        max_tokens=1000,
    )
    raw = _extract_json(resp.choices[0].message.content or "[]")
    turns: List[Dict[str, str]] = []
    for idx, item in enumerate(raw[:8]):
        role = item.get("role") if item.get("role") in ("host_a", "host_b") else (
            "host_a" if idx % 2 == 0 else "host_b"
        )
        speaker_name = host_a if role == "host_a" else host_b
        text = str(item.get("text", "")).strip()
        if text:
            turns.append({"role": role, "speaker": speaker_name, "text": text})

    if not turns:
        raise RuntimeError("Could not generate dialogue turns from Sarvam 105B.")
    return turns


def generate_barge_in_reply(
    *,
    book_title: str,
    chapter_title: str,
    content: str,
    interrupted_line: str,
    user_question: str,
    language: str = "en-IN",
    script_code: str = "Latn",
) -> str:
    """Answer a listener who interrupted the audio show mid-sentence, mirroring their exact vibe."""
    client = get_client()
    profile = _get_profile(language)
    if language == "hinglish":
        lang_hint = "Reply in friendly natural Hinglish (Roman script)."
    elif script_code == "Latn" and language != "en-IN":
        lang_hint = (
            f"The listener used code-mixed {profile['label']}+English in Roman script. "
            f"Mirror that exact natural {profile['label']}-English code-mixed style in Roman script!"
        )
    else:
        lang_hint = (
            f"Mirror the listener's exact language and natural code-mixing style "
            f"(detected: {profile['label']}). Keep everyday English terms natural if they mixed them in."
        )

    resp = client.chat.completions(
        model="sarvam-105b-conversations",
        messages=[
            {
                "role": "system",
                "content": (
                    f"You are {profile['host_a_name']}, co-host of the Kitaabie book show. "
                    f"The listener just interrupted mid-sentence during '{book_title} — {chapter_title}'! "
                    "Acknowledge their interruption warmly in 2-3 words, answer directly using a vivid "
                    "everyday example, and end with a tiny transition back to the show. "
                    "Never comment on or police the listener's language—just mirror it seamlessly. "
                    f"Keep the total reply under 55 words. {lang_hint}"
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Line where they interrupted: \"{interrupted_line}\"\n"
                    f"Chapter context: {content[:2000]}\n"
                    f"Listener's interruption: \"{user_question}\""
                ),
            },
        ],
        temperature=0.7,
        max_tokens=220,
    )
    return (resp.choices[0].message.content or "").strip()


# ---------------------------------------------------------------------------
# 3. Mayura — Colloquial translation for seamless Indian-language learning
# ---------------------------------------------------------------------------

def translate_colloquial(
    text: str, target_language: str, source_language: str = "auto"
) -> str:
    """Translate text colloquially using Sarvam Mayura (mayura:v1)."""
    client = get_client()
    profile = _get_profile(target_language)
    target_code = profile["tts_lang"]
    mode = profile.get("translate_mode", "modern-colloquial")

    resp = client.text.translate(
        input=text[:1000],
        source_language_code=source_language,
        target_language_code=target_code,
        mode=mode,
        model="mayura:v1",
        output_script="roman" if target_language == "hinglish" else "fully-native",
    )
    return resp.translated_text


# ---------------------------------------------------------------------------
# 4. Bulbul v4 Flash — Expressive persona TTS (returns base64 audio)
# ---------------------------------------------------------------------------

def synthesize_speech_b64(
    text: str, language: str = "hinglish", role: str = "host_a"
) -> str:
    """Convert text into base64-encoded MP3 speech using Bulbul v4 Flash."""
    client = get_client()
    profile = _get_profile(language)
    speaker_key = {
        "host_a": "host_a_speaker",
        "host_b": "host_b_speaker",
        "coach": "coach_speaker",
    }.get(role, "host_a_speaker")

    resp = client.text_to_speech.convert(
        text=text[:1500],
        language_code=profile["tts_lang"],
        speaker=profile[speaker_key],
        model="bulbul:v4-flash",
        output_audio_codec="mp3",
        pace=1.08,
        temperature=0.82,
        enable_preprocessing=True,
        enable_cached_responses=False,
    )
    if not resp.audios:
        raise RuntimeError("Bulbul returned no audio.")
    return resp.audios[0]


def _clean_audio_mime(content_type: str) -> str:
    """Strip ';codecs=opus' parameters that browsers append to MediaRecorder blobs."""
    base = (content_type or "audio/webm").split(";", 1)[0].strip().lower()
    return base or "audio/webm"


# ---------------------------------------------------------------------------
# 5. Saaras v4 — Code-mixed voice input (barge-in & Feynman teach-back)
# ---------------------------------------------------------------------------

def transcribe_voice(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    content_type: str = "audio/webm",
    keyterms: Optional[List[str]] = None,
) -> Tuple[str, str]:
    """Transcribe Hinglish or regional-language speech via Saaras v4 (codemix mode)."""
    client = get_client()
    clean_mime = _clean_audio_mime(content_type)
    resp = client.speech_to_text.transcribe(
        file=(filename, audio_bytes, clean_mime),
        model="saaras:v4",
        mode="codemix",
        language_code="unknown",
        keyterms=keyterms[:25] if keyterms else None,
    )
    return resp.transcript.strip(), (resp.language_code or "en-IN")


# ---------------------------------------------------------------------------
# 6. Sarvam Prism — Instant calibrated Feynman recall evaluation
# ---------------------------------------------------------------------------

def evaluate_recall_with_prism(
    *,
    chapter_title: str,
    core_concepts: List[str],
    feynman_prompt: str,
    user_explanation: str,
    language: str = "en-IN",
    script_code: str = "Latn",
) -> Dict[str, Any]:
    """Grade the user's spoken teach-back using Sarvam Prism (one forward pass!)
    and pair it with warm, actionable coaching feedback from Sarvam 105B.
    """
    client = get_client()
    state = {
        "chapter": chapter_title,
        "core_concepts_to_cover": core_concepts,
        "question_asked": feynman_prompt,
        "reader_explanation": user_explanation,
    }

    prism_resp = client.decisions.create(
        model="sarvam-prism",
        state=state,
        questions={
            "verdict": {
                "type": "choice",
                "instructions": (
                    "Evaluate how accurately and completely the reader explained the "
                    "chapter's core concepts in their own words (Hinglish and informal "
                    "language are totally valid). Pick the single best verdict."
                ),
                "criteria": {
                    "nailed_it": "Explained most or all core concepts accurately in their own words.",
                    "partial": "Got the main vibe right, but missed at least one important nuance or concept.",
                    "missed": "Too vague, off-topic, or failed to explain the core idea.",
                    "misconception": "Stated something factually opposite or misleading about the concept.",
                },
            },
            "mastery": {
                "type": "score",
                "instructions": "Rate the reader's conceptual mastery from 0 (none) to 3 (strong).",
                "criteria": ["missed", "fuzzy", "solid", "mastered"],
            },
            "used_example": {
                "type": "noul",
                "instructions": "Did the reader include an example, story, or analogy?",
            },
        },
    )

    verdict_ans = prism_resp.answers["verdict"]
    mastery_ans = prism_resp.answers["mastery"]
    example_ans = prism_resp.answers["used_example"]

    verdict = getattr(verdict_ans, "choice", "partial")
    confidence = float(getattr(verdict_ans, "confidence", 0.7))
    probabilities = dict(getattr(verdict_ans, "probabilities", {}))
    # Map 0..3 ordinal score to a crisp 0..100 retention score.
    raw_score = float(getattr(mastery_ans, "score", 1.5))
    score_100 = max(10, min(100, round((raw_score / 3.0) * 100)))
    used_example = float(getattr(example_ans, "noul", 0.0)) >= 0.5

    # Warm coaching reply grounded in Prism's exact verdict, mirroring the reader's style.
    profile = _get_profile(language)
    if language == "hinglish":
        lang_hint = "Respond in encouraging, sharp Hinglish (Roman script)."
    elif script_code == "Latn" and language != "en-IN":
        lang_hint = (
            f"The reader used code-mixed {profile['label']}+English in Roman script. "
            f"Mirror that exact warm {profile['label']}-English style in Roman script!"
        )
    else:
        lang_hint = (
            f"Mirror the reader's exact language and natural code-mixing style "
            f"(detected: {profile['label']}). Keep everyday English terms natural if they used them."
        )
    coach_resp = client.chat.completions(
        model="sarvam-105b-conversations",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are Kitaabie's warm Feynman recall coach. Give crisp spoken feedback "
                    "under 55 words: (1) praise what they got right, (2) point out the exact "
                    "concept/nuance they missed (if any), and (3) give one tiny memorable hook. "
                    "Never comment on their language choice—just mirror it seamlessly. "
                    f"{lang_hint}"
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Chapter: {chapter_title}\n"
                    f"Core concepts: {json.dumps(core_concepts)}\n"
                    f"Reader said: \"{user_explanation}\"\n"
                    f"Prism verdict: {verdict} (score {score_100}/100, used_example={used_example})"
                ),
            },
        ],
        temperature=0.6,
        max_tokens=200,
    )
    feedback = (coach_resp.choices[0].message.content or "").strip()

    return {
        "verdict": verdict,
        "score": score_100,
        "confidence": confidence,
        "probabilities": probabilities,
        "used_example": used_example,
        "feedback": feedback,
    }


# ---------------------------------------------------------------------------
# 8. Living Page Helpers — Read Aloud (line-by-line) & Explain Selected Line
# ---------------------------------------------------------------------------

def split_into_page_lines(text: str) -> List[str]:
    """Split a book chapter into crisp readable sentences for golden highlight tracking."""
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return []
    parts = re.split(r"(?<=[.!?।])\s+", cleaned)
    lines: List[str] = []
    for part in parts:
        chunk = part.strip()
        if chunk:
            lines.append(chunk)
    return lines


def generate_read_aloud_segments(
    *,
    content: str,
    language: str = "en-IN",
    source_language: str = "en-IN",
    include_audio: bool = True,
) -> List[Dict[str, Any]]:
    """Narrate the actual book page sentence-by-sentence with Bulbul v4 Flash.

    If the user chooses a different language than the book's original language,
    Mayura colloquially adapts each sentence first so it reads naturally aloud.
    """
    raw_lines = split_into_page_lines(content)[:12]
    segments: List[Dict[str, Any]] = []
    needs_translate = (
        language != source_language
        and language in LANGUAGE_PROFILES
        and not (language == "en-IN" and source_language == "en-IN")
    )

    for idx, original_line in enumerate(raw_lines):
        spoken_line = original_line
        if needs_translate:
            try:
                spoken_line = translate_colloquial(
                    text=original_line,
                    target_language=language,
                    source_language="auto",
                )
            except Exception:
                spoken_line = original_line

        audio_b64 = None
        if include_audio:
            audio_b64 = synthesize_speech_b64(
                text=spoken_line, language=language, role="host_a"
            )
        segments.append(
            {
                "index": idx,
                "original_text": original_line,
                "spoken_text": spoken_line,
                "audio_b64": audio_b64,
            }
        )
    return segments


def explain_selected_line(
    *,
    book_title: str,
    chapter_title: str,
    selected_line: str,
    chapter_content: str,
    language: str = "auto",
) -> Dict[str, Any]:
    """Explain a single confusing sentence right in the page margin (zero toggle)."""
    mirror_lang, script_code = resolve_mirror_language(
        requested_language=language,
        user_text=selected_line,
        fallback="en-IN",
    )
    profile = _get_profile(mirror_lang)
    client = get_client()

    if mirror_lang == "hinglish":
        lang_hint = "Write in warm, super-clear Hinglish (Roman script)."
    elif script_code == "Latn" and mirror_lang != "en-IN":
        lang_hint = (
            f"Write in warm everyday {profile['label']}+English code-mixed Roman script."
        )
    else:
        lang_hint = (
            f"Write in warm everyday spoken {profile['label']} "
            "(mix common English terms naturally when clearer)."
        )

    resp = client.chat.completions(
        model="sarvam-105b-conversations",
        messages=[
            {
                "role": "system",
                "content": (
                    f"You are a thoughtful reading companion sitting beside someone reading "
                    f"'{book_title} — {chapter_title}'. Explain the highlighted sentence in "
                    "plain, vivid words with ONE tiny relatable example. Keep it under 40 words "
                    f"so it fits comfortably like a neat pencil margin note. {lang_hint}"
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Highlighted line: \"{selected_line}\"\n"
                    f"Surrounding page context: {chapter_content[:1500]}"
                ),
            },
        ],
        temperature=0.6,
        max_tokens=160,
    )
    explanation = (resp.choices[0].message.content or "").strip()
    return {
        "selected_line": selected_line,
        "explanation": explanation,
        "mirrored_language": mirror_lang,
        "script_code": script_code,
    }


# ---------------------------------------------------------------------------
# 7. Dictate — Cleanly formatted voice margin notes
# ---------------------------------------------------------------------------

def dictate_margin_note(
    audio_bytes: bytes,
    filename: str = "note.webm",
    content_type: str = "audio/webm",
) -> Tuple[str, str]:
    """Turn a quick spoken margin note into cleanly punctuated ready-to-save text."""
    client = get_client()
    clean_mime = _clean_audio_mime(content_type)
    resp = client.dictate.transcribe(
        file=(filename, audio_bytes, clean_mime),
    )
    clean_text = (resp.text or resp.transcript or "").strip()
    return clean_text, (resp.language_code or "en-IN")
