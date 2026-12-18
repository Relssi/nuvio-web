"""VipsClub: tells the site how far a dubbed soundtrack is from the movie's own.

The paths stay under /gradio_api/remux/ because the site already calls them there.
No video is converted or passed through this server.
"""

import fastapi as _fastapi
import gradio as gr
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, Response

import dubsync

try:
    import spaces
except ImportError:
    spaces = None

CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "*",
}


def _json(data, status=200):
    return JSONResponse(data, status_code=status, headers=CORS_HEADERS)


class ApiMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        path = request.url.path
        if not path.startswith("/gradio_api/remux/"):
            return await call_next(request)
        sub = path[len("/gradio_api/remux") :]
        if request.method == "OPTIONS":
            return Response(status_code=204, headers=CORS_HEADERS)
        if sub == "/health" and request.method == "GET":
            return _json({"ok": True})
        if sub == "/sync" and request.method == "POST":
            try:
                body = await request.json()
                result = await run_in_threadpool(
                    dubsync.find_offset,
                    str(body.get("main_url") or ""),
                    str(body.get("dub_url") or ""),
                    float(body.get("main_duration") or 0),
                    float(body.get("dub_duration") or 0),
                )
                return _json(result)
            except dubsync.SyncError as exc:
                return _json({"ok": False, "detail": str(exc)})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        return _json({"detail": "Not found"}, 404)


def _gpu_noop() -> str:
    return "Online"


# ZeroGPU Spaces refuse to start without one GPU function.
if spaces is not None:
    _gpu_noop = spaces.GPU(_gpu_noop)


with gr.Blocks(title="VipsClub") as demo:
    gr.Markdown("## VipsClub\nStatus: **Online**")
    _status_btn = gr.Button("Status", visible=False)
    _status_out = gr.Textbox(visible=False)
    _status_btn.click(_gpu_noop, outputs=_status_out)


_orig_fastapi_init = _fastapi.FastAPI.__init__


def _patched_fastapi_init(self, *args, **kwargs):
    _orig_fastapi_init(self, *args, **kwargs)
    self.add_middleware(ApiMiddleware)


_fastapi.FastAPI.__init__ = _patched_fastapi_init

if __name__ == "__main__":
    demo.launch()
