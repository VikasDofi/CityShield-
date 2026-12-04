from __future__ import annotations

import logging
import re
from logging.handlers import RotatingFileHandler
from pathlib import Path

BACKEND_LOGS_DIR = Path(__file__).resolve().parent.parent.parent / "logs"

SECRET_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_\-]{10,}"),
    re.compile(r"Bearer\s+[A-Za-z0-9._\-]+", re.IGNORECASE),
    re.compile(r"(OPENAI_API_KEY=)[^\s]+", re.IGNORECASE),
    re.compile(r"(TOMTOM_API_KEY=)[^\s]+", re.IGNORECASE),
    re.compile(r"(FLASK_SECRET_KEY=)[^\s]+", re.IGNORECASE),
    re.compile(r"([?&]key=)[^&\s]+", re.IGNORECASE),
    re.compile(r'("?(?:password|csrf_token|cs_session)"?\s*[:=]\s*)"?[^",\s}]+"?', re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    """Mask secret-like tokens before writing log messages."""
    redacted = text
    for pattern in SECRET_PATTERNS:
        redacted = pattern.sub(
            lambda m: f"{m.group(1)}[REDACTED]" if m.lastindex else "[REDACTED]",
            redacted,
        )
    return redacted


class SecretRedactingFilter(logging.Filter):
    """Logging filter that ensures API keys, passwords, and tokens never reach logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_secrets(record.msg)
        if record.args:
            cleaned_args = []
            for arg in record.args:
                if isinstance(arg, str):
                    cleaned_args.append(redact_secrets(arg))
                else:
                    cleaned_args.append(arg)
            record.args = tuple(cleaned_args)
        return True


def _ensure_handlers(
    target_logger: logging.Logger,
    *,
    level: int,
    resolved_log_dir: Path,
) -> None:
    target_logger.setLevel(level)
    existing_names = {getattr(h, "name", "") for h in target_logger.handlers}
    formatter = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    secret_filter = SecretRedactingFilter()

    if "cityshield_console" not in existing_names:
        console = logging.StreamHandler()
        console.set_name("cityshield_console")
        console.setFormatter(formatter)
        console.addFilter(secret_filter)
        target_logger.addHandler(console)

    if "cityshield_file" not in existing_names:
        try:
            resolved_log_dir.mkdir(parents=True, exist_ok=True)
            log_file = resolved_log_dir / "cityshield-backend.log"
            file_handler = RotatingFileHandler(
                log_file,
                maxBytes=2_000_000,
                backupCount=3,
                encoding="utf-8",
            )
            file_handler.set_name("cityshield_file")
            file_handler.setFormatter(formatter)
            file_handler.addFilter(secret_filter)
            target_logger.addHandler(file_handler)
        except OSError:
            # Never crash app startup solely because file logging path is read-only
            pass


def configure_logging(
    level: int = logging.INFO,
    log_dir: Path | None = None,
    extra_logger: logging.Logger | None = None,
) -> logging.Logger:
    """Configure console and rotating file logging under backend/logs with secret redaction."""
    resolved_dir = log_dir or BACKEND_LOGS_DIR
    logger = logging.getLogger("cityshield")
    _ensure_handlers(logger, level=level, resolved_log_dir=resolved_dir)
    if extra_logger is not None:
        _ensure_handlers(extra_logger, level=level, resolved_log_dir=resolved_dir)
    return logger
