"""Desktop launcher for the built SuperAI web application.

The launcher always starts a local stdlib HTTP server for ``dist/``.  When
pywebview is installed it opens that server in a native window; when it is not
installed, the server remains available as a normal local web server.  No
provider credentials or other secrets are read by this module.
"""

from __future__ import annotations

import argparse
import errno
import http.server
import os
from pathlib import Path
import socket
import sys
import threading
from typing import Sequence

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 0  # Leave the bridge port free, even when the UI starts first.
_BUNDLE_ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
DEFAULT_DIST_DIR = _BUNDLE_ROOT / "dist"


class StaticRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Serve a Vite dist directory and fall back to its SPA entry point."""

    def send_head(self):
        # SimpleHTTPRequestHandler follows symlinks and lists directories by default.
        root = Path(self.directory)
        path = Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(root):
            self.send_error(404)
            return None
        if not path.is_file():
            if path.suffix or (root / "assets") in path.parents:
                self.send_error(404)
                return None
            self.path = "/index.html"
        return super().send_head()

    def log_message(self, format: str, *args: object) -> None:
        # No URL/query logging; windowed builds may have no stderr.
        pass


def resolve_dist_dir(dist_dir: str | os.PathLike[str] | None = None) -> Path:
    """Return a validated absolute directory containing the built web app."""

    candidate = Path(dist_dir) if dist_dir is not None else DEFAULT_DIST_DIR
    candidate = candidate.expanduser().resolve()
    if not candidate.is_dir():
        raise FileNotFoundError(f"dist directory does not exist: {candidate}")
    return candidate


def resolve_index_file(dist_dir: str | os.PathLike[str] | None = None) -> Path:
    """Resolve and validate the SPA entry point under *dist_dir*."""

    root = resolve_dist_dir(dist_dir)
    index = root / "index.html"
    if not index.is_file() or not index.resolve().is_relative_to(root):
        raise FileNotFoundError(f"dist/index.html does not exist: {index}")
    return index


def make_handler(dist_dir: str | os.PathLike[str] | None = None) -> type[StaticRequestHandler]:
    """Create a request-handler class rooted at the requested dist directory."""

    root = resolve_index_file(dist_dir).parent

    class DistRequestHandler(StaticRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)

    return DistRequestHandler


def _validate_address(host: str, port: int) -> None:
    if host not in {DEFAULT_HOST, "localhost"}:
        raise ValueError("host must be 127.0.0.1 or localhost")
    if not 0 <= port <= 65535:
        raise ValueError("port must be between 0 and 65535")


def select_port(host: str = DEFAULT_HOST, requested_port: int = DEFAULT_PORT) -> int:
    """Probe a port for callers that only need a suggestion, not a bound server."""
    _validate_address(host, requested_port)
    with socket.socket() as probe:
        try:
            probe.bind((DEFAULT_HOST, requested_port))
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:
                raise
            probe.bind((DEFAULT_HOST, 0))
        return probe.getsockname()[1]


def create_server(host: str, port: int, dist_dir: str | os.PathLike[str] | None = None) -> http.server.ThreadingHTTPServer:
    """Bind directly so another process cannot claim a probed port before startup."""
    _validate_address(host, port)
    handler = make_handler(dist_dir)
    try:
        return http.server.ThreadingHTTPServer((DEFAULT_HOST, port), handler)
    except OSError as exc:
        if not port or exc.errno != errno.EADDRINUSE:
            raise
        return http.server.ThreadingHTTPServer((DEFAULT_HOST, 0), handler)


def _window_url(host: str, port: int) -> str:
    return f"http://{host}:{port}/"


def _run_pywebview(url: str, title: str) -> bool:
    """Open a pywebview window, returning False when the optional dependency is absent."""

    try:
        import webview  # type: ignore[import-not-found]
    except ImportError:
        return False
    webview.create_window(title, url, text_select=True)
    webview.start()
    return True


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Launch the desktop UI from a Vite dist directory.")
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"bind host (default: {DEFAULT_HOST})")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"bind port, or 0 for an ephemeral port (default: {DEFAULT_PORT})")
    parser.add_argument("--dist-dir", default=str(DEFAULT_DIST_DIR), help="directory containing index.html (default: project dist/)")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        index = resolve_index_file(args.dist_dir)
        server = create_server(args.host, args.port, index.parent)
    except (FileNotFoundError, OSError, ValueError) as exc:
        print(f"desktop launcher: {exc}", file=sys.stderr)
        return 2

    url = _window_url(args.host, server.server_port)
    print(f"Desktop UI: {url} (dist: {index.parent})", flush=True)
    thread = threading.Thread(target=server.serve_forever, name="desktop-http", daemon=True)
    thread.start()
    try:
        if not _run_pywebview(url, "SuperAI PaperCraft Studio"):
            print("pywebview is not installed; serving the UI over HTTP. Press Ctrl+C to stop.", flush=True)
            thread.join()
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
