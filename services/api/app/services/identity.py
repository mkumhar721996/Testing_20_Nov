from dataclasses import dataclass
from typing import Any, Protocol

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.config import settings

# Cognito reports an unknown email and a wrong password as these two codes.
_REJECTED_CODES = {"NotAuthorizedException", "UserNotFoundException"}


class InvalidCredentials(Exception):
    """The Identity Provider rejected the email or the password."""


class IdentityUnavailable(Exception):
    """The Identity Provider could not decide (fault, misconfiguration or challenge)."""


@dataclass(frozen=True)
class LoginTokens:
    access_token: str
    expires_in: int


class IdentityProvider(Protocol):
    def login(self, email: str, password: str) -> LoginTokens: ...


class CognitoIdentityProvider:
    def __init__(self, client_id: str, region: str = "us-east-1", client: Any = None) -> None:
        self._client_id = client_id
        self._region = region
        self._client = client

    def login(self, email: str, password: str) -> LoginTokens:
        if not self._client_id:
            raise IdentityUnavailable("cognito_client_id is not configured")
        try:
            if self._client is None:
                self._client = boto3.client("cognito-idp", region_name=self._region)
            response = self._client.initiate_auth(
                AuthFlow="USER_PASSWORD_AUTH",
                ClientId=self._client_id,
                AuthParameters={"USERNAME": email, "PASSWORD": password},
            )
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _REJECTED_CODES:
                raise InvalidCredentials() from exc
            raise IdentityUnavailable() from exc
        except BotoCoreError as exc:
            raise IdentityUnavailable() from exc

        result = response.get("AuthenticationResult")
        if not result:
            # A challenge (NEW_PASSWORD_REQUIRED, MFA) is not handled yet.
            raise IdentityUnavailable("unsupported authentication challenge")
        return LoginTokens(access_token=result["AccessToken"], expires_in=result["ExpiresIn"])


def get_identity_provider() -> IdentityProvider:
    return CognitoIdentityProvider(settings.cognito_client_id, settings.cognito_region)
