"""Central configuration for Kitaabie backend.

Reads SARVAM_API_KEY from the project-root .env file at runtime
without ever logging or exposing the secret value.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Dict

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
BOOKMARKS_DIR = DATA_DIR / "voice_bookmarks"
DB_PATH = DATA_DIR / "kitaabie_store.json"
ENV_PATH = PROJECT_ROOT / ".env"


def load_env_file(path: Path = ENV_PATH) -> None:
    """Minimal .env loader using only Python's standard library."""
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env_file()


def get_sarvam_api_key() -> str:
    """Return the configured Sarvam API key or raise a clear error."""
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise RuntimeError(
            "SARVAM_API_KEY is not set. Add it to .env in the project root."
        )
    return key


def has_sarvam_api_key() -> bool:
    return bool(os.environ.get("SARVAM_API_KEY", "").strip())


# Host personas for our 2-voice book show (verified Bulbul v4 Flash speakers).
# Every supported language maps two distinct, expressive voices: Host A (warm guide)
# and Host B (curious challenger/friend).
LANGUAGE_PROFILES: Dict[str, Dict[str, str]] = {
    "en-IN": {
        "label": "English",
        "native_label": "English",
        "tts_lang": "en-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "simran_en_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "dev_en_conversational",
        "coach_speaker": "sunny_en_social",
        "translate_mode": "modern-colloquial",
    },
    "hinglish": {
        "label": "Hinglish",
        "native_label": "Hinglish",
        "tts_lang": "hi-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "ishita_enhi_companion",
        "host_b_name": "Kabir",
        "host_b_speaker": "shubh_enhi_companion",
        "coach_speaker": "sunny_enhi_customer",
        "translate_mode": "code-mixed",
    },
    "hi-IN": {
        "label": "Hindi",
        "native_label": "हिन्दी",
        "tts_lang": "hi-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "ritu_hi_social_lively",
        "host_b_name": "Kabir",
        "host_b_speaker": "rahul_hi_conversational",
        "coach_speaker": "simran_hi_social_energetic",
        "translate_mode": "modern-colloquial",
    },
    "mr-IN": {
        "label": "Marathi",
        "native_label": "मराठी",
        "tts_lang": "mr-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "ishita_mr_conversational",
        "host_b_name": "Kabir",
        "host_b_speaker": "nilesh_mr_conversation",
        "coach_speaker": "ishita_mr_conversational",
        "translate_mode": "modern-colloquial",
    },
    "ta-IN": {
        "label": "Tamil",
        "native_label": "தமிழ்",
        "tts_lang": "ta-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "simran_en_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "dev_en_conversational",
        "coach_speaker": "sunny_en_social",
        "translate_mode": "modern-colloquial",
    },
    "gu-IN": {
        "label": "Gujarati",
        "native_label": "ગુજરાતી",
        "tts_lang": "gu-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "pooja_gu_conversational",
        "host_b_name": "Kabir",
        "host_b_speaker": "bhavik_gu_conversation",
        "coach_speaker": "pooja_gu_conversational",
        "translate_mode": "modern-colloquial",
    },
    "bn-IN": {
        "label": "Bengali",
        "native_label": "বাংলা",
        "tts_lang": "bn-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "roopa_bn_conversational",
        "host_b_name": "Kabir",
        "host_b_speaker": "arnab_bn_conversation",
        "coach_speaker": "roopa_bn_conversational",
        "translate_mode": "modern-colloquial",
    },
    "kn-IN": {
        "label": "Kannada",
        "native_label": "ಕನ್ನಡ",
        "tts_lang": "kn-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "chaitra_kn_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "chetan_kn_conversation",
        "coach_speaker": "chaitra_kn_conversation",
        "translate_mode": "modern-colloquial",
    },
    "te-IN": {
        "label": "Telugu",
        "native_label": "తెలుగు",
        "tts_lang": "te-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "kavitha_te_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "pooja_te_conversation",
        "coach_speaker": "kavitha_te_conversation",
        "translate_mode": "modern-colloquial",
    },
    "pa-IN": {
        "label": "Punjabi",
        "native_label": "ਪੰਜਾਬੀ",
        "tts_lang": "pa-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "anand_pa_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "harpreet_pa_narration",
        "coach_speaker": "anand_pa_conversation",
        "translate_mode": "modern-colloquial",
    },
    "ml-IN": {
        "label": "Malayalam",
        "native_label": "മലയാളം",
        "tts_lang": "ml-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "simran_en_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "dev_en_conversational",
        "coach_speaker": "sunny_en_social",
        "translate_mode": "modern-colloquial",
    },
    "od-IN": {
        "label": "Odia",
        "native_label": "ଓଡ଼ିଆ",
        "tts_lang": "od-IN",
        "host_a_name": "Meera",
        "host_a_speaker": "simran_en_conversation",
        "host_b_name": "Kabir",
        "host_b_speaker": "dev_en_conversational",
        "coach_speaker": "sunny_en_social",
        "translate_mode": "modern-colloquial",
    },
}

# Spaced repetition intervals (in days) driven by Sarvam Prism verdict.
SM2_INTERVALS = {
    "nailed_it": [1, 3, 7, 14, 30],
    "partial": [1, 2, 4, 8],
    "missed": [1],
    "misconception": [1],
}
