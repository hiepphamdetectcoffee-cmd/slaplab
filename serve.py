"""Serve the standalone SlapLab site. Copy by Hiep Pham."""

from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ASSET_DIRECTORIES = {"assets", "models", "fonts", "images"}
ASSET_SUFFIXES = {
    ".avif", ".css", ".gif", ".ico", ".jpeg", ".jpg", ".js", ".otf",
    ".png", ".svg", ".task", ".tflite", ".ttf", ".wasm", ".webp", ".woff", ".woff2",
}


class GameHandler(SimpleHTTPRequestHandler):
    def is_asset(self):
        path = Path(self.translate_path(getattr(self, "path", "/"))).relative_to(self.directory)
        return bool(path.parts) and (path.parts[0] in ASSET_DIRECTORIES or path.suffix.lower() in ASSET_SUFFIXES)

    def is_embedded_request(self):
        if self.headers.get("Sec-Fetch-Dest") in {"document", "frame", "iframe", "embed", "object"}:
            return False
        try:
            referrer = urlsplit(self.headers.get("Referer", ""))
        except ValueError:
            return False
        proxy_host = self.headers.get("X-Forwarded-Host", "").split(",")[0].strip()
        proxy_scheme = self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip()
        host = proxy_host or self.headers.get("Host", "")
        return (
            referrer.scheme in {"http", "https"}
            and referrer.scheme == (proxy_scheme or "http")
            and bool(host)
            and referrer.username is None
            and referrer.netloc.lower() == host.lower()
        )

    def send_head(self):
        if self.is_asset() and not self.is_embedded_request():
            self.send_error(403, "Open SlapLab to use its assets")
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, "Directory listing is disabled")
        return None

    def end_headers(self):
        self.send_header("X-Robots-Tag", "noindex, noimageindex")
        if self.is_asset():
            self.send_header("Content-Disposition", "inline")
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def translate_path(self, path):
        resolved = Path(super().translate_path(path))
        if resolved.is_dir() and (resolved / "index.html").is_file():
            return str(resolved / "index.html")
        return str(resolved)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    handler = partial(GameHandler, directory=Path(__file__).resolve().parent / "public")
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f"SlapLab: http://{args.host}:{server.server_port}/", flush=True)
        server.serve_forever()
