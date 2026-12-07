summary: |
  Add a login form to the Web App that submits a username and password to a new Core API `POST /auth/login` endpoint. On valid credentials the user is signed in and sees the existing Dashboard (AC1). On invalid credentials the API answers 401 with code `invalid_credentials`, the form shows "Username or password is incorrect" (AC2) and stays on the login form with the entered username kept (AC3). Credential checking sits behind an `Authenticator` seam in the Core API so the real identity provider (Amazon Cognito, ADR-0004) can be plugged in without touching the route or the UI. The plan makes no call to Facebook: ADR-0010 forbids external calls that are not recorded as an integration, and ADR-0004 says users authenticate only through the Identity Provider. See the open questions.
scope:
  - description: |
      Core API: `Authenticator` protocol and a FastAPI dependency `get_authenticator`.
      ```python
      class Authenticator(Protocol):
          def authenticate(self, username: str, password: str) -> str | None:
              """Return an access token, or None when the credentials are not valid."""
      ```
      The default dependency is the Cognito-backed adapter once the open question is answered. Until then it is a deny-all authenticator, so nothing is accepted by accident and no credential is stored in code.
    files:
      - services/api/app/services/auth.py
    rationale: Same seam style as `app/tenancy.py` (a single replaceable function). Keeps the identity provider swappable and the route testable.
  - description: |
      Core API: `LoginRequest` (username, password, both non-empty strings) and `LoginResponse` (access_token) schemas, and the router.
      ```python
      @router.post("/auth/login", response_model=LoginResponse)
      def login(body: LoginRequest, auth: Authenticator = Depends(get_authenticator)) -> LoginResponse: ...
      ```
      Invalid credentials raise `HTTPException(401, detail={"code": "invalid_credentials"})`, the same `detail.code` shape the web client already reads in `request()`. Log one line per attempt with the username and the outcome only. Never log the password.
      Register the router in `app/main.py`.
    files:
      - services/api/app/schemas.py
      - services/api/app/routers/auth.py
      - services/api/app/main.py
    rationale: Only the Core API talks to the identity provider (ADR-0001, ADR-0004). The web app never contacts it directly.
  - description: |
      Web: `login(username, password)` in the API client. It POSTs JSON to `/api/auth/login`, returns the token, and throws `ApiError` with `code` set from the response (existing behaviour of `request()`).
      ```ts
      export async function login(username: string, password: string): Promise<string>
      ```
    files:
      - apps/web/src/api/client.ts
      - apps/web/src/api/types.ts
    rationale: Reuses the existing `request()` and `ApiError`.
  - description: |
      Web: `LoginPage` component with a username input, a password input (`type="password"`) and a submit button, reusing the existing form classes (`field`, `field-label`, `input`, `btn btn-primary`, `alert alert-danger`) already used by `MovementDrawer`. They come from `apps/web/design/prototype-utils.css`, loaded in `src/index.css` line 3. No new colour or pixel literals; spacing and colour come from the loaded tokens (`--space-*`, `--color-danger`, `--color-danger-bg`, `--color-border-strong`). On a 401 `invalid_credentials` it shows an `alert alert-danger` with role="alert" reading exactly "Username or password is incorrect", clears the password, keeps the username and does not call `onSignedIn`. A non-401 failure shows a separate "could not sign in, try again" alert so a network error is not reported as bad credentials. Empty fields are not sent.
      ```tsx
      type Props = { onSignedIn: (token: string) => void }
      export function LoginPage({ onSignedIn }: Props)
      ```
    files:
      - apps/web/src/features/login/LoginPage.tsx
      - apps/web/src/features/login/LoginPage.test.tsx
    rationale: Follows the feature-folder layout (`features/dashboard`) and the form pattern of `MovementDrawer.tsx`.
  - description: |
      Web: `App` holds the token in React state (memory only, not localStorage) and renders `LoginPage` until it is set, then `AppShell` with `DashboardPage`.
    files:
      - apps/web/src/App.tsx
      - apps/web/src/App.test.tsx
    rationale: AC1 needs a logged-in view. `AppShell` is reused unchanged.
tests:
  - |
    AC1, API (write first, `services/api/tests/unit/test_auth_api.py`, using `app.dependency_overrides[get_authenticator]` with a fake that accepts one pair):
    ```python
    r = client.post("/auth/login", json={"username": "alice", "password": "pw-ok"})
    assert r.status_code == 200
    assert r.json()["access_token"] == "tok-alice"
    ```
  - |
    AC2, API (same file):
    ```python
    r = client.post("/auth/login", json={"username": "alice", "password": "wrong"})
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "invalid_credentials"
    ```
    Also assert a wrong username gives the identical response, and that the default deny-all authenticator rejects every pair. A third test checks the password is not in the log output: `assert "pw-ok" not in caplog.text`.
  - |
    AC1, web (`LoginPage.test.tsx`, fetch mocked to 200 `{access_token: 't'}`):
    ```tsx
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'pw-ok')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('t'))
    ```
    And in `App.test.tsx`, after a successful sign-in the Dashboard is shown: `expect(await screen.findByRole('heading', { name: /dashboard/i })).toBeInTheDocument()`. Confirm the real heading text when writing the test.
  - |
    AC2, web (fetch mocked to 401 with `{detail:{code:'invalid_credentials'}}`):
    ```tsx
    expect(await screen.findByRole('alert')).toHaveTextContent('Username or password is incorrect')
    ```
  - |
    AC3, web (same 401 setup):
    ```tsx
    expect(onSignedIn).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toHaveValue('alice')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    ```
    In `App.test.tsx`, after a failed sign-in the Dashboard heading is absent.
  - |
    Non-credential failure (fetch rejects): the "Username or password is incorrect" text is not shown and a retry message is.
