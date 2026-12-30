import json
import time
from typing import Any, Optional

from app.core.config import get_settings


class CacheManager:
    """TTL cache with optional Redis backend and automatic in-memory fallback."""

    def __init__(self):
        self._memory: dict[str, tuple[float, str]] = {}
        self._redis = None
        settings = get_settings()
        if settings.REDIS_URL:
            try:
                import redis  # type: ignore

                client = redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=1.5)
                client.ping()
                self._redis = client
            except Exception:
                self._redis = None

    @property
    def backend_name(self) -> str:
        return "redis" if self._redis is not None else "in_memory"

    def get(self, key: str) -> Optional[Any]:
        if self._redis is not None:
            try:
                raw = self._redis.get(key)
                return json.loads(raw) if raw is not None else None
            except Exception:
                pass
        item = self._memory.get(key)
        if not item:
            return None
        expires_at, raw = item
        if time.time() > expires_at:
            self._memory.pop(key, None)
            return None
        return json.loads(raw)

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else get_settings().CACHE_TTL_SECONDS
        raw = json.dumps(value, default=str)
        if self._redis is not None:
            try:
                self._redis.setex(key, ttl, raw)
                return
            except Exception:
                pass
        self._memory[key] = (time.time() + ttl, raw)

    def delete(self, key: str) -> None:
        if self._redis is not None:
            try:
                self._redis.delete(key)
            except Exception:
                pass
        self._memory.pop(key, None)

    def delete_prefix(self, prefix: str) -> None:
        if self._redis is not None:
            try:
                keys = list(self._redis.scan_iter(match=f"{prefix}*"))
                if keys:
                    self._redis.delete(*keys)
            except Exception:
                pass
        for k in [key for key in self._memory.keys() if key.startswith(prefix)]:
            self._memory.pop(k, None)


cache = CacheManager()
