from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

from app.schemas import UploadRead
from app.services.uploads import MAX_IMAGE_BYTES, UploadRejected, validate_image
from app.tenancy import current_organisation_id

router = APIRouter()

_STATUS = {
    "file_type_not_allowed": 415,
    "file_too_large": 413,
}


@router.post("/uploads", response_model=UploadRead, status_code=status.HTTP_201_CREATED)
async def create_upload(
    file: UploadFile,
    organisation_id: UUID = Depends(current_organisation_id),
) -> UploadRead:
    # One byte past the limit is enough to detect an oversized file without buffering it all.
    content = await file.read(MAX_IMAGE_BYTES + 1)
    filename = file.filename or ""
    try:
        content_type = validate_image(filename, content)
    except UploadRejected as exc:
        raise HTTPException(_STATUS[exc.code], detail={"code": exc.code})
    return UploadRead(filename=filename, content_type=content_type, size=len(content))
