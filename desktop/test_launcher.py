"""Standard-library tests for the desktop packaging harness."""

from __future__ import annotations

import json
from pathlib import Path
from html.parser import HTMLParser
import socket
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from urllib.parse import urljoin
from unittest.mock import patch

# Permit both ``python desktop/test_launcher.py`` and unittest discovery from
# the repository root without installing this directory as a package.
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pywebview_launcher as launcher


class LauncherConfigTests(unittest.TestCase):
    def test_default_dist_and_index_resolution(self) -> None:
        self.assertEqual(launcher.resolve_dist_dir(), launcher.DEFAULT_DIST_DIR.resolve())
        self.assertEqual(launcher.resolve_index_file().name, "index.html")

    def test_custom_dist_and_missing_index(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "index.html").write_text("<!doctype html>", encoding="utf-8")
            self.assertEqual(launcher.resolve_dist_dir(root), root.resolve())
            self.assertEqual(launcher.resolve_index_file(root), (root / "index.html").resolve())
            (root / "index.html").unlink()
            with self.assertRaises(FileNotFoundError):
                launcher.resolve_index_file(root)

    def test_parser_accepts_packaging_options(self) -> None:
        parser = launcher.build_parser()
        args = parser.parse_args(["--host", "127.0.0.1", "--port", "0", "--dist-dir", "/tmp/dist"])
        self.assertEqual(args.host, "127.0.0.1")
        self.assertEqual(args.port, 0)
        self.assertEqual(args.dist_dir, "/tmp/dist")

    def test_wildcard_bind_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            launcher.create_server("0.0.0.0", 0)

    def test_electron_config_includes_built_assets_and_release_targets(self) -> None:
        config = json.loads(Path(__file__).with_name("electron-config.json").read_text(encoding="utf-8"))
        self.assertIn("dist/**/*", config["files"])
        self.assertIn("nsis", [t["target"] for t in config["win"]["target"]])
        self.assertIn("dmg", [t["target"] for t in config["mac"]["target"]])


class StaticFallbackTests(unittest.TestCase):
    def test_launcher_binds_around_busy_port_and_serves_built_spa_assets(self) -> None:
        scripts = []

        class Scripts(HTMLParser):
            def handle_starttag(self, tag, attrs):
                if tag == "script" and "src" in dict(attrs):
                    scripts.append(dict(attrs)["src"])

        def check_window(url, title):
            self.assertNotEqual(url, launcher._window_url(launcher.DEFAULT_HOST, port))
            route = url + "reader/deep-link?test=1"
            with urlopen(route, timeout=3) as response:
                Scripts().feed(response.read().decode())
            self.assertTrue(scripts)
            for script in scripts:
                asset = urljoin(route, script)
                self.assertTrue(asset.startswith(url + "assets/"))
                with urlopen(asset, timeout=3) as response:
                    self.assertIn("javascript", response.headers.get_content_type())
                    self.assertTrue(response.read())
            with urlopen(Request(route, method="HEAD"), timeout=3) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(response.read(), b"")
            return True

        with socket.socket() as occupied, patch.object(launcher, "_run_pywebview", check_window):
            occupied.bind((launcher.DEFAULT_HOST, 0))
            occupied.listen(1)
            port = occupied.getsockname()[1]
            self.assertEqual(launcher.main(["--port", str(port), "--host", launcher.DEFAULT_HOST,
                                            "--dist-dir", str(launcher.DEFAULT_DIST_DIR)]), 0)

    def test_missing_assets_do_not_fall_back_to_spa_html(self) -> None:
        with launcher.create_server(launcher.DEFAULT_HOST, 0) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = launcher._window_url(launcher.DEFAULT_HOST, server.server_port)
                for path in ("assets/missing.js?v=1", "assets/missing", "missing.css"):
                    for method in ("GET", "HEAD"):
                        with self.subTest(path=path, method=method):
                            with self.assertRaises(HTTPError) as error:
                                urlopen(Request(base + path, method=method), timeout=3)
                            with error.exception as response:
                                self.assertEqual(response.code, 404)
            finally:
                server.shutdown()
                thread.join(timeout=2)

    def test_index_and_spa_route_resolve_from_dist(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "index.html").write_text("<title>desktop-test</title>", encoding="utf-8")
            server = launcher.create_server(launcher.DEFAULT_HOST, 0, root)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://{launcher.DEFAULT_HOST}:{server.server_port}"
                with urlopen(base + "/index.html") as response:
                    self.assertEqual(response.status, 200)
                    self.assertIn(b"desktop-test", response.read())
                with urlopen(base + "/reader/deep-link") as response:
                    self.assertEqual(response.status, 200)
                    self.assertIn(b"desktop-test", response.read())
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)


class PortSelectionTests(unittest.TestCase):
    def test_ephemeral_port_is_in_valid_range(self) -> None:
        port = launcher.select_port(requested_port=0)
        self.assertGreater(port, 0)
        self.assertLessEqual(port, 65535)

    def test_requested_free_port_is_preserved(self) -> None:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.bind((launcher.DEFAULT_HOST, 0))
            requested = probe.getsockname()[1]
        self.assertEqual(launcher.select_port(requested_port=requested), requested)

    def test_busy_port_falls_back_to_ephemeral_port(self) -> None:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as occupied:
            occupied.bind((launcher.DEFAULT_HOST, 0))
            occupied.listen(1)
            requested = occupied.getsockname()[1]
            selected = launcher.select_port(requested_port=requested)
        self.assertNotEqual(selected, requested)
        self.assertGreater(selected, 0)

    def test_invalid_port_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            launcher.select_port(requested_port=-1)
        with self.assertRaises(ValueError):
            launcher.select_port(requested_port=65536)


if __name__ == "__main__":
    unittest.main()
