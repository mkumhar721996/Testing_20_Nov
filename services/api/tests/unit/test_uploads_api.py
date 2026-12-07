from tests.unit.test_uploads_service import JPG, PNG, pad


async def test_post_accepts_jpg_png_jpeg(client):
    for name, data, ctype in [
        ("a.jpg", pad(JPG, 1_048_576), "image/jpeg"),
        ("a.png", pad(PNG, 1_048_576), "image/png"),
        ("a.jpeg", pad(JPG, 1_048_576), "image/jpeg"),
    ]:
        resp = await client.post("/uploads", files={"file": (name, data, ctype)})
        assert resp.status_code == 201
        assert resp.json() == {"filename": name, "content_type": ctype, "size": 1_048_576}


async def test_post_rejects_pdf(client):
    resp = await client.post(
        "/uploads", files={"file": ("a.pdf", b"%PDF-1.7" + b"\0" * 1_048_000, "application/pdf")}
    )
    assert resp.status_code == 415
    assert resp.json()["detail"] == {"code": "file_type_not_allowed"}


async def test_post_size_boundary(client):
    ok = await client.post("/uploads", files={"file": ("a.jpg", pad(JPG, 5_242_880), "image/jpeg")})
    assert ok.status_code == 201
    for size in (5_242_881, 6 * 1024 * 1024):
        bad = await client.post(
            "/uploads", files={"file": ("a.jpg", pad(JPG, size), "image/jpeg")}
        )
        assert bad.status_code == 413
        assert bad.json()["detail"] == {"code": "file_too_large"}


async def test_post_rejects_png_renamed_jpg(client):
    resp = await client.post(
        "/uploads", files={"file": ("a.jpg", pad(PNG, 1_048_576), "image/jpeg")}
    )
    assert resp.status_code == 415
    assert resp.json()["detail"] == {"code": "file_type_not_allowed"}
