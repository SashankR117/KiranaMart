import pathlib
import sys
import traceback
from fastapi import FastAPI
from fastapi.responses import JSONResponse

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
for p in (str(BACKEND_DIR), str(ROOT_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

try:
    from app.main import app  # noqa: E402, F401
except Exception as exc:
    _tb = "".join(traceback.format_exception(exc))
    print("VERCEL STARTUP ERROR:", _tb)
    fallback = FastAPI(title="Kirana-Mart Startup Diagnostic")

    @fallback.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    async def startup_error(full_path: str):
        return JSONResponse(
            status_code=500,
            content={"detail": f"Startup error on /{full_path}", "error": str(exc), "traceback": _tb},
        )

    app = fallback
