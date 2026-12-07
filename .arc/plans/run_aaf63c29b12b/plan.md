summary: |
  HR assigns each employee one job, one department and one manager, and every change to any of the three is recorded in a dated history. The Core API (FastAPI, SQLAlchemy 2, PostgreSQL, Alembic already installed) gets flat `departments`, `jobs`, `employees` and `employment_history` tables (each with `organisation_id`, ADR-0009, UUID keys like the existing `items` table), one pure service that validates a save and emits history entries, and endpoints to list choices, read an employee, save structure and read history. The Web App gets the designer's screens (Employee profile, Employment history, the "Change job, department or manager" drawer) built on the existing AppShell, tokens and the existing drawer/toast patterns. Visibility: HR sees everything and edits; an employee sees their own history; a manager gets 403 on history (AC10) but still sees current job, department and manager on the profile.

scope:
  - description: |
      Domain service, no I/O, unit-testable without a database. New file `app/services/employment_structure.py` (the `app/services/` package and `stock.py` already exist; follow `stock.py` style: plain exceptions).

      ```python
      class StructureError(Exception):  # carries field -> message
          errors: dict[str, str]

      @dataclass(frozen=True)
      class StructureInput:
          job_id: UUID | None
          department_id: UUID | None
          manager_id: UUID | None
          effective_date: date | None

      def apply_structure(emp: EmployeeState, data: StructureInput, choices: Choices, today: date) -> tuple[EmployeeState, list[HistoryEntry]]
      def can_view_history(caller: Caller, employee_id: UUID) -> bool
      ```
      `EmployeeState`, `Choices` (id -> name maps for jobs, departments, managers of the caller's organisation) and `HistoryEntry` are small frozen dataclasses in the same file.

      Rules: job, department and manager are each required (a missing one raises `StructureError` with key `job_id` / `department_id` / `manager_id`, nothing changes - AC2, AC5, AC10); ids must exist in `choices` (same organisation); only the NEW value is stored (AC3, AC6); for each of job, department, manager whose value differs from the stored one emit ONE `HistoryEntry` with the same effective date (AC7, one loop over the three fields so the rule cannot drift); if anything differs and `effective_date` is None raise `StructureError` key `effective_date`; if nothing differs raise `StructureError` key `form` ("Nothing has changed"). A first assignment (stored value None) sets the value and writes no history row. History entries keep old and new display names as snapshots. `can_view_history`: role `hr` true, the employee themself (`caller.employee_id == employee_id`) true, everyone else, managers included, false (AC8-10).
    files:
      - services/api/app/services/employment_structure.py
    rationale: |
      One place holds the rules for all three fields, so the "same rule for each" criteria (7, 8, 9) cannot drift per field.

  - description: |
      Models, migration, repository. Add to the existing `app/models.py` (same `Base`, `Mapped`/`mapped_column`, UUID ids, `organisation_id: Mapped[UUID] = mapped_column(index=True)` as `Item` does):
      `Department(id, organisation_id, name)` with NO parent column (AC4); `Job(id, organisation_id, name)`; `Employee(id, organisation_id, name, work_email, start_date, job_id NULL FK jobs, department_id NOT NULL FK, manager_id NOT NULL FK employees.id)`; `EmploymentHistory(id, organisation_id, employee_id FK, field, from_id NULL, to_id, from_name NULL, to_name, effective_date NOT NULL, recorded_at, recorded_by)` with `CheckConstraint("field in ('job', 'department', 'manager')", name="ck_employment_history_field")` and an index on `(organisation_id, employee_id, effective_date)`.

      Migration `services/api/migrations/versions/0002_employment_structure.py` (`revision = "0002"`, `down_revision = "0001"`, same style as `0001_items_and_stock_movements.py`, including `op.create_index` for `organisation_id`); downgrade drops indexes and tables in reverse order. `migrations/env.py` already exists and is reused.

      Repository `app/repositories/employment.py` (new package): functions taking a `Session` and `organisation_id`, every query filtered by `organisation_id`: `list_departments`, `list_jobs`, `list_managers`, `get_employee`, `list_history` (newest `effective_date` first), and `save_structure(session, organisation_id, employee_id, new_state, entries, recorded_by)` which updates the employee and inserts the history rows then `session.commit()` once (one transaction, rollback on error, like `record_movement` in `app/services/stock.py`).
    files:
      - services/api/app/models.py
      - services/api/migrations/versions/0002_employment_structure.py
      - services/api/app/repositories/__init__.py
      - services/api/app/repositories/employment.py
    rationale: |
      ADR-0002/0003 and ADR-0009: only the Core API touches the database and every query is organisation scoped. Check constraints back up the service rules.

  - description: |
      Caller identity and routes. New `app/auth.py` adds `Caller(user_id: UUID, organisation_id: UUID, role: Literal["hr", "employee", "manager"], employee_id: UUID | None)` and a dependency `get_caller() -> Caller`, the seam for Access & Roles and Cognito verification (ADR-0004), which is NOT built here. It fails closed: with no verifier configured it raises 401. For local development a new setting `trust_dev_caller_headers: bool = False` in `app/config.py` (env `API_TRUST_DEV_CALLER_HEADERS`) lets it read `X-Dev-Role`, `X-Dev-Employee-Id` and use `settings.default_organisation_id` for the organisation; it is off by default. Tests use `app.dependency_overrides[get_caller]`, as `tests/unit/conftest.py` does for `current_organisation_id`.

      Router `app/routers/employees.py` (register in `app/main.py` next to the others):
      - `GET /departments` -> `[{"id","name"}]` only, no parent or children (AC4); `GET /jobs` same shape; `GET /managers` (employees of the organisation, id + name). HR only (403 otherwise).
      - `GET /employees/{id}` -> `{id, name, job, department, manager, viewer}` where each of the three is a single `{id, name}` or null and `viewer` is `"hr" | "self" | "manager"`. Readable by HR, the employee, and the employee's manager; others 403.
      - `PUT /employees/{id}/structure` body `{job_id, department_id, manager_id, effective_date}` -> HR only (403 otherwise); `StructureError` -> `HTTPException(422, detail={"code": "invalid_structure", "errors": {...}})`, matching the `detail` shape of `stock_movements.py`. Unknown employee -> 404.
      - `GET /employees/{id}/history` -> list newest effective date first, 403 when `can_view_history` is false (AC10), 404 for another organisation.

      Pydantic models (`EmployeeRead`, `StructureUpdate`, `HistoryRead`, `NamedRef`) go in the existing `app/schemas.py`.
    files:
      - services/api/app/auth.py
      - services/api/app/config.py
      - services/api/app/routers/employees.py
      - services/api/app/schemas.py
      - services/api/app/main.py
    rationale: |
      Keeps routes thin; authorisation lives in the dependency and `can_view_history`, so every endpoint is checked the same way.

  - description: |
      Web. The design system is already loaded: `apps/web/src/index.css` imports `../design/tokens.css` and `../design/prototype-utils.css` (lines 2-3), so no loading step is needed. Styling uses tokens only (`--space-*`, `--color-*`, `--font-size-*`, `--border-width`, `--size-tap`, `--size-container`, `--size-drawer`); no hex or px literal where a token exists. Classes `.card`, `.btn-*`, `.field`, `.alert-*`, `.skeleton`, `.empty-state`, `.drawer` come from `prototype-utils.css`; `.page-head`, `.card-head`, `.drawer-head` already live in `features/dashboard/dashboard.css` and `.drawer-actions` is used by `MovementDrawer`; reuse them. Only the design's own classes not defined there (`.kv`, `.history-list`, `.who`, `.backlink`, and `.dd-actions` if `.drawer-actions` does not cover it) are defined in `apps/web/src/features/employment/employment.css` on the same tokens. Implementer: confirm each class exists in a loaded stylesheet before use.

      Design screens built (prototype `data-name` screens): "Employee profile" (back link, `.who` header with avatar initials and name, "Work details" card with `dl.kv`, role-specific `.alert-info` copy), "Employment history" (`ol.history-list` inside a `.card`, states: empty, manager/no access, error `.alert-danger`, loading), and the `#structure-drawer` titled "Change job, department or manager" with `.dd-actions` holding primary "Save changes" and secondary "Cancel".

      Wiring: `AppShell` (apps/web/src/components/AppShell.tsx, `CURRENT_SECTION` constant at line 13, used at line 46) gets props `current: SectionId` and `onNavigate(section)` replacing the constant, so Items can be marked current (design shows Items current on both screens) and Overview stays the default. `App.tsx` holds `section: 'overview' | 'items'` and, for Items, `view: 'profile' | 'history'`; Overview still renders `DashboardPage`, so the existing Dashboard tests and e2e keep passing. No router library is added. Which employee the Items view shows: no employee directory exists yet (STORY-022), so `App` reads `employee` from `window.location.search` (`?employee=<uuid>`) and shows an `empty-state` ("Choose an employee", the directory noted as a separate story, as the design's back-link toast says) when it is absent.

      Components (reuse `Toast` from `features/dashboard/Toast.tsx`, and copy the focus-trap/Escape/focus-return handling of `MovementDrawer.tsx`):
      - `EmployeeProfile`: header, "Work details" card with `dl.kv` Current job, Department, Manager (single values). HR sees primary "Change job, department or manager" and secondary "View history"; the employee sees an info alert and "View my history"; a manager sees an info alert and NO history entry point.
      - `EmploymentHistory`: rows = effective date in a `<time>`, field badge, `to (was from)`, newest first; states: loading (`.skeleton`, `aria-busy`), error (`.alert-danger` with "Try again"), empty ("No changes recorded yet", HR gets the primary button), manager/403 (empty-state "Employment history isn't available to you" with Back to profile).
      - `StructureDrawer`: Job, Department, Manager `select`s in `.field` with placeholder options, Effective date `input type=date`; inline `.field-error` + `.is-invalid` + `aria-invalid` per field with the design's copy; `.alert-warning` "Nothing has changed. Pick a different job, department or manager, then save."; "Save changes" is the one primary button and shows "Saving…"; on success close, refetch the profile and show a `Toast`. Server 422 `errors` are mapped onto the same fields.
      - API client: extend `src/api/client.ts` (reuse `request`; extend `ApiError` with an optional `fieldErrors`) and `src/api/types.ts` with `Employee`, `NamedRef`, `HistoryEntry`, `StructureUpdate`. The UI role comes from `viewer` in the employee response so the UI never decides permissions itself.
    files:
      - apps/web/src/components/AppShell.tsx
      - apps/web/src/App.tsx
      - apps/web/src/api/client.ts
      - apps/web/src/api/types.ts
      - apps/web/src/features/employment/employment.css
      - apps/web/src/features/employment/EmployeeProfile.tsx
      - apps/web/src/features/employment/EmploymentHistory.tsx
      - apps/web/src/features/employment/StructureDrawer.tsx
      - apps/web/src/App.test.tsx
      - apps/web/e2e/app.spec.ts
    rationale: |
      Implements the three designed surfaces on the existing shell. `App.test.tsx` mocks `./api/client` with a fixed list of functions, so it must also mock the new client functions; the e2e `mockApi` routes by path suffix and needs employee routes added for a new scenario. Existing Dashboard assertions are kept.

  - description: |
      Dev seed: extend `app/seed.py` (`python -m app.seed`) to also add sample jobs, departments and three employees (one with a manager) when the organisation has none, so a developer can try the screens. Idempotent: skip when the organisation already has departments (same guard style as the existing Item check).
    files:
      - services/api/app/seed.py
    rationale: |
      Jobs and departments have no admin screen in this story, so something must provide the choices HR picks from locally.

tests:
  - |
    Builder's first step, before any code: confirm the untouched worktree is green with `cd services/api && uv run pytest tests/unit` and `cd apps/web && pnpm test`. Narrow forms while working: `uv run pytest tests/unit/test_employment_structure.py` and `pnpm vitest run src/features/employment`. After adding the migration, `cd services/api && uv run alembic upgrade head --sql` must render revision 0002.
  - |
    AC1 (write first, `services/api/tests/unit/test_employment_structure.py`):
    ```python
    def test_saving_with_a_job_makes_it_the_current_job():
        emp, _ = apply_structure(employee(job_id=None), StructureInput(J_ACCT, D_FIN, M_1, date(2024, 3, 1)), choices, TODAY)
        assert emp.job_id == J_ACCT
    ```
    API test in `tests/unit/test_employees_api.py` (httpx `AsyncClient`, `get_caller` overridden to HR, like `test_stock_api.py`): `PUT .../structure` then `GET /employees/{id}` gives `assert body["job"]["name"] == "Accountant"`. Web `EmployeeProfile.test.tsx`: `expect(screen.getByText('Senior accountant')).toBeInTheDocument()` next to `Current job`.
  - |
    AC10 (no job), AC2 (no department), AC5 (no manager), all in `test_employment_structure.py`, parametrised so each missing field is refused and nothing changes:
    ```python
    @pytest.mark.parametrize("field", ["job_id", "department_id", "manager_id"])
    def test_a_missing_required_field_is_refused(field):
        data = replace(VALID, **{field: None})
        with pytest.raises(StructureError) as e:
            apply_structure(emp, data, choices, TODAY)
        assert field in e.value.errors
    ```
    API: `assert r.status_code == 422` and a later `GET` still shows the old values. Web: submitting the drawer with the department placeholder shows `screen.getByText("Choose a department. The record can't be saved without one.")` and `expect(saveStructure).not.toHaveBeenCalled()`; same for "Choose a manager. The record can't be saved without one." and the job message (copy taken from the design).
  - |
    AC3:
    ```python
    emp, _ = apply_structure(emp_in_finance, StructureInput(J1, D_ENG, M1, date(2024, 5, 1)), choices, TODAY)
    assert emp.department_id == D_ENG
    ```
    API: `assert resp.json()["department"] == {"id": str(D_ENG), "name": "Engineering"}` (one object, not a list). Web profile shows `Engineering` and `expect(screen.queryByText('Finance')).toBeNull()` in Work details.
  - |
    AC4 (`GET /departments`):
    ```python
    body = (await client.get("/departments")).json()
    assert all(set(d) == {"id", "name"} for d in body)
    ```
    Models test in `tests/unit/test_models.py`: `assert "parent_id" not in Department.__table__.c`. Web: `expect(container.querySelector('optgroup')).toBeNull()` and the department options equal the API names.
  - |
    AC6:
    ```python
    emp, _ = apply_structure(emp_with_hannah, StructureInput(J1, D1, M_DANIEL, date(2024, 3, 1)), choices, TODAY)
    assert emp.manager_id == M_DANIEL
    ```
    API: `GET` returns `manager == {"id": str(M_DANIEL), "name": "Daniel Whitfield"}`; web shows only `Daniel Whitfield` under Manager and `expect(screen.queryByText('Hannah Brooks')).toBeNull()`.
  - |
    AC7, parametrised over the three fields so the rule is proven for each:
    ```python
    @pytest.mark.parametrize("field,new", [("job", J_SEN), ("department", D_ENG), ("manager", M_DANIEL)])
    def test_a_change_to_any_one_field_is_recorded_with_its_effective_date(field, new):
        _, history = apply_structure(emp, input_changing_only(field, new, date(2024, 3, 1)), choices, TODAY)
        assert [(h.field, h.effective_date) for h in history] == [(field, date(2024, 3, 1))]
    ```
    Also: a change with `effective_date=None` raises `StructureError` with key `effective_date`; changing two fields gives two entries sharing the date; no change raises key `form`; a first assignment (stored job None) writes no entry. Repository test (SQLite, `session` fixture from `tests/unit/conftest.py`): employee update and history rows commit together, and a forced failure on the history insert leaves the employee unchanged. Web: the drawer shows "Enter the date the change takes effect." when something changed and the date is empty.
  - |
    AC8, parametrised over job, department, manager:
    ```python
    r = await client.get(f"/employees/{EMP}/history")   # caller = HR
    assert r.status_code == 200
    assert [(h["field"], h["effective_date"]) for h in r.json()] == [(field, "2024-03-01")]
    ```
    plus a newest-first assertion across three rows. Web `EmploymentHistory.test.tsx`: `expect(screen.getByText('1 March 2024')).toBeInTheDocument()` and the field badge; an empty list renders "No changes recorded yet".
  - |
    AC9, parametrised over the three fields, caller is the employee themself:
    ```python
    r = await client.get(f"/employees/{EMP}/history")   # caller.employee_id == EMP
    assert r.status_code == 200 and len(r.json()) == 1
    ```
    and a different employee gets `403`. Web: the own view shows "View my history" and `expect(screen.queryByRole('button', {name: 'Change job, department or manager'})).toBeNull()`.
  - |
    Managers do not see history (supports AC8/AC9 scoping, per the design and item scope), parametrised over the three fields:
    ```python
    r = await client.get(f"/employees/{EMP}/history")   # caller = manager of EMP
    assert r.status_code == 403
    assert "effective_date" not in r.text
    ```
    Unit: `assert can_view_history(manager_caller, EMP) is False`. `PUT .../structure` as manager is 403. Web: `expect(screen.queryByRole('button', {name: /history/i})).toBeNull()` and the history view shows "Employment history isn't available to you" with no list.
  - |
    Cross-cutting: a caller from another organisation gets 404 on `GET /employees/{id}` and `/history` (every repository query is organisation scoped, ADR-0009); `get_caller` with no verifier and `trust_dev_caller_headers` False returns 401. Existing `test_health.py`, `test_stock_api.py`, `DashboardPage.test.tsx`, `MovementDrawer.test.tsx` stay green; `App.test.tsx` still asserts Overview is `aria-current="page"` and gains a case that Items is current once selected. Drawer accessibility: `role="dialog"` labelled by its title, Escape closes it and focus returns to the trigger. Migration: a test that creates the 0001 schema with an `items` row, applies 0002, and asserts the row is still readable (0002 only adds tables).
  - |
    E2E (`apps/web/e2e/app.spec.ts`, existing `mockApi` extended): HR opens `/?employee=<id>` via Items, opens the drawer, saves with no department and sees the error, then saves a valid change and sees the new department and a toast; existing Dashboard scenarios unchanged.

assumptions_or_open_questions:
  - |
    Access & Roles and Cognito verification (ADR-0004) are not in the repo (`app/tenancy.py` is a single-organisation stopgap and nothing carries a role). This plan adds `get_caller` as the seam that fails closed (401) with an off-by-default dev-header switch. Until real verification exists, no role-based screen works in a deployed environment. Should this story wait for Access & Roles?
  - |
    The employee record (STORY-022) is not in the repo (searched `services/api/app` and `apps/web/src`; no employee model, router or component). This plan creates a minimal `employees` table with the fields the design shows. If STORY-022 lands first, replace that part with an add-columns migration onto its table, with department and manager nullable until HR assigns them, enforced by the service.
  - |
    No employee directory exists to navigate from, so the Items view selects the employee with `?employee=<uuid>`. Confirm, or provide the directory entry point.
  - |
    Open in the item: whether managers see history. Planned as NOT shown (the design's manager alert says history is shown only to HR and the employee). If that changes, only `can_view_history` and the profile's manager view change.
  - |
    Assumed: a first assignment (previous value empty) sets the value and writes no history row; only changes to an existing value are recorded.
  - |
    Assumed: one effective date per save applies to every changed field, each field gets its own row. A future date is stored and shown as given; the current value changes at save time, not on the effective date. Confirm whether a future date should defer the change.
  - |
    Assumed: jobs and departments are a fixed list per organisation maintained elsewhere (seeded; no admin screen).
  - |
    Assumed: a manager is another employee in the same organisation; self-management and reporting cycles are not rejected as no criterion asks for it.
  - |
    Retention, audit logging of employee changes and expected scale (epic and CHORE-021 questions) cannot be answered from the code. History rows are kept indefinitely and never deleted by this story; scale follows ADR-0006 (10,000 users, 100 concurrent), which an indexed history query serves.
  - |
    `apps/web/design/tokens.css` lines 70-72 set `--duration-fast`, `--duration-spin`, `--duration-pulse` to `[object Object]` (generator bug), so transitions and skeleton animation using them are invalid. Needs a fix in the design system source, outside this story; the plan does not hand-edit generated tokens.

decisions:
  - decision: Add a `get_caller` dependency that fails closed with 401 and an off-by-default dev-header switch.
    rationale: Roles do not exist in the repo yet; a single seam lets Access & Roles and Cognito plug in later while every endpoint is already authorised the same way.
    alternatives:
      - Trust a role header unconditionally
      - Wait for Access & Roles before starting
    durable: true
    evidence:
      - services/api/app/tenancy.py (single-organisation stopgap, no role)
      - Plan scope item 3 (app/auth.py)
    scope: api
    status: follows
    follows_adr: [ADR-0004]
  - decision: Scope every repository query by `organisation_id` and put `organisation_id` on every new table.
    rationale: Tenant rule applies to all four new tables.
    alternatives: []
    durable: false
    evidence: []
    scope: api
    status: follows
    follows_adr: [ADR-0009, ADR-0002, ADR-0003]
  - decision: Keep departments flat with no parent column, and store history as name snapshots plus ids.
    rationale: AC4 requires a single level; snapshots keep history readable if a name later changes.
    alternatives:
      - Nullable parent_id left unused
      - History with ids only, names joined at read time
    durable: true
    evidence:
      - services/api/app/models.py (new Department model)
    scope: api
    status: proposed
  - decision: Write the employee row and its history rows in one transaction.
    rationale: A saved change must never lack its history entry.
    alternatives:
      - Database trigger
    durable: false
    evidence: []
    scope: api
    status: proposed
  - decision: Return a `viewer` field on the employee response and let the UI render by it.
    rationale: The UI never decides permissions itself; the API stays the single authority.
    alternatives:
      - Separate whoami endpoint
    durable: false
    evidence: []
    scope: project-wide
    status: proposed
  - decision: Add no router or UI library; App.tsx switches views with state and reads `?employee=` for the employee.
    rationale: No directory or router exists yet and the story needs two views.
    alternatives:
      - Add react-router
    durable: false
    evidence: []
    scope: web
    status: proposed

open_questions:
  - question: Should a change with a future effective date take effect on that date rather than at save time?
    options:
      - Apply at save time and record the date
      - Defer until the effective date
    recommendation: Apply at save time and record the date
    rationale: No acceptance criterion asks for deferral, and deferring needs a scheduler and a pending state; it can be added later.
    durable: true

estimated_points: 8

package_dependencies: []

notes: |
  ### Data & rollout

  - **Existing data**: migration 0002 only creates four new tables; `items` and `stock_movements` are untouched, so existing rows are unaffected. `employees.department_id` and `manager_id` are NOT NULL, which is safe because the table is new.
  - **Backfill / seed**: none for production. Jobs, departments and employees must be provisioned (the import or an admin story); `app/seed.py` gains an idempotent dev seed (skips when the organisation already has departments).
  - **Settings**: new `API_TRUST_DEV_CALLER_HEADERS`, default false (safe when unset, requests get 401), defined in `app/config.py`. Never enable outside local development.
  - **Provisioning**: `cd services/api && uv run alembic upgrade head`; caller identity and roles come from Access & Roles.
  - **Order and rollback**: migrate before deploying the new API image. Rollback is `alembic downgrade -1`, which drops the four new tables.
  - Alembic is already a dependency with `migrations/env.py` and revision 0001, so no new package is needed.

  Nothing in the web or API gets a pre-existing `auth.py` or `repositories/` package: both are new (checked with Glob of `services/api/app`).

  ```mermaid
  flowchart TD
    App[web App.tsx] --> Shell[AppShell.tsx]
    App --> Profile[employment screens]
    Profile --> Client[api/client.ts]
    Client -->|HTTP /api| Router[routers/employees.py]
    Router --> Auth[auth.py get_caller]
    Router --> Svc[services/employment_structure.py]
    Router --> Repo[repositories/employment.py]
    Repo --> Models[models.py]
    Models --> DB[(PostgreSQL)]
    Main[main.py] --> Router
    Main --> Stock[routers/stock_movements.py]
    Config[config.py] --> Auth
    classDef touched fill:#f96,color:#000
    class App,Shell,Profile,Client,Router,Auth,Svc,Repo,Models,Main,Config touched
  ```

  Orange nodes are new or modified. Design adherence: single centred column, phone-first, drawer for editing a record, toast only for confirmation, one primary button per screen and drawer, sentence-case copy as in the prototype. Tokens used: `--space-1..4`, `--color-fg`, `--color-fg-muted`, `--color-border`, `--color-danger`, `--color-info(-bg)`, `--color-warning(-bg)`, `--font-size-sm/lg/xl`, `--border-width`, `--size-tap`, `--size-container`, `--size-drawer`; all confirmed present in `apps/web/design/tokens.css` except the broken `--duration-*` (see open questions).

review_focus: |
  IN: job, department and manager assignment with all three required, dated history for all three fields, visibility (HR and the employee see history, managers get 403), and the three designed screens on the existing AppShell. OUT: real Cognito and Access & Roles, org chart, employee import and directory, retention and audit logging, deferring changes to a future effective date. Riskiest areas: authorisation on `/history` and `/structure`, organisation scoping of every query (ADR-0009), and writing the employee row and history rows in one transaction. Deliberate: no parent column on departments, history stores name snapshots, no router or UI library added, and `get_caller` is a stub seam that fails closed.
