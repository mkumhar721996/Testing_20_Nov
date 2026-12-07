summary: |
  Add image upload with validation. A signed-in user picks a JPG/JPEG or PNG file of at most 5 MB (5,242,880 bytes) in a new `ImageUpload` control; anything else is refused with an inline error next to the control ("file type is not allowed" / "file size is not allowed"). The Core API gets a new authoritative endpoint `POST /uploads` that checks the extension, the file's real content (magic bytes, so a PNG renamed `.jpg` is rejected) and the byte size, and returns 201 with file metadata or a 415/413 with a machine-readable code. The Web App checks extension and size first for instant feedback and shows the API's error for anything only the server can detect. Nothing is persisted (see open questions).
scope:
  - description: |
      Core API validation service (pure, no I/O). Signature:

      ```python
      MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5_242_880

      class UploadRejected(Exception):
          code: str  # "file_type_not_allowed" | "file_too_large"

      def validate_image(filename: str, content: bytes) -> str:
          """Return the detected content type ("image/jpeg" | "image/png") or raise UploadRejected."""
      ```

      Rules, in this order: (1) extension (case-insensitive) must be `.jpg`, `.jpeg` or `.png`, else `file_type_not_allowed`; (2) content must start with the JPEG magic `FF D8 FF` or the PNG magic `89 50 4E 47 0D 0A 1A 0A`, else `file_type_not_allowed`; (3) the detected format must match the extension (`.png` -> PNG, `.jpg`/`.jpeg` -> JPEG), else `file_type_not_allowed` (AC9); (4) `len(content) > MAX_IMAGE_BYTES` -> `file_too_large`. Type is checked before size so a large PDF reports the type error.
    files:
      - services/api/app/services/uploads.py
    rationale: |
      Keeps rules testable without HTTP and keeps the router thin, matching the existing `services/stock.py` / `routers/stock_movements.py` split.
  - description: |
      `POST /uploads` router, multipart field `file`. Depends on `current_organisation_id` (same as `routers/items.py`) so only an authenticated caller in an organisation can use it. Reads at most `MAX_IMAGE_BYTES + 1` bytes from the upload (`await file.read(MAX_IMAGE_BYTES + 1)`) so an oversized upload is never fully buffered. Maps `UploadRejected("file_type_not_allowed")` to HTTP 415 and `UploadRejected("file_too_large")` to HTTP 413, both as `{"detail": {"code": <code>}}` (same error envelope as `item_not_found` / `insufficient_stock`). Success returns 201 with `UploadRead {filename: str, content_type: str, size: int}`. Register the router in `main.py`; add `UploadRead` to `schemas.py`; refresh `openapi.json`.
    files:
      - services/api/app/routers/uploads.py
      - services/api/app/schemas.py
      - services/api/app/main.py
      - services/api/openapi.json
    rationale: |
      The server is the only trustworthy check (ADR-0001/0002: screens reach data only through the Core API, which authorises each request); client checks are convenience only.
  - description: |
      Add `python-multipart` (FastAPI needs it for `UploadFile`/`Form`). Installed with `cd services/api && uv add "python-multipart>=0.0.12"`, which updates `pyproject.toml` and `uv.lock`.
    files:
      - services/api/pyproject.toml
      - services/api/uv.lock
    rationale: |
      Without it FastAPI refuses to start a route that declares `UploadFile`.
  - description: |
      Web client plumbing. `api/types.ts` gets `UploadedImage = { filename: string; content_type: string; size: number }`. `api/client.ts` gets:

      ```ts
      export async function uploadImage(file: File): Promise<UploadedImage>
      ```

      It POSTs `FormData` with field `file` to `/uploads` and must NOT set `Content-Type` (the browser adds the multipart boundary). Because `request()` already throws `ApiError(res.status, detail?.code)`, a rejection surfaces as `ApiError` with `code` `file_type_not_allowed` or `file_too_large`. `request()` currently always receives a JSON body via `init`; it needs no change.
    files:
      - apps/web/src/api/client.ts
      - apps/web/src/api/types.ts
    rationale: |
      Reuses the one fetch wrapper and error type the Dashboard already uses.
  - description: |
      Pure client-side validator, same shape as `validateMovement.ts`:

      ```ts
      export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5,242,880
      export const FILE_TYPE_ERROR = 'This file type is not allowed. Upload a JPG or PNG image.'
      export const FILE_SIZE_ERROR = 'This file size is not allowed. The maximum is 5 MB.'
      export function validateImageFile(file: { name: string; size: number }): string | undefined
      ```

      Extension (case-insensitive) must be `.jpg`, `.jpeg` or `.png`, checked first; then `size > MAX_IMAGE_BYTES` gives the size error. Returns `undefined` when valid. Browser MIME type is deliberately not used (it is derived from the extension, so it adds nothing; content sniffing is the server's job).
    files:
      - apps/web/src/features/uploads/validateImageFile.ts
    rationale: |
      Instant feedback and no wasted 5 MB upload for obvious mistakes.
  - description: |
      `ImageUpload` component: a `.field` containing a `<label className="field-label" htmlFor="image-upload">Image</label>`, `<input id="image-upload" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" className="input">`, a `.field-hint` ("JPG or PNG, up to 5 MB.") and, when an error exists, `<span className="field-error" id="image-upload-err" role="alert">` immediately after the input (so the message is next to the control), with `aria-invalid` and `aria-describedby` on the input and the `is-invalid` modifier, exactly as `MovementDrawer` does for its fields. On change: run `validateImageFile`; if it returns a message show it and do not call the API; otherwise call `uploadImage`, and on `ApiError` code `file_type_not_allowed` show `FILE_TYPE_ERROR`, code `file_too_large` show `FILE_SIZE_ERROR`, anything else show a generic "The image could not be uploaded. Check your connection, then try again." Props: `{ onUploaded?: (u: UploadedImage) => void }`. On success show "Uploaded <filename>." in a `role="status"` line and clear any error.
    files:
      - apps/web/src/features/uploads/ImageUpload.tsx
    rationale: |
      Reuses the design system's existing classes already loaded through `apps/web/src/index.css` (`@import "../design/tokens.css"` line 2, `@import "../design/prototype-utils.css"` line 3): `field`, `field-label`, `field-hint`, `field-error`, `input`, `is-invalid`, `card`. No new CSS, no colour or pixel literals; error colour comes from `--color-danger` via `.field-error`.
  - description: |
      Mount `ImageUpload` in `DashboardPage` as a `.card` ("Upload image") below the Recent movements card in the populated view, so the control is reachable in the app (see open question on placement).
    files:
      - apps/web/src/features/dashboard/DashboardPage.tsx
    rationale: |
      A component with no mount point cannot satisfy "user can upload".
tests:
  - |
    AC3/AC4/AC5/AC6/AC9/AC10 and server rules, unit, written first in `services/api/tests/unit/test_uploads_service.py`:

    ```python
    JPG = b"\xff\xd8\xff\xe0" + b"\0" * 100
    PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 100

    def pad(head, n): return head + b"\0" * (n - len(head))

    def test_accepts_1mb_jpg_and_png_and_jpeg_extension():
        assert validate_image("a.jpg", pad(JPG, 1_048_576)) == "image/jpeg"
        assert validate_image("a.png", pad(PNG, 1_048_576)) == "image/png"
        assert validate_image("a.jpeg", pad(JPG, 1_048_576)) == "image/jpeg"

    def test_size_boundary():
        assert validate_image("a.jpg", pad(JPG, 5_242_880)) == "image/jpeg"
        with pytest.raises(UploadRejected) as e:
            validate_image("a.jpg", pad(JPG, 5_242_881))
        assert e.value.code == "file_too_large"

    def test_pdf_rejected_as_type():
        with pytest.raises(UploadRejected) as e:
            validate_image("a.pdf", b"%PDF-1.7" + b"\0" * 1_048_000)
        assert e.value.code == "file_type_not_allowed"

    def test_png_renamed_jpg_rejected():
        with pytest.raises(UploadRejected) as e:
            validate_image("a.jpg", pad(PNG, 1_048_576))
        assert e.value.code == "file_type_not_allowed"

    def test_jpg_extension_with_pdf_content_rejected():
        with pytest.raises(UploadRejected):
            validate_image("a.jpg", b"%PDF-1.7")
    ```
  - |
    AC1, AC2, AC10 over HTTP, `services/api/tests/unit/test_uploads_api.py` (uses the existing `client` fixture):

    ```python
    async def test_post_accepts_jpg_png_jpeg(client):
        for name, data, ctype in [("a.jpg", pad(JPG, 1_048_576), "image/jpeg"),
                                  ("a.png", pad(PNG, 1_048_576), "image/png"),
                                  ("a.jpeg", pad(JPG, 1_048_576), "image/jpeg")]:
            resp = await client.post("/uploads", files={"file": (name, data, ctype)})
            assert resp.status_code == 201
            assert resp.json() == {"filename": name, "content_type": ctype, "size": 1_048_576}
    ```
  - |
    AC3, AC7 over HTTP (same file):

    ```python
    async def test_post_rejects_pdf(client):
        resp = await client.post("/uploads", files={"file": ("a.pdf", b"%PDF-1.7" + b"\0" * 1_048_000, "application/pdf")})
        assert resp.status_code == 415
        assert resp.json()["detail"] == {"code": "file_type_not_allowed"}
    ```
  - |
    AC4, AC5, AC6, AC8 over HTTP (same file):

    ```python
    async def test_post_size_boundary(client):
        ok = await client.post("/uploads", files={"file": ("a.jpg", pad(JPG, 5_242_880), "image/jpeg")})
        assert ok.status_code == 201
        for size in (5_242_881, 6 * 1024 * 1024):
            bad = await client.post("/uploads", files={"file": ("a.jpg", pad(JPG, size), "image/jpeg")})
            assert bad.status_code == 413
            assert bad.json()["detail"] == {"code": "file_too_large"}
    ```
  - |
    AC9 over HTTP (same file): a PNG body named `a.jpg` returns 415.

    ```python
    async def test_post_rejects_png_renamed_jpg(client):
        resp = await client.post("/uploads", files={"file": ("a.jpg", pad(PNG, 1_048_576), "image/jpeg")})
        assert resp.status_code == 415
        assert resp.json()["detail"] == {"code": "file_type_not_allowed"}
    ```
  - |
    Client validator, `apps/web/src/features/uploads/validateImageFile.test.ts` (AC1-AC6, AC10):

    ```ts
    const MB = 1024 * 1024
    it('accepts 1 MB jpg, png and jpeg', () => {
      for (const name of ['a.jpg', 'a.png', 'a.jpeg', 'A.JPG']) {
        expect(validateImageFile({ name, size: MB })).toBeUndefined()
      }
    })
    it('rejects other types', () => {
      expect(validateImageFile({ name: 'a.pdf', size: MB })).toBe(FILE_TYPE_ERROR)
    })
    it('enforces the 5 MB boundary', () => {
      expect(validateImageFile({ name: 'a.jpg', size: 5_242_880 })).toBeUndefined()
      expect(validateImageFile({ name: 'a.jpg', size: 5_242_881 })).toBe(FILE_SIZE_ERROR)
      expect(validateImageFile({ name: 'a.jpg', size: 6 * MB })).toBe(FILE_SIZE_ERROR)
    })
    ```
  - |
    Component, `apps/web/src/features/uploads/ImageUpload.test.tsx` (AC7, AC8, AC1/2/10 accepted, AC9 server error). Mock `../../api/client` `uploadImage` with `vi.mock`; use `userEvent.upload` (set `applyAccept: false` so the rejected types still reach the handler). Build large files with `new File([new Uint8Array(n)], name, { type })`:

    ```ts
    it('shows the type error next to the control and does not call the API', async () => {
      await userEvent.upload(screen.getByLabelText('Image'), new File(['x'], 'a.pdf', { type: 'application/pdf' }))
      expect(screen.getByRole('alert')).toHaveTextContent(FILE_TYPE_ERROR)
      expect(screen.getByLabelText('Image')).toHaveAttribute('aria-describedby', expect.stringContaining('image-upload-err'))
      expect(uploadImage).not.toHaveBeenCalled()
    })
    it('shows the size error for a 6 MB jpg', async () => { /* alert has FILE_SIZE_ERROR; uploadImage not called */ })
    it('uploads a 1 MB png and a .jpeg', async () => { /* uploadImage called once per file; no alert; status shows "Uploaded a.png." */ })
    it('shows the type error when the API rejects a renamed file', async () => {
      vi.mocked(uploadImage).mockRejectedValue(new ApiError(415, 'file_type_not_allowed'))
      await userEvent.upload(screen.getByLabelText('Image'), new File([new Uint8Array(MB)], 'a.jpg', { type: 'image/jpeg' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(FILE_TYPE_ERROR)
    })
    ```
  - |
    `apps/web/src/features/dashboard/DashboardPage.test.tsx`: extend the populated-view test with `expect(screen.getByLabelText('Image')).toBeInTheDocument()` so the mount is covered, and confirm the existing tests still pass. Narrow commands: `cd services/api && uv run pytest tests/unit/test_uploads_service.py tests/unit/test_uploads_api.py` and `cd apps/web && pnpm test src/features/uploads src/features/dashboard/DashboardPage.test.tsx`.
assumptions_or_open_questions:
  - |
    The story does not say what the image is for (item photo, profile picture, movement attachment) or where the upload control lives. This plan builds a self-contained control and mounts it on the Dashboard (see open_questions).
  - |
    The story says "accepted" but not that the file is stored or shown. This plan validates and acknowledges only; it does not persist. Storing it needs a decision on where (S3 would be a new integration per ADR-0010) and a migration, which is a larger piece of work that should be its own story.
  - |
    "JPG" is treated as JPEG: `.jpg` and `.jpeg` (any case) are accepted (AC10). Uppercase `.JPG` and `.PNG` are accepted too; the story is silent on this.
  - |
    The 5 MB limit is 5 MiB = 5,242,880 bytes, as AC5 and AC6 fix it. The exact wording of the two error messages is mine; the story only requires that they state the type or size is not allowed.
  - |
    A reverse proxy or the deployed container may impose its own body-size limit below 5 MB; none was inspected, since no deployment config is in this repository's source I read.
decisions:
  - decision: Validate uploads on the Core API as the authoritative check, with client checks only as a convenience.
    rationale: |
      A browser's MIME type comes from the extension and can be forged, so it cannot catch AC9 (PNG renamed to .jpg) or an enforced size limit.
    alternatives:
      - Client-side only validation
    durable: true
    evidence:
      - services/api/app/services/uploads.py
    scope: project-wide
    status: follows
    follows_adr:
      - ADR-0001
      - ADR-0002
  - decision: Identify file type by magic bytes and require it to match the extension.
    rationale: |
      Needed for AC9 and avoids adding an imaging library such as Pillow for a two-format check.
    alternatives:
      - Trust the extension or the Content-Type header
      - Decode with Pillow
    durable: false
    evidence: []
    scope: api
    status: proposed
  - decision: Return 415 with code file_type_not_allowed and 413 with code file_too_large, in the existing detail.code envelope.
    rationale: |
      Matches how `insufficient_stock` and `item_not_found` are returned and parsed by `request()` in `client.ts`.
    alternatives:
      - Single 422 for both
    durable: true
    evidence:
      - apps/web/src/api/client.ts
      - services/api/app/routers/stock_movements.py
    scope: api
    status: proposed
  - decision: Add python-multipart to the Core API.
    rationale: |
      FastAPI requires it for multipart `UploadFile` bodies.
    alternatives:
      - Accept a raw image body with a filename header, which avoids the dependency but is non-standard
    durable: true
    evidence:
      - services/api/pyproject.toml
    scope: api
    status: proposed
open_questions:
  - question: Where does the upload control belong in the product, and what is the uploaded image for?
    options:
      - Reusable control mounted on the Dashboard for now
      - Item photo on an item screen
      - Attachment on the Record movement drawer
    recommendation: Reusable control mounted on the Dashboard for now
    rationale: |
      The story gives no host screen, and no item detail screen exists yet. A reusable component can be moved to its real home by the story that defines it with little rework.
    durable: false
  - question: Must an accepted upload be stored, or only validated and acknowledged?
    options:
      - Validate and acknowledge only
      - Store it
    recommendation: Validate and acknowledge only
    rationale: |
      The acceptance criteria only describe accept and reject. Storage needs a bucket or table, a migration and an integration record (ADR-0010) that no AC asks for.
    durable: true
estimated_points: 5
package_dependencies:
  - name: python-multipart
    version: ">=0.0.12"
    ecosystem: pip
    rationale: Required by FastAPI to parse multipart/form-data for the UploadFile parameter of POST /uploads.
    component_id: comp_core_api
notes: |
  ### Data & rollout

  None — no schema, migration, stored data or seed changes (uploads are validated and not persisted). One new dependency (`python-multipart`) is added to `services/api/pyproject.toml` and `uv.lock`; it must be present in the API image, which the normal build installs from the lockfile. No new settings: the 5 MB limit is a code constant in `services/uploads.py` and `validateImageFile.ts`; both must change together. Rollback is reverting the commit; no data is touched.

  ### Notes

  The design system is loaded in `apps/web/src/index.css` (line 2 `@import "../design/tokens.css"`, line 3 `@import "../design/prototype-utils.css"`). The UI step uses only classes defined in `prototype-utils.css` (`field`, `field-label`, `field-hint`, `field-error`, `input`, `btn`, `card`) or `dashboard.css` (`is-invalid` is used by `MovementDrawer` the same way), so no new CSS or literal colours/sizes. The existing `AppShell` is untouched.

  ```mermaid
  flowchart TD
    DP[DashboardPage.tsx] -->|mounts| IU[ImageUpload.tsx]
    IU -->|pre-check| VF[validateImageFile.ts]
    IU -->|POST multipart| CL[api/client.ts uploadImage]
    CL -->|/api/uploads| UR[routers/uploads.py]
    UR --> US[services/uploads.py validate_image]
    UR -->|tenancy dep| TN[tenancy.py current_organisation_id]
    MN[main.py] -->|include_router| UR
    classDef touched fill:#f96,color:#000
    class DP,IU,VF,CL,UR,US,MN touched
  ```
review_focus: |
  IN scope: the validation rules (JPG/JPEG/PNG, 5,242,880-byte inclusive limit, content must match extension), the `POST /uploads` endpoint, and one reusable `ImageUpload` control mounted on the Dashboard. OUT: any storage, display or use of the uploaded image. Riskiest part is the boundary and ordering logic (5,242,880 accepted, 5,242,881 rejected; type checked before size; the body read capped at limit + 1) and the server-side magic-byte check behind AC9. The client check deliberately ignores browser MIME type, and the Dashboard mount is a placeholder pending the open question on placement.
