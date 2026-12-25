import os
from pathlib import Path

from sarvamai import SarvamAI


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def main() -> None:
    load_env(Path(__file__).resolve().parent / ".env")
    api_key = os.environ.get("SARVAM_API_KEY")
    if not api_key:
        raise SystemExit("Missing SARVAM_API_KEY in .env")

    client = SarvamAI(api_subscription_key=api_key)
    response = client.chat.completions(
        model="sarvam-105b-conversations",
        messages=[
            {"role": "user", "content": "Say hello in one short friendly Hinglish line!"}
        ],
        max_tokens=100,
    )
    print(response.choices[0].message.content)


if __name__ == "__main__":
    main()
