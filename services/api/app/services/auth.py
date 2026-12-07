from typing import Protocol


class Authenticator(Protocol):
    def authenticate(self, username: str, password: str) -> str | None:
        """Return an access token, or None when the credentials are not valid."""


class DenyAllAuthenticator:
    """Accepts nobody, until the Cognito-backed authenticator replaces it."""

    def authenticate(self, username: str, password: str) -> str | None:
        return None


def get_authenticator() -> Authenticator:
    """Single seam to replace with the Cognito (ADR-0004) authenticator."""
    return DenyAllAuthenticator()
