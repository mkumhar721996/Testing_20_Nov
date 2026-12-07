import httpx
import pytest

from app.main import app
from app.services.identity import (
    IdentityUnavailable,
    InvalidCredentials,
    LoginTokens,
    get_identity_provider,
)


class FakeIdentity:
    def login(self, email: str, password: str) -> LoginTokens:
        if (email, password) == ("a@x.com", "pw"):
            return LoginTokens(access_token="fake-token", expires_in=3600)
        raise InvalidCredentials()


class DownIdentity:
    def login(self, email: str, password: str) -> LoginTokens:
        raise IdentityUnavailable()


@pytest.fixture(autouse=True)
def fake_identity(client: httpx.AsyncClient) -> None:
    app.dependency_overrides[get_identity_provider] = lambda: FakeIdentity()


async def test_login_with_matching_password_succeeds(client):
    r = await client.post("/auth/login", json={"email": "a@x.com", "password": "pw"})
    assert r.status_code == 200
    assert r.json() == {"email": "a@x.com"}
    cookie = r.headers["set-cookie"]
    assert cookie.startswith("session=fake-token") and "HttpOnly" in cookie
    assert "SameSite=lax" in cookie and "Secure" in cookie
    assert "Max-Age=3600" in cookie and "Path=/" in cookie


@pytest.mark.parametrize("email,pw", [("a@x.com", "wrong"), ("nobody@x.com", "pw")])
async def test_rejected_credentials_return_401(client, email, pw):
    r = await client.post("/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "invalid_credentials"
    assert "set-cookie" not in r.headers


@pytest.mark.parametrize(
    "body",
    [
        {"email": "", "password": "pw"},
        {"email": "a@x.com", "password": ""},
        {"email": "", "password": ""},
    ],
)
async def test_empty_fields_are_rejected(client, body):
    assert (await client.post("/auth/login", json=body)).status_code == 422


async def test_identity_fault_returns_503(client):
    app.dependency_overrides[get_identity_provider] = lambda: DownIdentity()
    r = await client.post("/auth/login", json={"email": "a@x.com", "password": "pw"})
    assert r.status_code == 503
    assert r.json()["detail"]["code"] == "identity_unavailable"
    assert "set-cookie" not in r.headers


async def test_empty_client_id_returns_503(client):
    app.dependency_overrides.pop(get_identity_provider)
    r = await client.post("/auth/login", json={"email": "a@x.com", "password": "pw"})
    assert r.status_code == 503
    assert r.json()["detail"]["code"] == "identity_unavailable"
