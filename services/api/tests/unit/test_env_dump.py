import os

import pytest

from app.env_dump import MASK, format_environment, format_line, main


def test_prints_one_line_per_variable(capsys):
    env = {"HOME": "/root", "LANG": "C", "PATH": "/bin"}
    assert main(env) == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines == ["HOME=/root", "LANG=C", "PATH=/bin"]


def test_main_defaults_to_process_environment(capsys, monkeypatch):
    monkeypatch.setenv("ENV_DUMP_PROBE", "x")
    assert main() == 0
    lines = capsys.readouterr().out.splitlines()
    for name in os.environ:
        assert any(line.startswith(f"{name}=") for line in lines)


@pytest.mark.parametrize(
    "name", ["DB_SECRET", "AUTH_TOKEN", "API_KEY", "DB_PASSWORD", "my_password_1", "MonKey"]
)
def test_sensitive_values_masked(name):
    assert format_line(name, "hunter2") == f"{name}={MASK}"
    assert "hunter2" not in "\n".join(format_environment({name: "hunter2"}))


def test_non_sensitive_value_printed_in_full():
    assert format_line("PATH", "/usr/bin:/bin") == "PATH=/usr/bin:/bin"
    assert format_line("HOME", "a=b c") == "HOME=a=b c"


def test_empty_value_prints_name_and_equals_only():
    assert format_line("EMPTY", "") == "EMPTY="
    assert format_line("EMPTY_TOKEN", "") == "EMPTY_TOKEN="


def test_lowercase_api_key_masked():
    assert format_line("api_key", "abc123") == f"api_key={MASK}"


def test_title_case_token_masked():
    assert format_line("Token", "abc123") == f"Token={MASK}"
