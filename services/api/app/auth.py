from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from fastapi import Header, HTTPException, status

from app.config import settings

Role = Literal["hr", "employee", "manager"]


@dataclass(frozen=True)
class Caller:
    user_id: UUID
    organisation_id: UUID
    role: Role
    employee_id: UUID | None


def get_caller(
    x_dev_role: str | None = Header(default=None),
    x_dev_employee_id: str | None = Header(default=None),
) -> Caller:
    """The authenticated caller. Seam for Access & Roles and Cognito verification (ADR-0004).

    Fails closed: without a verifier the only way in is the local-development header switch.
    """
    if not settings.trust_dev_caller_headers:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail={"code": "unauthenticated"})
    if x_dev_role not in ("hr", "employee", "manager"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail={"code": "unauthenticated"})
    try:
        employee_id = UUID(x_dev_employee_id) if x_dev_employee_id else None
    except ValueError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail={"code": "unauthenticated"})
    return Caller(
        user_id=employee_id or UUID(int=0),
        organisation_id=settings.default_organisation_id,
        role=x_dev_role,
        employee_id=employee_id,
    )
