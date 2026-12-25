"""Login sessions for the web version: the access code is checked once, then a signed cookie is used."""

import hashlib
import hmac
import os
import time
from http.cookies import SimpleCookie

COOKIE = "osint_session"
MAX_AGE = 30 * 24 * 3600


def _secret():
    return os.environ.get("OSINT_ACCESS_KEY", "")


def _sign(exp):
    return hmac.new(_secret().encode(), f"session:{exp}".encode(), hashlib.sha256).hexdigest()


def check_code(code):
    secret = _secret()
    return bool(secret) and hmac.compare_digest(str(code or "").encode(), secret.encode())


def make_token(now=None):
    exp = int((now or time.time()) + MAX_AGE)
    return f"{exp}.{_sign(exp)}"


def valid_token(token, now=None):
    if not _secret() or not token or "." not in token:
        return False
    exp, sig = token.split(".", 1)
    if not exp.isdigit() or int(exp) < (now or time.time()):
        return False
    return hmac.compare_digest(sig, _sign(int(exp)))


def has_session(headers):
    cookie = SimpleCookie()
    try:
        cookie.load(headers.get("Cookie", "") or "")
    except Exception:
        return False
    morsel = cookie.get(COOKIE)
    return valid_token(morsel.value if morsel else "")


def is_authorized(headers):
    key = headers.get("X-Access-Key", "")
    return check_code(key) if key else has_session(headers)


def session_cookie(token):
    return f"{COOKIE}={token}; Path=/; Max-Age={MAX_AGE}; HttpOnly; Secure; SameSite=Strict"


def clear_cookie():
    return f"{COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict"
