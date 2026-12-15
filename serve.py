"""Serve the standalone SlapLab site."""

from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class GameHandler(SimpleHTTPRequestHandler):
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
