import logging

from asyncpg import CannotConnectNowError, InterfaceError, InvalidAuthorizationSpecificationError, PostgresConnectionError
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    error: ErrorDetail


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **details: object):
        super().__init__(message)
        self.status = status
        self.error = ErrorDetail(code=code, message=message, details=details)


def error_response(exc: ApiError, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status,
        content=ErrorResponse(error=exc.error).model_dump(mode="json"),
        headers=headers,
    )


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, exc: ApiError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None
        return error_response(exc, headers)

    @app.exception_handler(RequestValidationError)
    async def request_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        issues = [
            {"location": error["loc"][:-1] if error["type"] == "extra_forbidden" else error["loc"],
             "type": error["type"]}
            for error in exc.errors()
        ]
        return error_response(ApiError(422, "VALIDATION_ERROR", "Request validation failed.", issues=issues))

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        return error_response(ApiError(exc.status_code, f"HTTP_{exc.status_code}", str(exc.detail)), exc.headers)

    async def database_error(_: Request, exc: Exception) -> JSONResponse:
        logger.warning("Database connection failed (%s)", type(exc).__name__)
        return error_response(ApiError(503, "DATABASE_UNAVAILABLE", "Database is unavailable."))

    for error_type in (PostgresConnectionError, CannotConnectNowError, InvalidAuthorizationSpecificationError,
                       InterfaceError, OSError, TimeoutError):
        app.add_exception_handler(error_type, database_error)

    @app.middleware("http")
    async def unexpected_error(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception as exc:
            logger.error("Unhandled request error (%s)", type(exc).__name__)
            return error_response(ApiError(500, "INTERNAL_ERROR", "Internal server error."))
