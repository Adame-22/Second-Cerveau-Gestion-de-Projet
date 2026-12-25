"""Vercel function: runs an OSINT audit and returns the report. Nothing is stored server-side."""

import base64
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import osint_runner as runner  # noqa: E402
import web_auth  # noqa: E402

MAX_BODY = 40_000
MAX_ITEMS = 5
WEB_SKIPS = ["maigret"]


def _list(value):
    if isinstance(value, str):
        value = value.replace(",", "\n").splitlines()
    return [v.strip() for v in (value or []) if str(v).strip()][:MAX_ITEMS]


def build_argv(payload, out_dir):
    mandat = str(payload.get("mandat", "")).strip()[:80]
    argv = ["--output-dir", str(out_dir), "--quiet", "--xlsx",
            "--tool-timeout", "170", "--timeout", "8"]
    notes = str(payload.get("notes", "")).strip()[:20000]
    if notes:
        notes_file = Path(out_dir) / "constatations.txt"
        notes_file.write_text(notes, encoding="utf-8")
        argv += ["--notes-file", str(notes_file)]
    if mandat:
        argv += ["--mandat", mandat]
    nom = str(payload.get("nom", "")).strip()
    if nom:
        argv += ["--nom", nom]
    targets = 0
    checks = (("--email", "emails", runner.EMAIL_RE, "Email invalide"),
              ("--username", "usernames", runner.USERNAME_RE, "Pseudo invalide (lettres, chiffres, . _ - ; sans espace)"),
              ("--phone", "phones", runner.PHONE_RE, "Telephone invalide (format +33...)"))
    for flag, key, pattern, label in checks:
        for value in _list(payload.get(key)):
            if not pattern.match(value):
                raise ValueError(f"{label} : {value}")
            argv += [flag, value]
            targets += 1
    adresse = str(payload.get("adresse", "")).strip()[:200]
    if adresse:
        argv += ["--adresse", adresse]
    if not targets and not nom and not adresse:
        raise ValueError("Indiquez au moins un nom, une adresse, un email, un pseudo ou un telephone.")
    skips = set(WEB_SKIPS)
    if payload.get("deep"):
        skips.discard("maigret")
    for skip in sorted(skips):
        argv += ["--skip", skip]
    return argv


def run_scan(payload):
    out_dir = Path(tempfile.mkdtemp(prefix="osint_"))
    try:
        argv = build_argv(payload, out_dir)
        with contextlib.redirect_stdout(io.StringIO()):
            try:
                runner.main(argv)
            except SystemExit as exc:
                if exc.code == 2:
                    raise ValueError("Identifiants invalides : verifiez le format des emails, pseudos et telephones.")
        report = next(out_dir.rglob("RAPPORT.md"), None)
        if report is None:
            raise RuntimeError("Le rapport n'a pas ete genere.")
        result = {"report": report.read_text(encoding="utf-8")}
        data = next(out_dir.rglob("resultats.json"), None)
        if data:
            result["data"] = json.loads(data.read_text(encoding="utf-8"))
        xlsx = next(out_dir.rglob("resultats.xlsx"), None)
        if xlsx:
            result["xlsx_base64"] = base64.b64encode(xlsx.read_bytes()).decode()
        return result
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)


class handler(BaseHTTPRequestHandler):
    def _send(self, status, body):
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if not web_auth.is_authorized(self.headers):
            return self._send(401, {"error": "Non connecte."})
        return self._send(200, {"ok": True})

    def do_POST(self):
        if not web_auth.is_authorized(self.headers):
            return self._send(401, {"error": "Non connecte."})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self._send(400, {"error": "Requete invalide."})
        try:
            payload = json.loads(self.rfile.read(length))
            return self._send(200, run_scan(payload))
        except ValueError as exc:
            return self._send(400, {"error": str(exc)})
        except Exception:
            return self._send(500, {"error": "Erreur interne pendant l'analyse."})

    def log_message(self, *args):
        pass
