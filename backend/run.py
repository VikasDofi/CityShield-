from __future__ import annotations

import atexit
import os
import sys

from app import create_app
from app.config import get_settings
from app.utils.logging import configure_logging


def main() -> None:
    logger = configure_logging()
    try:
        settings = get_settings()
        logger.info(
            "Starting CityShield AI Flask backend (pid=%s, host=%s, port=%s, env=%s)",
            os.getpid(),
            settings.host,
            settings.port,
            settings.flask_env,
        )
        app = create_app(settings)
        atexit.register(
            lambda: logger.info(
                "CityShield AI Flask backend shutting down (pid=%s)", os.getpid()
            )
        )
        app.run(
            host=settings.host,
            port=settings.port,
            debug=settings.flask_debug,
            use_reloader=False,
        )
    except OSError as exc:
        logger.exception(
            "Failed to bind CityShield AI Flask server socket: %s", exc
        )
        sys.exit(1)
    except Exception as exc:  # noqa: BLE001
        logger.exception("CityShield AI Flask startup failure: %s", type(exc).__name__)
        sys.exit(1)


if __name__ == "__main__":
    main()
