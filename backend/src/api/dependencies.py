"""Dependency injection and error handling for FastAPI application."""

import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from src.api.middleware import internal_error_response
from src.config import logger


def setup_error_handlers(app: FastAPI) -> None:
    """Configure error handlers for the FastAPI application.

    Args:
        app: FastAPI application instance
    """

    # Registered for Starlette's HTTPException (FastAPI's subclasses it) so the
    # router's own 404 / 405 get the envelope too.
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        """Handle HTTP exceptions with structured error responses.

        Args:
            request: FastAPI request object
            exc: HTTPException instance (FastAPI's or Starlette's)

        Returns:
            JSONResponse with error details
        """
        # 4xx is the caller's mistake (bad input, rate limit): WARNING, so ERROR
        # stays reserved for failures on our side worth alerting on.
        level = logging.ERROR if exc.status_code >= 500 else logging.WARNING
        logger.log(
            level,
            f"{request.method} {request.url.path}: HTTP {exc.status_code}: {exc.detail}",
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "type": "HTTPException",
                    "status_code": exc.status_code,
                    "detail": exc.detail,
                    "path": request.url.path,
                }
            },
            # Keep headers the raiser set, e.g. Retry-After on a 503.
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        """Handle request validation errors with detailed feedback.

        Args:
            request: FastAPI request object
            exc: RequestValidationError instance

        Returns:
            JSONResponse with validation error details
        """
        logger.warning(
            f"{request.method} {request.url.path}: validation error: {exc.errors()}",
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "type": "ValidationError",
                    "status_code": status.HTTP_422_UNPROCESSABLE_CONTENT,
                    "detail": "Request validation failed",
                    "errors": exc.errors(),
                    "path": request.url.path,
                }
            },
        )

    # Fallback only: unhandled exceptions are normally turned into a 500 by
    # UnhandledErrorMiddleware, inside CORS and the security headers. A handler
    # registered for Exception runs in Starlette's outermost
    # ServerErrorMiddleware, so its response has neither; it still catches an
    # error raised by a middleware outside UnhandledErrorMiddleware.
    @app.exception_handler(Exception)
    async def general_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        """Handle unexpected exceptions with safe error responses."""
        return internal_error_response(request, exc)
