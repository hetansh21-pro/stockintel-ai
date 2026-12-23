import time
from collections import defaultdict, deque
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.core.config import get_settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Simple sliding-window per-IP rate limiter for API protection."""

    def __init__(self, app):
        super().__init__(app)
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if (
            request.url.path in ("/api/health", "/docs", "/openapi.json")
            or request.url.path.endswith("/live-tick")
            or request.url.path.endswith("/live-stream")
            or request.url.path.endswith("/live-quotes")
        ):
            return await call_next(request)

        settings = get_settings()
        limit = settings.RATE_LIMIT_RPM
        client_ip = request.client.host if request.client else "unknown"
        now = time.time()
        window_start = now - 60.0

        bucket = self._hits[client_ip]
        while bucket and bucket[0] < window_start:
            bucket.popleft()

        if len(bucket) >= limit:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit exceeded. Please wait before sending more requests.",
                    "limit_per_minute": limit,
                },
            )

        bucket.append(now)
        response: Response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(max(0, limit - len(bucket)))
        return response
