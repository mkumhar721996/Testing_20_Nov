import pytest
from botocore.exceptions import BotoCoreError, ClientError

from app.services.identity import (
    CognitoIdentityProvider,
    IdentityUnavailable,
    InvalidCredentials,
)


def client_error(code: str) -> ClientError:
    return ClientError({"Error": {"Code": code, "Message": "x"}}, "InitiateAuth")


class FakeCognito:
    def __init__(self, response=None, error: Exception | None = None):
        self.response = response
        self.error = error
        self.calls: list[dict] = []

    def initiate_auth(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.response


def provider(fake: FakeCognito, client_id: str = "client-1") -> CognitoIdentityProvider:
    return CognitoIdentityProvider(client_id=client_id, client=fake)


def test_login_returns_tokens():
    fake = FakeCognito({"AuthenticationResult": {"AccessToken": "tok", "ExpiresIn": 900}})
    tokens = provider(fake).login("a@x.com", "pw")
    assert (tokens.access_token, tokens.expires_in) == ("tok", 900)
    assert fake.calls == [
        {
            "AuthFlow": "USER_PASSWORD_AUTH",
            "ClientId": "client-1",
            "AuthParameters": {"USERNAME": "a@x.com", "PASSWORD": "pw"},
        }
    ]


@pytest.mark.parametrize("code", ["NotAuthorizedException", "UserNotFoundException"])
def test_rejected_credentials_raise_invalid_credentials(code):
    with pytest.raises(InvalidCredentials):
        provider(FakeCognito(error=client_error(code))).login("a@x.com", "pw")


@pytest.mark.parametrize(
    "fake",
    [
        FakeCognito(error=client_error("InternalErrorException")),
        FakeCognito(error=BotoCoreError()),
        FakeCognito({"ChallengeName": "NEW_PASSWORD_REQUIRED"}),
    ],
)
def test_other_failures_raise_identity_unavailable(fake):
    with pytest.raises(IdentityUnavailable):
        provider(fake).login("a@x.com", "pw")


def test_missing_client_id_raises_identity_unavailable():
    with pytest.raises(IdentityUnavailable):
        provider(FakeCognito(), client_id="").login("a@x.com", "pw")
