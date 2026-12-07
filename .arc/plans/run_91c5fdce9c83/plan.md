summary: |
  Add email-and-password login. The Web App gets a login page (`/login`) with client-side validation (empty fields block submit and show a message next to each empty field), a generic "Email or password is incorrect" alert for any rejected credential, and a redirect to the dashboard (`/`) on success. The Core API gets `POST /auth/login`, which exchanges the credentials with the Identity Provider (Amazon Cognito, ADR-0004) and, on success, sets the session token in an httpOnly cookie; a rejected email or password gives one 401 `invalid_credentials` response so a registered and an unregistered email look the same. There is no users table: Cognito owns users and passwords, so there is no migration.
scope:
  - description: |
      Core API: Identity Provider seam. New `app/services/identity.py` with a small protocol plus a Cognito implementation using boto3 `initiate_auth` (`AuthFlow="USER_PASSWORD_AUTH"`, `ClientId` from settings).
      ```python
      class InvalidCredentials(Exception): ...
      class IdentityUnavailable(Exception): ...

      class IdentityProvider(Protocol):
          def login(self, email: str, password: str) -> LoginTokens: ...

      def get_identity_provider() -> IdentityProvider: ...  # FastAPI dependency, overridden in tests
      ```
      Cognito `NotAuthorizedException` and `UserNotFoundException` both map to `InvalidCredentials`. Any other `ClientError`, `BotoCoreError`, a missing client id, or an auth challenge response (no `AuthenticationResult`) maps to `IdentityUnavailable`.
    files:
      - services/api/app/services/identity.py
      - services/api/app/config.py
      - services/api/pyproject.toml
    rationale: |
      ADR-0004 says users authenticate only through the Identity Provider. `config.py` gains `cognito_client_id: str = ""` and `cognito_region: str = "us-east-1"` (env `API_COGNITO_CLIENT_ID`, `API_COGNITO_REGION`). An empty client id makes login return 503 instead of failing at startup, so existing tests and deployments keep booting.
  - description: |
      Core API: `POST /auth/login` router, registered in `app/main.py`. Request body `LoginRequest(email: str, password: str)`, both `min_length=1` (no new email-validator dependency). Success returns 200 `{"email": ...}` and sets the cookie `session` (httpOnly, Secure, SameSite=Lax, Path=/, Max-Age from the token's `ExpiresIn`) holding the Cognito access token. `InvalidCredentials` returns 401 `{"detail": {"code": "invalid_credentials"}}`; `IdentityUnavailable` returns 503 `{"detail": {"code": "identity_unavailable"}}`. The route reads or writes no database table, so ADR-0002 and ADR-0009 are not engaged.
    files:
      - services/api/app/routers/auth.py
      - services/api/app/schemas.py
      - services/api/app/main.py
    rationale: |
      Error shape `detail.code` matches the existing API errors that `apps/web/src/api/client.ts` already parses (`insufficient_stock`).
  - description: |
      Web App: API client and login validation. `login(email, password): Promise<void>` in `apps/web/src/api/client.ts` POSTs JSON to `/auth/login`; a 401 `invalid_credentials` becomes `ApiError(401, 'invalid_credentials')`, other failures stay `ApiError`. Pure `validateLogin({ email, password }): LoginErrors` in `apps/web/src/features/auth/validateLogin.ts` mirrors `validateMovement.ts`.
      ```ts
      export type LoginErrors = { email?: string; password?: string }
      export function validateLogin(v: { email: string; password: string }): LoginErrors
      // '' or whitespace-only email -> 'Enter your email address.'; '' password -> 'Enter your password.'
      ```
    files:
      - apps/web/src/api/client.ts
      - apps/web/src/features/auth/validateLogin.ts
    rationale: |
      Follows the existing `features/dashboard/validateMovement.ts` and `client.ts` patterns. The password is not trimmed.
  - description: |
      Web App: `LoginPage` component in `apps/web/src/features/auth/LoginPage.tsx`, `props: { onLoggedIn: () => void }`. A `<form noValidate>` with two `.field` blocks: `<label className="field-label">` plus `<input className="input">` (type email / password, `autoComplete` email / current-password). Each field shows its message in `<p className="field-error" id=...>` linked by `aria-describedby`, and the input gets `is-invalid` and `aria-invalid`. The submit is a `btn btn-primary` and is disabled while a request is in flight. On submit `validateLogin` runs first. If it finds errors the request is not sent and focus moves to the first invalid field. A rejected credential (401) shows `<div className="alert alert-danger" role="alert">Email or password is incorrect</div>`. Other failures show a separate alert, "Sign-in is unavailable. Try again shortly.", so a network or 503 fault is never reported as bad credentials. On success it calls `onLoggedIn()`.
      Styling uses only classes already defined in the loaded `design/prototype-utils.css` (`.stack`, `.field`, `.field-label`, `.field-error`, `.input`, `.is-invalid`, `.btn`, `.btn-primary`, `.alert`, `.alert-danger`, `.card`, `.card-title`, `.container`). No new stylesheet and no colour or pixel literals. If a width cap is needed, use the token `--size-modal` in a `login.css` rule.
    files:
      - apps/web/src/features/auth/LoginPage.tsx
    rationale: |
      Reuses the design system's form classes, as `MovementDrawer.tsx` does. Tokens are already loaded by `apps/web/src/index.css` (lines 2-3 import `../design/tokens.css` and `prototype-utils.css`).
  - description: |
      Web App: route and redirect. `App.tsx` renders `LoginPage` when `window.location.pathname === '/login'` and the existing `AppShell` + `DashboardPage` otherwise. On `onLoggedIn` it calls `window.history.pushState({}, '', '/')` and re-renders the dashboard. No router library. `AppShell` is reused unchanged and wraps the login page too, because the shell's header and footer are the existing page chrome.
    files:
      - apps/web/src/App.tsx
    rationale: |
      The app has no router today. One extra path does not justify a new dependency.
tests:
  - |
    AC1 (API, write first), `services/api/tests/unit/test_auth_api.py`, with a `FakeIdentity` override of `get_identity_provider` that accepts only `("a@x.com", "pw")`:
    ```python
    async def test_login_with_matching_password_succeeds(client):
        r = await client.post("/auth/login", json={"email": "a@x.com", "password": "pw"})
        assert r.status_code == 200
        assert r.json() == {"email": "a@x.com"}
        cookie = r.headers["set-cookie"]
        assert cookie.startswith("session=") and "HttpOnly" in cookie and "SameSite=lax" in cookie
    ```
  - |
    AC1 (Web), `LoginPage.test.tsx`: with `login` mocked to resolve, typing both fields and clicking "Sign in":
    ```ts
    await waitFor(() => expect(login).toHaveBeenCalledWith('a@x.com', 'pw'))
    ```
  - |
    AC2 and AC3 (API): wrong password and unknown email both return the same response, and no cookie is set.
    ```python
    @pytest.mark.parametrize("email,pw", [("a@x.com", "wrong"), ("nobody@x.com", "pw")])
    async def test_rejected_credentials_return_401(client, email, pw):
        r = await client.post("/auth/login", json={"email": email, "password": pw})
        assert r.status_code == 401
        assert r.json()["detail"]["code"] == "invalid_credentials"
        assert "set-cookie" not in r.headers
    ```
  - |
    AC3 (Web): `login` mocked to reject with `new ApiError(401, 'invalid_credentials')`:
    ```ts
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect')
    expect(onLoggedIn).not.toHaveBeenCalled()
    ```
    A second case rejects with `new ApiError(503, 'identity_unavailable')` and asserts the alert does NOT contain 'Email or password is incorrect'.
  - |
    AC4 (API and Web): the API rejects empty fields with 422, and the form does not call the client.
    ```python
    assert (await client.post("/auth/login", json={"email": "", "password": "pw"})).status_code == 422
    ```
    ```ts
    // email empty, password empty, and both empty: one case each
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(login).not.toHaveBeenCalled()
    ```
  - |
    AC5 (Web) in `LoginPage.test.tsx`, and unit cases in `validateLogin.test.ts`:
    ```ts
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter your email address.')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
    expect(validateLogin({ email: '  ', password: '' })).toEqual({
      email: 'Enter your email address.',
      password: 'Enter your password.',
    })
    expect(validateLogin({ email: 'a@x.com', password: 'pw' })).toEqual({})
    ```
    With only the password empty, only `Enter your password.` is shown.
  - |
    AC6 (Web): on success the callback fires, and `App.test.tsx` covers the redirect. With `window.history.pushState({}, '', '/login')`, render `<App />`, sign in with `login` mocked to resolve, then:
    ```ts
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(await screen.findByRole('link', { name: 'Overview', hidden: true })).toHaveAttribute('aria-current', 'page')
    ```
    The existing test "marks Overview as the current page" keeps passing at `/`. Add `login: vi.fn()` to the `./api/client` mock.
  - |
    Failure paths for the Cognito adapter (`tests/unit/test_identity.py`, boto3 client stubbed with a fake exposing `initiate_auth`): `NotAuthorizedException` and `UserNotFoundException` raise `InvalidCredentials`. Other `ClientError`s and a `ChallengeName` response raise `IdentityUnavailable`. With an empty `cognito_client_id` the route returns 503 `identity_unavailable`.
    Narrow commands: `(cd services/api && uv run pytest tests/unit/test_auth_api.py tests/unit/test_identity.py)` and `(cd apps/web && pnpm test src/features/auth src/App.test.tsx)`.
assumptions_or_open_questions:
  - |
    The Cognito user pool app client must have `ALLOW_USER_PASSWORD_AUTH` enabled and no client secret. If the pool uses a secret hash or SRP only, the adapter needs a different flow. Nothing in the repo shows how the pool is configured.
  - |
    Accounts that need a Cognito challenge (NEW_PASSWORD_REQUIRED, MFA) are treated as `identity_unavailable`, and a first-login password change is not handled. The story does not mention either.
  - |
    No other API route or page requires a session yet, because verifying the Cognito token in the Core API (replacing `current_organisation_id` in `app/tenancy.py`) is a separate story. This story sets the session cookie and redirects. It does not add route guards, logout, token refresh, or sign-up.
  - |
    The vite dev server is assumed to proxy `/api` to the Core API, as the existing client's `BASE = '/api'` implies. I did not open `vite.config.ts`, so confirm that `/api/auth/login` is covered and that the cookie `Secure` flag works over plain-http local development.
  - |
    The story's title is `output_handling`, which does not match its description. The plan follows the description and acceptance criteria only.
decisions:
  - decision: Log in through a Core API endpoint that calls Cognito, not directly from the browser.
    rationale: ADR-0001 and ADR-0004 keep screens behind the API and keep the Identity Provider as the only place credentials are checked. This also keeps the token out of JavaScript.
    alternatives:
      - Browser calls Cognito directly with the AWS SDK or amazon-cognito-identity-js
      - Cognito hosted UI redirect (ignores the required login form)
    durable: true
    evidence:
      - services/api/app/routers/auth.py
      - services/api/app/services/identity.py
    scope: project-wide
    status: follows
    follows_adr:
      - ADR-0001
      - ADR-0004
  - decision: Return one 401 `invalid_credentials` for both an unknown email and a wrong password.
    rationale: AC3 asks for one message in both cases, and distinct responses would reveal which emails are registered.
    alternatives:
      - Separate error codes per cause
    durable: true
    evidence:
      - services/api/app/routers/auth.py
    scope: api
    status: proposed
  - decision: Store the access token in an httpOnly, Secure, SameSite=Lax cookie named `session`.
    rationale: JavaScript cannot read it, which limits the damage of an XSS. SameSite=Lax limits cross-site sends.
    alternatives:
      - Return the token in the JSON body and keep it in localStorage
    durable: true
    evidence:
      - services/api/app/routers/auth.py
    scope: project-wide
    status: proposed
  - decision: Switch pages by `window.location.pathname` and `history.pushState`, with no router library.
    rationale: One extra page does not need a new dependency. Swapping in a router later is a small change.
    alternatives:
      - react-router
    durable: false
    evidence: []
    scope: web
    status: proposed
  - decision: Show a separate "Sign-in is unavailable" message for non-401 failures.
    rationale: AC3's message belongs to rejected credentials only, and a service fault must not tell the user their password is wrong.
    alternatives:
      - Show the credentials message for every failure
    durable: false
    evidence: []
    scope: web
    status: proposed
open_questions:
  - question: Should the session be the Cognito access token in a cookie (as planned) or should the API return tokens in the body for the web app to hold?
    options:
      - httpOnly cookie
      - JSON body
    recommendation: httpOnly cookie
    rationale: Safer against XSS, and the token-verification story can read it from the cookie server-side. Switching later changes the response contract.
    durable: true
estimated_points: 5
package_dependencies:
  - name: boto3
    version: ">=1.35"
    ecosystem: pip
    component_id: comp_core_api
    rationale: Calls Cognito `initiate_auth` from the Core API. Nothing in `pyproject.toml` provides an AWS client today.
notes: |
  ### Data & rollout
  - **Existing data**: None. There is no migration and no schema change. Users and passwords live in Cognito, so no stored rows change shape.
  - **Backfill / seed**: None.
  - **Settings**: `API_COGNITO_CLIENT_ID` (default empty, so login returns 503 until set; safe when unset) and `API_COGNITO_REGION` (default `us-east-1`). Both are read by `app/config.py`. Document them next to `API_DEFAULT_ORGANISATION_ID` wherever `dev.env` is described.
  - **Provisioning**: A Cognito user pool and an app client with `ALLOW_USER_PASSWORD_AUTH` and no secret must exist, and the API task needs AWS credentials or a role allowed to call `cognito-idp:InitiateAuth` (an unauthenticated API, so none may be needed). Nothing in this change creates them. The region must be the project's single AWS region (ADR-0011).
  - **Order and rollback**: Deploy the API with the settings first, then the Web App. Rollback is removing the route and page. Nothing stored depends on them.

  ### Integration record (ADR-0010)
  The only new external call is to Cognito, the Identity Provider that ADR-0010 already exempts. No other external system is added.

  ### Shape
  ```mermaid
  flowchart TD
    Main[main.tsx] --> App[App.tsx]
    App --> Login[LoginPage.tsx]
    App --> Shell[AppShell.tsx]
    App --> Dash[DashboardPage.tsx]
    Login --> Validate[validateLogin.ts]
    Login --> Client[api/client.ts]
    Client -->|POST /api/auth/login| AuthRouter[routers/auth.py]
    AuthRouter --> Identity[services/identity.py]
    Identity --> Cognito[(Amazon Cognito)]
    Identity --> Config[config.py]
    MainPy[app/main.py] --> AuthRouter
    classDef touched fill:#f96,color:#000
    class App,Login,Validate,Client,AuthRouter,Identity,Config,MainPy touched
  ```
  Touched nodes: `App.tsx` for the route, `LoginPage` and `validateLogin` as new UI, `client.ts` for the call, `auth.py` and `identity.py` as the new endpoint and its Cognito seam, `config.py` for settings, `main.py` to register the router.

  The tests use a fake `IdentityProvider` through `app.dependency_overrides`, in the same way `tests/unit/conftest.py` overrides `get_session`. No test calls AWS.
review_focus: |
  IN: the login endpoint, its Cognito adapter, the login page with its validation, and the redirect to the dashboard. OUT: route guards, token verification in the Core API, logout, refresh, sign-up, password reset, and Cognito challenges. The riskiest parts are the Cognito error mapping (a service fault must not read as "Email or password is incorrect", and unknown email and wrong password must be indistinguishable) and the cookie flags. The empty-by-default `cognito_client_id` is deliberate, so existing startup and tests do not break.
