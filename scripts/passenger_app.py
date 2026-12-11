import json
import os
import sys
from pathlib import Path
from urllib.parse import quote

from a2wsgi import ASGIMiddleware
from starlette.applications import Starlette
from starlette.responses import FileResponse, PlainTextResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles


root = Path(__file__).resolve().parent
os.environ.update(json.loads((root / "settings.json").read_text(encoding="utf-8")))
host = (root / "hostname").read_text(encoding="ascii").strip()
sys.path.insert(0, str(root / "backend"))

from app.api.auth import AVATARS_DIR
from app.main import app


dist = root / "dist"
security_headers = [
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "same-origin"),
    (
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; "
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    ),
]


def spa(request):
    path = request.path_params.get("path", "")
    if path in {"favicon.svg", "og-image.svg"}:
        return FileResponse(dist / path)
    if any("." in part for part in path.split("/")) or path.split("/")[0] in {
        "api", "static", "assets", "src",
    }:
        return PlainTextResponse("Not found", status_code=404)
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-store"})


gateway = ASGIMiddleware(Starlette(routes=[
    Mount("/api", app=app),
    Mount("/static/avatars", app=StaticFiles(directory=AVATARS_DIR)),
    Mount("/assets", app=StaticFiles(directory=dist / "assets")),
    Route("/", spa),
    Route("/{path:path}", spa),
]))


def application(environ, start_response):
    request_host = environ.get("HTTP_HOST", "").split(":")[0].lower()
    path = environ.get("PATH_INFO", "/")
    if request_host == f"www.{host}":
        location = f"https://{host}{quote(path, safe='/', encoding='latin-1')}"
        query = environ.get("QUERY_STRING")
        if query:
            location += "?" + query
        start_response("308 Permanent Redirect", [("Location", location), ("Content-Length", "0")])
        return [b""]
    if (
        request_host != host
        or path.lower().endswith(".map")
        or any(part.startswith(".") for part in path.split("/"))
    ):
        start_response("404 Not Found", [("Content-Type", "text/plain")])
        return [b"Not found"]

    def secure_start(status, headers, exc_info=None):
        headers = headers + security_headers
        if environ.get("wsgi.url_scheme") == "https":
            headers.append(("Strict-Transport-Security", "max-age=31536000"))
        return start_response(status, headers, exc_info)

    return gateway(environ, secure_start)