assumptions_or_open_questions:
  - |
    The item asks to log in to "the Facebook page". Calling Facebook is an external system call that no recorded integration covers (ADR-0010), and ADR-0004 says users authenticate only through the Identity Provider (Cognito). This plan therefore does not call Facebook. "Facebook page" is read as the name of the page being logged in to, not as a request to authenticate against Facebook. Please confirm.
  - |
    The description contains a sample username and password. They are not used anywhere in the plan, in code, in tests or in seed data. Tests use made-up values. A real credential must come from the identity provider, never from the repository. Treat the pair as exposed and rotate it if it is real.
  - |
    Cognito is not wired into the repo yet (`app/tenancy.py` still returns `settings.default_organisation_id`). The real authenticator adapter (boto3 `InitiateAuth`) is out of this plan. With only the deny-all default, AC1 works in tests but nobody can sign in on a deployment. See the open question.
  - |
    The token is kept in memory only, so a page reload signs the user out. Persistence, sign-out, token use on other API calls and server-side token verification are not in the ACs and are left for a later story.
  - |
    The title "Observability / logs" does not match the description. Only the log line for login attempts (no password) is planned as observability.
decisions:
  - decision: Authenticate through an `Authenticator` seam in the Core API and never call Facebook.
    rationale: ADR-0004 allows authentication only through the Identity Provider, and ADR-0010 bars unrecorded external calls.
    alternatives:
      - Call the Facebook login API from the Core API
      - Call Cognito directly from the browser
    durable: false
    scope: api
    status: follows
    follows_adr:
      - ADR-0004
      - ADR-0010
    evidence: []
  - decision: Return 401 with detail.code invalid_credentials for any bad username or password, with the same body for both.
    rationale: Matches the `detail.code` shape the web client already parses and does not reveal which field was wrong.
    alternatives:
      - Return a separate code for unknown user and wrong password
    durable: true
    scope: api
    status: proposed
    evidence:
      - apps/web/src/api/client.ts request() reads body.detail.code
  - decision: Keep the access token in React state only.
    rationale: Nothing in the ACs needs persistence, and it avoids storing a token in localStorage.
    alternatives:
      - localStorage
      - httpOnly cookie set by the API
    durable: false
    scope: web
    status: proposed
    evidence: []
open_questions:
  - question: Which identity provider should the real authenticator use for this login?
    options:
      - Amazon Cognito (ADR-0004)
      - Facebook login (needs an ADR-0010 integration record first)
    recommendation: Amazon Cognito (ADR-0004)
    rationale: It is the accepted architecture. Facebook would need a recorded integration and an exception to ADR-0004.
    durable: true
    deviates_adr: []
estimated_points: 5
package_dependencies: []
notes: |
  ### Data & rollout

  None — no schema, stored data, seed or setting changes. The deny-all default authenticator needs no configuration. Roll back by reverting the commit. Wiring Cognito later will add settings (user pool id, client id) in a follow-up.

  ```mermaid
  flowchart TD
    LP[LoginPage.tsx] -->|login| CL[api/client.ts]
    APP[App.tsx] --> LP
    APP --> SH[AppShell.tsx]
    APP --> DP[DashboardPage.tsx]
    CL -->|POST /api/auth/login| RT[routers/auth.py]
    MAIN[main.py] --> RT
    RT --> AU[services/auth.py Authenticator]
    RT --> SC[schemas.py]
    classDef touched fill:#f96,color:#000
    class LP,CL,APP,RT,AU,SC,MAIN touched
  ```

  Design system: tokens are loaded by `apps/web/src/index.css` line 2 (`@import "../design/tokens.css"`) and the form classes by line 3 (`prototype-utils.css`). Nothing new to load. I did not open `prototype-utils.css` to confirm each class name, so the implementer must check that `field`, `input`, `btn-primary` and `alert-danger` are defined there (they are used by `MovementDrawer.tsx`) before using them.
review_focus: |
  In scope: the login form, `POST /auth/login`, and the `Authenticator` seam, with the exact error text and the form staying put on failure. Out of scope: any call to Facebook, a real Cognito adapter, token persistence and sign-out. The riskiest part is the default authenticator, which denies everyone until the identity-provider question is answered. The sample credentials in the item are deliberately not used anywhere, and the password must never be logged.
