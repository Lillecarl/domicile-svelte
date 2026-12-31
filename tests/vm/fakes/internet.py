"""The way to the internet: a captive portal's sign-in page, or, once somebody has signed in, the internet's answer.

It answers for the address that the shell asks whether a portal holds the
network. A test puts the portal up by removing the file argv[1].
"""

from __future__ import annotations

import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

OPEN = Path(sys.argv[1])
PAGE = b"""<!doctype html>
<meta name="viewport" content="width=device-width">
<title>Train WiFi</title>
<!-- Large and plain: the test's OCR misses a browser's own small grey button. -->
<style>body, input, button { font: 24px sans-serif; background: white }</style>
<h1>Welcome aboard</h1>
<form method="post" action="/accept">
  <p><label>Seat number<br><input name="seat"></label></p>
  <button>Accept the terms</button>
</form>
"""


class Way(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/generate_204":
            if OPEN.exists():
                self.send_response(204)
            else:
                self.send_response(302)
                self.send_header("Location", "http://portal.test/")
            self.end_headers()
        else:
            self._page(b"<h1>You are online</h1>" if OPEN.exists() else PAGE)

    def do_POST(self) -> None:
        said = self.rfile.read(int(self.headers["Content-Length"]))
        OPEN.write_bytes(said)
        self._page(b"<h1>You are online</h1>")

    def _page(self, page: bytes) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)


ThreadingHTTPServer(("127.0.0.1", 80), Way).serve_forever()
