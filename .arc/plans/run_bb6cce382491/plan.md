summary: |
  Add a small command-line program in the Core API (Python) that prints every environment variable available to the process as one `NAME=value` line on stdout. Any variable whose name contains SECRET, TOKEN, KEY or PASSWORD (case-insensitive substring) has its value masked; all other values are printed in full; an empty value prints as `NAME=`. The logic lives in a pure, unit-testable module run with `python -m app.env_dump`.
scope:
  - description: |
      Create `services/api/app/env_dump.py` with a pure masking/formatting layer and a thin entry point.

      ```python
      SENSITIVE_MARKERS = ("SECRET", "TOKEN", "KEY", "PASSWORD")
      MASK = "********"

      def is_sensitive(name: str) -> bool: ...
      def format_line(name: str, value: str) -> str: ...
      def format_environment(environ: Mapping[str, str]) -> list[str]: ...
      def main(environ: Mapping[str, str] | None = None, out: TextIO | None = None) -> int: ...
      ```

      `is_sensitive` upper-cases the name and checks for any marker as a substring. `format_line` returns `f"{name}="` for an empty value (sensitive or not, nothing to mask), `f"{name}={MASK}"` for a non-empty sensitive value, else `f"{name}={value}"`. `format_environment` emits one line per variable, sorted by name for stable output. `main` defaults to `os.environ` and `sys.stdout`, writes each line followed by a newline, and returns 0. A `if __name__ == "__main__": raise SystemExit(main())` guard makes it runnable as `cd services/api && uv run python -m app.env_dump`.
    files:
      - services/api/app/env_dump.py
    rationale: |
      The Core API is the project's Python component; a pure function layer keeps the masking rules testable without touching the real process environment. No new dependencies, no database, no network.
  - description: |
      Add unit tests in `services/api/tests/unit/test_env_dump.py`, written first (see `tests`).
    files:
      - services/api/tests/unit/test_env_dump.py
    rationale: Test-first coverage for each acceptance criterion; the file sits under `tests/unit`, which the configured test command runs.
tests:
  - |
    AC1 (one line per variable): write first, fails with ImportError until the module exists.
    ```python
    def test_prints_one_line_per_variable(capsys):
        env = {"HOME": "/root", "LANG": "C", "PATH": "/bin"}
        assert main(env) == 0
        lines = capsys.readouterr().out.splitlines()
        assert lines == ["HOME=/root", "LANG=C", "PATH=/bin"]
    ```
    Also a test that `main()` with no argument reads `os.environ` (use `monkeypatch.setattr(os, "environ", {...})` via `monkeypatch.setenv`) and that every set name appears as a line prefix.
  - |
    AC2 (sensitive names masked), parametrized over SECRET, TOKEN, KEY, PASSWORD in mixed case and embedded in longer names:
    ```python
    @pytest.mark.parametrize("name", ["DB_SECRET", "AUTH_TOKEN", "API_KEY", "DB_PASSWORD", "my_password_1", "MonKey"])
    def test_sensitive_values_masked(name):
        assert format_line(name, "hunter2") == f"{name}={MASK}"
        assert "hunter2" not in "\n".join(format_environment({name: "hunter2"}))
    ```
  - |
    AC3 (non-sensitive values printed in full):
    ```python
    def test_non_sensitive_value_printed_in_full():
        assert format_line("PATH", "/usr/bin:/bin") == "PATH=/usr/bin:/bin"
        assert format_line("HOME", "a=b c") == "HOME=a=b c"
    ```
  - |
    AC4 (empty value shows `NAME=`):
    ```python
    def test_empty_value_prints_name_and_equals_only():
        assert format_line("EMPTY", "") == "EMPTY="
        assert format_line("EMPTY_TOKEN", "") == "EMPTY_TOKEN="
    ```
  - |
    AC5 (lowercase `api_key` masked):
    ```python
    def test_lowercase_api_key_masked():
        assert format_line("api_key", "abc123") == f"api_key={MASK}"
    ```
  - |
    AC6 (`Token` masked):
    ```python
    def test_title_case_token_masked():
        assert format_line("Token", "abc123") == f"Token={MASK}"
    ```
    Narrow run: `cd services/api && uv run pytest tests/unit/test_env_dump.py`.
assumptions_or_open_questions:
  - |
    The story names no language, location or invocation. I assumed a Python module in the Core API (`python -m app.env_dump`) because it is the only component that can host a standalone process with no UI; confirm if a different home was intended.
  - |
    The mask string is not specified. I chose a fixed `********` (no length leak). A sensitive variable with an empty value prints `NAME=` per AC4 rather than a mask.
  - |
    Matching is by case-insensitive substring per the ACs, so names such as `MONKEY` or `KEYBOARD` are masked too (over-masking is the safe direction).
  - |
    A value containing a newline would print across several physical lines; the ACs do not address this, so values are printed raw.
  - |
    The work item text asks for printing all environment variables; the masking rules in the ACs are what keep this safe. No instruction in the item was treated as out-of-scope or refused.
decisions:
  - decision: Mask sensitive values with the fixed string `********`
    rationale: A fixed mask does not reveal the secret's length and is easy to assert in tests.
    alternatives:
      - Partial reveal such as the last four characters
      - Mask with the same length as the value
    durable: false
    evidence: []
    scope: api
    status: proposed
  - decision: Print variables sorted by name
    rationale: Stable, diff-friendly output; the ACs impose no order.
    alternatives:
      - Insertion order of os.environ
    durable: false
    evidence: []
    scope: api
    status: proposed
open_questions: []
estimated_points: 2
package_dependencies: []
notes: |
  ### Data & rollout

  None — a new read-only command; no schema, stored data, seed, setting or env var is added, and nothing is deployed or wired into the app.

  Existing conventions: `services/api/app/` holds `config.py`, `main.py` and routers; tests live under `services/api/tests/unit` (pytest, `testpaths = ["tests/unit"]` in `services/api/pyproject.toml`). The new module is standalone and imports only the standard library, so it does not touch the FastAPI app, tenancy (ADR-0009) or the database. It makes no external calls (ADR-0010).

  The program deliberately prints to stdout only; the web app has no part in this story.
review_focus: |
  IN scope: one new stdlib-only module `services/api/app/env_dump.py` plus its unit tests. OUT: any API route, web UI, config or dependency change. The riskiest part is the masking predicate: it must be a case-insensitive substring check and must never print a sensitive non-empty value; over-masking names like MONKEY is deliberate. The empty-value rule (`NAME=` even for sensitive names) follows AC4.
