"""Localize server messages per request. Stored board content has no UI language."""
from contextvars import ContextVar
from functools import wraps


language = ContextVar("meluet_language", default="en")


def tr(english, russian):
    return russian if language.get() == "ru" else english


def localized_request(handler):
    """Unspecified clients, including the MCP bridge, receive English messages."""
    @wraps(handler)
    def localized(self):
        requested = self.headers.get("X-Meluet-Language")
        token = language.set("ru" if requested == "ru" else "en")
        try:
            return handler(self)
        finally:
            language.reset(token)

    return localized
