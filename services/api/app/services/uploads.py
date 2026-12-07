MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5_242_880

JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"

# extension -> (magic bytes, content type)
_FORMATS = {
    ".jpg": (JPEG_MAGIC, "image/jpeg"),
    ".jpeg": (JPEG_MAGIC, "image/jpeg"),
    ".png": (PNG_MAGIC, "image/png"),
}


class UploadRejected(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def validate_image(filename: str, content: bytes) -> str:
    """Return the detected content type ("image/jpeg" | "image/png") or raise UploadRejected."""
    dot = filename.rfind(".")
    expected = _FORMATS.get(filename[dot:].lower()) if dot != -1 else None
    if expected is None or not content.startswith(expected[0]):
        raise UploadRejected("file_type_not_allowed")
    if len(content) > MAX_IMAGE_BYTES:
        raise UploadRejected("file_too_large")
    return expected[1]
