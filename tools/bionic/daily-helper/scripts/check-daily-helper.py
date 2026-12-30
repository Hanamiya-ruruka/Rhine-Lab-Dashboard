"""Exercise the actual PowerShell client against an isolated loopback endpoint."""

from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import subprocess
import tempfile
from threading import Thread
import unittest


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.requests.append((self.path, request["requestId"]))
        body = json.dumps({"error": "测试校验失败"}, ensure_ascii=False).encode()
        self.send_response(400)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class DailyHelperTests(unittest.TestCase):
    def test_request_errors_keep_the_request_id_and_array_pid_is_rejected(self):
        while True:
            server = HTTPServer(("127.0.0.1", 0), Handler)
            if 20000 <= server.server_port <= 65000:
                break
            server.server_close()
        with tempfile.TemporaryDirectory() as folder, server:
            server.requests = []
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                root = Path(folder) / "PersonalGRhineTerminal"
                root.mkdir()
                endpoint = root / "assistant-endpoint.json"
                script = Path(__file__).with_name("daily-helper.ps1")
                request_id = "test-request-123"
                command = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass",
                           "-File", str(script), "-RequestId", request_id]
                for pid, code in (([os.getpid()], "invalid_connection"),
                                  (os.getpid(), "request_failed")):
                    with self.subTest(code=code):
                        endpoint.write_text(json.dumps({"port": server.server_port, "pid": pid,
                                                        "token": "0" * 32}), encoding="utf-8")
                        result = subprocess.run(command, env={**os.environ, "LOCALAPPDATA": folder},
                                                capture_output=True, encoding="utf-8", timeout=10)
                        self.assertEqual(result.returncode, 1, result.stderr)
                        response = json.loads(result.stdout)
                        self.assertEqual(response["requestId"], request_id)
                        self.assertEqual(response["code"], code)
                        if code == "request_failed":
                            self.assertEqual(response["message"], "测试校验失败")
                self.assertEqual(server.requests, [("/api/assistant/command", request_id)])
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
