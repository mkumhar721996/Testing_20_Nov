import pytest

from app.services.uploads import UploadRejected, validate_image

JPG = b"\xff\xd8\xff\xe0" + b"\0" * 100
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 100


def pad(head, n):
    return head + b"\0" * (n - len(head))


def test_accepts_1mb_jpg_and_png_and_jpeg_extension():
    assert validate_image("a.jpg", pad(JPG, 1_048_576)) == "image/jpeg"
    assert validate_image("a.png", pad(PNG, 1_048_576)) == "image/png"
    assert validate_image("a.jpeg", pad(JPG, 1_048_576)) == "image/jpeg"
    assert validate_image("A.JPG", pad(JPG, 1_048_576)) == "image/jpeg"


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
