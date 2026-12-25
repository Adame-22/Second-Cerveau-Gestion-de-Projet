"""Vercel function: log in with the access code (sets a signed session cookie), check the session, log out."""

import json
import sys
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import web_auth  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def _send(self, status, body, cookie=None):
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if web_auth.has_session(self.headers):
            return self._send(200, {"ok": True})
        return self._send(401, {"error": "Non connecte."})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 2000:
            return self._send(400, {"error": "Requete invalide."})
        try:
            payload = json.loads(self.rfile.read(length))
        except ValueError:
            return self._send(400, {"error": "Requete invalide."})
        if not isinstance(payload, dict):
            return self._send(400, {"error": "Requete invalide."})
        if payload.get("logout"):
            return self._send(200, {"ok": True}, web_auth.clear_cookie())
        if web_auth.check_code(payload.get("code", "")):
            return self._send(200, {"ok": True}, web_auth.session_cookie(web_auth.make_token()))
        time.sleep(1.5)
        return self._send(401, {"error": "Code incorrect."})

    def log_message(self, *args):
        pass
