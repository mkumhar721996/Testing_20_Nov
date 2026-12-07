import logging

from app.main import app
from app.services.auth import DenyAllAuthenticator, get_authenticator


class FakeAuthenticator:
    def authenticate(self, username: str, password: str) -> str | None:
        return f"tok-{username}" if (username, password) == ("alice", "pw-ok") else None


def use_fake():
    app.dependency_overrides[get_authenticator] = lambda: FakeAuthenticator()


async def test_valid_credentials_return_token(client):
    use_fake()
    r = await client.post("/auth/login", json={"username": "alice", "password": "pw-ok"})
    assert r.status_code == 200
    assert r.json()["access_token"] == "tok-alice"


async def test_wrong_password_is_rejected(client):
    use_fake()
    r = await client.post("/auth/login", json={"username": "alice", "password": "wrong"})
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "invalid_credentials"


async def test_wrong_username_gives_identical_response(client):
    use_fake()
    bad_pw = await client.post("/auth/login", json={"username": "alice", "password": "wrong"})
    bad_user = await client.post("/auth/login", json={"username": "bob", "password": "pw-ok"})
    assert bad_user.status_code == bad_pw.status_code
    assert bad_user.json() == bad_pw.json()


async def test_empty_fields_are_rejected_as_validation_error(client):
    use_fake()
    r = await client.post("/auth/login", json={"username": "", "password": ""})
    assert r.status_code == 422


def test_default_authenticator_denies_everyone():
    auth = get_authenticator()
    assert isinstance(auth, DenyAllAuthenticator)
    assert auth.authenticate("alice", "pw-ok") is None
    assert auth.authenticate("", "") is None


async def test_password_is_not_logged(client, caplog):
    use_fake()
    with caplog.at_level(logging.INFO):
        await client.post("/auth/login", json={"username": "alice", "password": "pw-ok"})
        await client.post("/auth/login", json={"username": "alice", "password": "pw-bad"})
    assert "alice" in caplog.text
    assert "pw-ok" not in caplog.text
    assert "pw-bad" not in caplog.text
