import unittest
import http.server
import os
import shutil
import subprocess
import tempfile
import threading
from unittest.mock import patch

import audio_probe


class AudioProbeTests(unittest.TestCase):
    def test_tracks_and_undetermined_language(self):
        result = audio_probe.parse_tracks({"streams": [
            {"index": 1, "codec_type": "audio", "codec_name": "aac", "tags": {"language": "eng"}},
            {"index": 3, "codec_type": "audio", "codec_name": "eac3", "channels": 6, "tags": {"language": "por"}},
        ]})
        self.assertTrue(result["has_portuguese"])
        self.assertEqual(result["portuguese_index"], 3)
        self.assertEqual(result["portuguese_audio_index"], 1)
        self.assertTrue(result["tracks"][1]["needs_transcoding"])
        self.assertFalse(result["language_verified"])
        unknown = audio_probe.parse_tracks({"streams": [{"index": 2, "codec_type": "audio", "codec_name": "aac"}]})
        self.assertIsNone(unknown["has_portuguese"])

    def test_cache_requires_file_identity(self):
        torrent = "a" * 40
        self.assertEqual(audio_probe.cache_key("https://example/a", torrent, 0), audio_probe.cache_key("https://example/b", torrent, 0))
        self.assertNotEqual(audio_probe.cache_key("https://example/a", torrent, 0), audio_probe.cache_key("https://example/b", torrent, 1))
        self.assertNotEqual(audio_probe.cache_key("https://example/a", torrent, None), audio_probe.cache_key("https://example/b", torrent, None))

    def test_completed_results_are_reused(self):
        class Response:
            status = 206
            headers = {"Content-Range": "bytes 0-0/100"}
            def geturl(self): return "https://example.test/file"
            def __enter__(self): return self
            def __exit__(self, *_): pass
        class Opener:
            def open(self, *_args, **_kwargs): return Response()
        payload = b'{"streams":[{"index":1,"codec_type":"audio","codec_name":"aac","tags":{"language":"por"}}]}'
        with patch.object(audio_probe, "validate_url"), patch.object(audio_probe, "build_opener", return_value=Opener()), patch.object(audio_probe.subprocess, "run") as run:
            run.return_value.returncode = 0
            run.return_value.stdout = payload
            first = audio_probe.inspect("https://example.test/a", "b" * 40, 1)
            second = audio_probe.inspect("https://example.test/b", "b" * 40, 1)
        self.assertFalse(first["cached"])
        self.assertTrue(second["cached"])
        self.assertEqual(run.call_count, 1)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg unavailable")
    def test_real_ffprobe_reads_a_range_source(self):
        with tempfile.TemporaryDirectory() as directory:
            filename = os.path.join(directory, "fixture.mkv")
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
                            "-c:a", "ac3", "-metadata:s:a:0", "language=por", filename], check=True)
            with open(filename, "rb") as source:
                data = source.read()
            class Handler(http.server.BaseHTTPRequestHandler):
                def do_GET(self):
                    value = self.headers.get("Range", "")
                    start = int(value.partition("=")[2].partition("-")[0] or 0) if value else 0
                    end_text = value.partition("-")[2]
                    end = min(len(data) - 1, int(end_text)) if end_text else len(data) - 1
                    self.send_response(206 if value else 200)
                    self.send_header("Content-Length", str(end - start + 1))
                    self.send_header("Accept-Ranges", "bytes")
                    if value: self.send_header("Content-Range", f"bytes {start}-{end}/{len(data)}")
                    self.end_headers()
                    try: self.wfile.write(data[start:end + 1])
                    except (BrokenPipeError, ConnectionResetError): pass
                def log_message(self, *_args): pass
            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with patch.object(audio_probe, "validate_url"):
                    result = audio_probe.inspect(f"http://127.0.0.1:{server.server_port}/fixture.mkv")
                self.assertTrue(result["has_portuguese"])
                self.assertEqual(result["tracks"][0]["codec"], "ac3")
                self.assertTrue(result["tracks"][0]["needs_transcoding"])
            finally:
                server.shutdown()
                server.server_close()
                thread.join()


if __name__ == "__main__":
    unittest.main()
