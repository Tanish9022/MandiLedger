"""Optional server-side speech-to-text interface. Falls back cleanly when STT_API_KEY is unset."""
import os
from typing import Protocol


class STTProvider(Protocol):
    def transcribe(self, audio_bytes: bytes, language: str = "mr-IN") -> dict:
        """Return {'text': str, 'confidence': float} from raw audio bytes."""
        ...


class BrowserFallbackSTTProvider:
    """Placeholder provider used when STT_API_KEY is not configured."""

    def transcribe(self, audio_bytes: bytes, language: str = "mr-IN") -> dict:
        raise RuntimeError("STT_API_KEY is not configured; use browser speech recognition.")


class ConfiguredSTTProvider:
    """Server-side STT provider backed by STT_API_KEY."""

    def __init__(self, api_key: str):
        self.api_key = api_key

    def transcribe(self, audio_bytes: bytes, language: str = "mr-IN") -> dict:
        raise NotImplementedError("Connect your external STT HTTP client here using self.api_key.")


def is_configured() -> bool:
    return bool(os.environ.get("STT_API_KEY", "").strip())


def status_info() -> dict:
    configured = is_configured()
    return {
        "configured": configured,
        "message": "Server speech-to-text ready" if configured else "key not set, using browser speech recognition",
    }


def get_provider() -> STTProvider:
    key = os.environ.get("STT_API_KEY", "").strip()
    if key:
        return ConfiguredSTTProvider(key)
    return BrowserFallbackSTTProvider()

