"""Print every environment variable as NAME=value, masking sensitive values.

Run with: cd services/api && uv run python -m app.env_dump
"""

import os
import sys
from collections.abc import Mapping
from typing import TextIO

SENSITIVE_MARKERS = ("SECRET", "TOKEN", "KEY", "PASSWORD")
MASK = "********"


def is_sensitive(name: str) -> bool:
    upper = name.upper()
    return any(marker in upper for marker in SENSITIVE_MARKERS)


def format_line(name: str, value: str) -> str:
    if not value:
        return f"{name}="
    if is_sensitive(name):
        return f"{name}={MASK}"
    return f"{name}={value}"


def format_environment(environ: Mapping[str, str]) -> list[str]:
    return [format_line(name, environ[name]) for name in sorted(environ)]


def main(environ: Mapping[str, str] | None = None, out: TextIO | None = None) -> int:
    environ = os.environ if environ is None else environ
    out = sys.stdout if out is None else out
    for line in format_environment(environ):
        out.write(line + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
