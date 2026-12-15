"""HTTP checks for the standalone server."""

from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from unittest import TestCase

from serve import GameHandler


class AssetAccessTest(TestCase):
    @classmethod
    def setUpClass(cls):
        directory = Path(__file__).resolve().parent / "public"
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(GameHandler, directory=directory)
        )
        cls.thread = Thread(target=cls.server.serve_forever)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()

    def request(self, path, headers=None, method="GET"):
        connection = HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        try:
            connection.request(method, path, headers=headers or {})
            response = connection.getresponse()
            response.read()
            return response.status, dict(response.getheaders())
        finally:
            connection.close()

    def test_assets_require_a_same_origin_page(self):
        for path in ("/assets/index-Ba4dJzIf.js", "/logo.svg", "/locale.css"):
            base = {"Host": "slaplab.example"}
            same = {**base, "Referer": "http://slaplab.example/"}
            foreign = {**base, "Referer": "http://foreign.example/"}
            other_scheme = {**base, "Referer": "https://slaplab.example/"}
            for headers in (base, foreign, other_scheme, {**same, "Sec-Fetch-Dest": "document"}):
                with self.subTest(path=path, headers=headers):
                    self.assertEqual(self.request(path, headers)[0], 403)
                    self.assertEqual(self.request(path, headers, "HEAD")[0], 403)

            status, headers = self.request(path, same)
            self.assertEqual(status, 200)
            self.assertEqual(headers["X-Robots-Tag"], "noindex, noimageindex")
            self.assertEqual(headers["Content-Disposition"], "inline")
            self.assertEqual(headers["Cache-Control"], "no-store")

    def test_forwarded_app_host(self):
        app = "slaplab--test.preview.devinapps.com"
        headers = {
            "Host": "127.0.0.1:8000",
            "X-Forwarded-Host": app,
            "X-Forwarded-Proto": "https",
            "Referer": f"https://{app}/",
            "Sec-Fetch-Dest": "script",
        }
        self.assertEqual(self.request("/locale.js", headers)[0], 200)
        self.assertEqual(self.request("/locale.js", {**headers, "Referer": f"http://{app}/"})[0], 403)

    def test_routes_work_without_a_referrer_but_directories_do_not_list(self):
        for path in ("/", "/tortilla-slap", "/tortilla-slap/"):
            status, headers = self.request(path)
            self.assertEqual(status, 200)
            self.assertEqual(headers["X-Robots-Tag"], "noindex, noimageindex")
        self.assertEqual(self.request("/assets/")[0], 403)
        self.assertEqual(
            self.request("/assets/", {"Host": "slaplab.example", "Referer": "http://slaplab.example/"})[0], 404
        )
