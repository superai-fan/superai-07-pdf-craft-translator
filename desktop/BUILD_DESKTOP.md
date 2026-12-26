# Desktop packaging harness

This directory contains the desktop entry point for the already-built Vite UI.
`pywebview_launcher.py` serves `dist/` through a loopback-only stdlib HTTP
server and opens it in a native pywebview window when pywebview is installed.
Without pywebview it remains a usable local HTTP fallback.

## Properties

- No API key, token, password, `.env` file, or provider configuration is bundled.
- The launcher binds only to `127.0.0.1`; `--host localhost` is also accepted.
  The default port is ephemeral so the Live bridge can use its own port (8787).
- `--port 0` selects an available ephemeral port. A busy requested port also
  falls back to an available port.
- `--dist-dir` must point to a built Vite directory containing `index.html`.
- The bridge and provider credentials remain separate runtime concerns; do not
  put them in this directory, the executable, or build arguments.

## Local smoke test (Linux/macOS/Windows)

Run `npm run build` from the repository root first. Serve the build over HTTP
(not `file://`) so nested SPA routes use the root asset URLs. Then run:

```text
python desktop/pywebview_launcher.py --dist-dir dist --host 127.0.0.1 --port 0
```

If pywebview is unavailable, open the printed URL in a browser and stop the
process with Ctrl+C. Tests use only Python's standard library:

```text
python -m unittest discover -s desktop -p "test_*.py" -v
```

## Windows `.exe` (PyInstaller)

Run these commands on Windows in a clean build environment. They install build
tools only; no secret is needed.

```text
py -m pip install --upgrade pywebview pyinstaller
py -m PyInstaller --noconfirm --clean --distpath release --onefile --windowed ^
  --name "SuperAI-PDF-Craft-Translator" ^
  --add-data "dist;dist" desktop\pywebview_launcher.py
```

The resulting file is in `release\SuperAI-PDF-Craft-Translator.exe`. Test it on a
Windows machine with the intended WebView2 runtime. For a signed release,
sign the executable in a separate CI/release step using the organization's
code-signing service; never put a certificate, private key, or signing token in
this repository or a PyInstaller command line.

## macOS `.dmg` (PyInstaller + hdiutil)

Run these commands on macOS, once for each architecture you intend to ship.
The native pywebview backend is selected by the installed pywebview package.

```text
python3 -m pip install --upgrade pywebview pyinstaller
python3 -m PyInstaller --noconfirm --clean --distpath release --onedir --windowed \
  --name "SuperAI-PDF-Craft-Translator" \
  --add-data "dist:dist" desktop/pywebview_launcher.py
mkdir -p release
hdiutil create -volname "SuperAI PaperCraft Studio" \
  -srcfolder "release/SuperAI-PDF-Craft-Translator.app" \
  -ov -format UDZO \
  "release/SuperAI-PDF-Craft-Translator-macOS.dmg"
```

For an arm64 or universal build, perform the build on the matching runner (or
use the organization's approved universal-Python toolchain). Notarization and
Developer ID signing must happen in a protected CI job with credentials
provided by the CI secret store, never in source files, this document, or
artifact metadata.

## `electron-config.json`

`electron-config.json` records the product identity, release artifact names,
Windows targets, and macOS DMG target in electron-builder-compatible form. It
contains no credentials. The Python/pywebview commands above are the canonical
packaging path for this harness; an Electron shell can consume the JSON later
without changing the static `dist/` contract.

## Release checklist

1. Build `dist/` from the intended source revision.
2. Run `python -m unittest discover -s desktop -p "test_*.py" -v`.
3. Run the platform-specific packaging command in a clean environment.
4. Verify the executable opens `index.html`, serves an SPA route, and can reach
   only the explicitly configured local bridge.
5. Scan the staged tree and artifact metadata for credentials before signing.
6. Sign/notarize in protected CI, then publish checksums alongside the artifacts.
