from http.server import BaseHTTPRequestHandler
import asyncio
import importlib
import json
import os
import pathlib
import sys
import traceback


def _run_diag() -> dict:
    info: dict = {
        "python": sys.version,
        "cwd": os.getcwd(),
        "sys_path": sys.path[:8],
        "root_entries": sorted(os.listdir(".")) if os.path.exists(".") else [],
        "api_entries": sorted(os.listdir("api")) if os.path.exists("api") else [],
        "has_database_url": bool(os.getenv("DATABASE_URL")),
        "has_postgres_url": bool(os.getenv("POSTGRES_URL")),
        "imports": {},
        "direct_app_import": None,
        "asgi_test": None,
    }
    for mod in ("fastapi", "starlette", "anyio", "pydantic", "pydantic_settings", "sqlalchemy", "greenlet", "aiosqlite", "asyncpg"):
        try:
            m = importlib.import_module(mod)
            info["imports"][mod] = getattr(m, "__version__", "ok")
        except Exception as exc:
            info["imports"][mod] = f"ERR: {type(exc).__name__}: {exc}"

    try:
        m = importlib.import_module("api._app.main")
        info["direct_app_import"] = f"ok ({len(getattr(m.app, 'routes', []))} routes)"
    except Exception as exc:
        info["direct_app_import"] = {
            "error": f"{type(exc).__name__}: {exc}",
            "traceback": "".join(traceback.format_exception(exc)),
        }

    try:
        idx = importlib.import_module("api.index")
        app = idx.app

        async def _call_ping():
            sent = []
            scope = {
                "type": "http",
                "asgi": {"version": "3.0"},
                "http_version": "1.1",
                "method": "GET",
                "scheme": "https",
                "path": "/api/health",
                "raw_path": b"/api/health",
                "query_string": b"",
                "headers": [],
                "client": ("127.0.0.1", 0),
                "server": ("localhost", 443),
            }

            async def receive():
                return {"type": "http.request", "body": b"", "more_body": False}

            async def send(msg):
                sent.append({"type": msg.get("type"), "status": msg.get("status"), "body": (msg.get("body") or b"").decode("utf-8", "replace")[:400]})

            await app(scope, receive, send)
            return sent

        info["asgi_test"] = asyncio.run(_call_ping())
    except Exception as exc:
        info["asgi_test"] = {
            "error": f"{type(exc).__name__}: {exc}",
            "traceback": "".join(traceback.format_exception(exc)),
        }
    return info


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload = json.dumps(_run_diag(), indent=2).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(payload)
