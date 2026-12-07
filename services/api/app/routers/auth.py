from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.schemas import LoginRequest, LoginResponse
from app.services.identity import (
    IdentityProvider,
    IdentityUnavailable,
    InvalidCredentials,
    get_identity_provider,
)

router = APIRouter()


@router.post("/auth/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    response: Response,
    identity: IdentityProvider = Depends(get_identity_provider),
) -> LoginResponse:
    try:
        tokens = identity.login(payload.email, payload.password)
    except InvalidCredentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail={"code": "invalid_credentials"})
    except IdentityUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail={"code": "identity_unavailable"}
        )
    response.set_cookie(
        "session",
        tokens.access_token,
        max_age=tokens.expires_in,
        path="/",
        httponly=True,
        secure=True,
        samesite="lax",
    )
    return LoginResponse(email=payload.email)
