import logging

from fastapi import APIRouter, Depends, HTTPException, status

from app.schemas import LoginRequest, LoginResponse
from app.services.auth import Authenticator, get_authenticator

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/auth/login", response_model=LoginResponse)
def login(body: LoginRequest, auth: Authenticator = Depends(get_authenticator)) -> LoginResponse:
    token = auth.authenticate(body.username, body.password)
    if token is None:
        logger.info("login attempt username=%r outcome=rejected", body.username)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail={"code": "invalid_credentials"})
    logger.info("login attempt username=%r outcome=accepted", body.username)
    return LoginResponse(access_token=token)
