import pathlib
import sys
import traceback
from fastapi import FastAPI
from fastapi.responses import JSONResponse

API_DIR = pathlib.Path(__file__).resolve().parent
ROOT_DIR = API_DIR.parent
for p in (str(ROOT_DIR), str(API_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)


def _load_app() -> FastAPI:
    try:
        if __package__:
            from ._app.main import app as real_app
        else:
            try:
                from api._app.main import app as real_app
            except ImportError:
                from _app.main import app as real_app
        return real_app
    except Exception as exc:
        err_msg = f"{type(exc).__name__}: {exc}"
        tb_str = "".join(traceback.format_exception(exc))
        print("VERCEL STARTUP ERROR:", tb_str)
        fallback = FastAPI(title="Kirana-Mart Startup Diagnostic")

        @fallback.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
        async def startup_error(full_path: str):
            return JSONResponse(
                status_code=500,
                content={"detail": f"Startup error on /{full_path}", "error": err_msg, "traceback": tb_str},
            )

        return fallback


# Top-level `app` variable required by Vercel's @vercel/python AST entrypoint check.
app = _load_app()
