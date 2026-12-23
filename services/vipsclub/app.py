"""VipsClub: tells the site how far a dubbed soundtrack is from the movie's own,
and (experiment, B287) joins picture and dub into one in-sync HLS stream for iPhone.

The paths stay under /gradio_api/remux/ because the site already calls them there.
/sync, /progress and /health are open; /start only answers the site's own addresses.
"""

import fastapi as _fastapi
import asyncio
import hmac
import os
import gradio as gr
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import FileResponse, JSONResponse, Response

import dubsync
import remux
import audio_probe

try:
    import spaces
except ImportError:
    spaces = None

CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "*",
}


def _json(data, status=200):
    return JSONResponse(data, status_code=status, headers=CORS_HEADERS)


def _start_json(data, origin, status=200):
    # Only the site's own address may read the answer.
    headers = {**CORS_HEADERS, "Access-Control-Allow-Origin": origin}
    return JSONResponse(data, status_code=status, headers=headers)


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
        if sub == "/audio-probe" and request.method == "POST":
            origin = request.headers.get("origin", "")
            secret = os.environ.get("AUDIO_PROBE_TOKEN", "")
            supplied = request.headers.get("authorization", "").removeprefix("Bearer ")
            if not secret or not hmac.compare_digest(supplied, secret):
                return _json({"ok": False, "error": "forbidden"}, 403)
            try:
                body = await request.json()
                result = await asyncio.wait_for(run_in_threadpool(
                    audio_probe.inspect, body.get("url"), body.get("torrent_hash"), body.get("file_id"),
                    body.get("lookup_url"), body.get("identity")
                ), timeout=8.0)
                return _json({"ok": True, **result})
            except asyncio.TimeoutError:
                return _json({"ok": False, "error": "timeout"}, 504)
            except audio_probe.ProbeError as exc:
                return _json({"ok": False, "error": exc.code}, 400)
            except Exception:
                return _json({"ok": False, "error": "probe_failed"}, 400)
        if sub == "/sync" and request.method == "POST":
            try:
                body = await request.json()
                result = await run_in_threadpool(
                    dubsync.find_offset,
                    str(body.get("main_url") or ""),
                    str(body.get("dub_url") or ""),
                    float(body.get("main_duration") or 0),
                    float(body.get("dub_duration") or 0),
                    dubsync.track_number(body.get("main_track")),
                    dubsync.track_number(body.get("dub_track")),
                    str(body.get("job") or ""),
                )
                return _json(result)
            except dubsync.SyncError as exc:
                # Which read took the time or failed goes back to the site's log (B304).
                return _json({"ok": False, "detail": str(exc), "reads": getattr(exc, "reads", "")})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        if sub == "/cancel" and request.method == "POST":
            # The site found its voice: the other measurings stop (B309).
            try:
                body = await request.json()
                jobs = body.get("jobs") if isinstance(body, dict) else None
                return _json({"ok": True, "stopped": dubsync.stop_jobs(jobs if isinstance(jobs, list) else [])})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        if sub == "/progress" and request.method == "POST":
            # What each measuring is doing now, for the site's loading window (B312).
            try:
                body = await request.json()
                jobs = body.get("jobs") if isinstance(body, dict) else None
                return _json({"ok": True, "jobs": dubsync.progress_of(jobs if isinstance(jobs, list) else [])})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        if sub.startswith("/status/") and request.method == "GET":
            # How much of an aligned dub the server has made so far (B304).
            return _json(remux.status(sub[len("/status/") :].strip("/")))
        if sub == "/screen" and request.method == "POST":
            # Where the cinema's screen is in a recorded film (B318).
            try:
                body = await request.json()
                return _json(await run_in_threadpool(
                    remux.find_screen, str(body.get("url") or ""), float(body.get("duration") or 0)
                ))
            except (dubsync.SyncError, remux.RemuxError) as exc:
                return _json({"ok": False, "detail": str(exc)})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        if sub == "/check" and request.method == "POST":
            try:
                body = await request.json()
                result = await run_in_threadpool(
                    dubsync.check_dub,
                    str(body.get("dub_url") or ""),
                    float(body.get("main_duration") or 0),
                    dubsync.track_number(body.get("dub_track")),
                    str(body.get("dub_language") or "")[:12],
                    str(body.get("main_url") or ""),
                    dubsync.track_number(body.get("main_track")),
                )
                return _json(result)
            except dubsync.SyncError as exc:
                return _json({"ok": False, "detail": str(exc)})
            except Exception:
                return _json({"ok": False, "detail": "error"})
        if sub == "/start" and request.method == "POST":
            origin = request.headers.get("origin", "")
            if not remux.origin_allowed(origin):
                return _json({"ok": False, "detail": "forbidden"}, 403)
            client = (request.headers.get("x-forwarded-for", "") or "").split(",")[0].strip() or (
                request.client.host if request.client else "?"
            )
            try:
                body = await request.json()
                result = await run_in_threadpool(
                    remux.start,
                    str(body.get("video_url") or ""),
                    str(body.get("audio_url") or ""),
                    float(body.get("offset") or 0),
                    float(body.get("ratio") or 1),
                    float(body.get("start") or 0),
                    client,
                    dubsync.track_number(body.get("audio_track")),
                    # A dub of another cut: its pieces, and the movie's own sound between them (B310).
                    body.get("pieces") if isinstance(body.get("pieces"), list) else None,
                    str(body.get("fill_url") or ""),
                    dubsync.track_number(body.get("fill_track")),
                    float(body.get("end") or 0),
                    # A film recorded in a cinema: its own sound, cleaned (B318).
                    bool(body.get("clean")),
                )
                return _start_json(
                    {"ok": True, "session_id": result["session_id"], "video_start": result["video_start"],
                     "hls_url": f"/gradio_api/remux/hls/{result['playlist']}"},
                    origin,
                )
            except (dubsync.SyncError, remux.RemuxError) as exc:
                return _start_json({"ok": False, "detail": str(exc)}, origin, 400)
            except Exception:
                return _start_json({"ok": False, "detail": "error"}, origin, 400)
        if sub.startswith("/hls/") and request.method == "GET":
            parts = sub[len("/hls/") :].split("/", 1)
            path = remux.hls_file(parts[0], parts[1]) if len(parts) == 2 else None
            if not path:
                return _json({"detail": "Not found"}, 404)
            playlist = path.name.endswith(".m3u8")
            kind = "application/vnd.apple.mpegurl" if playlist else (
                "video/mp4" if path.name == "init.mp4" else "video/iso.segment"
            )
            return FileResponse(
                path,
                media_type=kind,
                headers={**CORS_HEADERS, "Cache-Control": "no-store" if playlist else "public, max-age=3600"},
            )
        if sub.startswith("/stop/") and request.method == "DELETE":
            remux.cleanup(sub[len("/stop/") :].strip("/"))
            return _json({"ok": True})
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
