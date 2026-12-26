# SCI ITSM Desktop

Installable Windows desktop app for the SCI ITSM & Service Desk portal.

Built with [Tauri v2](https://v2.tauri.app/). The app is a lightweight native shell around the hosted portal:

- Opens the hosted portal at `https://itportalsci-production.up.railway.app`
- Lives in the Windows system tray. Closing the window hides it to the tray; use **Quit SCI ITSM** in the tray menu to exit.
- Remembers your choice in the tray for **Launch at Startup** (enabled automatically on first packaged launch).
- Checks for signed updates at startup and from the tray menu (**Check for Updates...**).
- Opens external links in your default browser and keeps the app window locked to the portal origin.
- Runs as a single instance: launching the app again focuses the existing window.
- Remote portal pages do not receive Tauri IPC access; only Rust-side native integrations are used.

## Installer

The Windows installer is produced at:

```text
desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/SCI ITSM_1.0.0_x64-setup.exe
```

On machines that build for the host target without `--target`, the path is under `desktop/src-tauri/target/release/bundle/nsis/`.

The installer is per-user (`currentUser` install mode) and installs WebView2 with the bootstrapper if it is missing.

## Development

Requirements:

- Node.js 20+
- Rust stable with the MSVC toolchain and Visual Studio C++ Build Tools (Desktop development with C++)
- WebView2 Runtime (already present on current Windows 10/11)

```powershell
cd desktop
npm install
npm run dev
```

## Build

```powershell
cd desktop
npm install
npm run build
```

`npm run build` wraps the Tauri CLI with `desktop/scripts/build.mjs`:

- Uses `TAURI_SIGNING_PRIVATE_KEY` from the environment when set.
- Otherwise loads the key from `~/.tauri/sci-itsm-desktop.key` (or `TAURI_SIGNING_PRIVATE_KEY_PATH` in `.env.local`).
- When a signing key is available it builds signed updater artifacts (`.sig` files and updater metadata used for releases).
- Without a key, the installer still builds, but without updater signatures.

Copy `.env.example` to `.env.local` to override build settings locally. Environment variables already set in your shell take priority.

| Variable | Purpose |
| --- | --- |
| `SCI_PORTAL_URL` | Portal URL embedded into the app at build time. Defaults to `https://itportalsci-production.up.railway.app`. It can also be overridden at runtime with the same environment variable. |
| `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PATH` | Updater signing private key (never commit this). |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Password for the updater private key, if one was set. |

Useful scripts:

- `npm run build` – release build and NSIS installer
- `npm run build:debug` – debug build and NSIS installer
- `npm run icon` – regenerate the icon set from `assets/app-icon.png`
- `npm run generate:icon` – regenerate `assets/app-icon.png` from the Python source (`pip install pillow`)

## Automatic updates

Updater signing keys are already configured for this project:

- Public key: stored in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`)
- Private key generated during setup: `~/.tauri/sci-itsm-desktop.key` (kept outside git — **back this up securely**; losing it prevents shipping updates to existing installs)
- Update endpoint: `https://github.com/Gayan897/IT_Portal_SCI/releases/latest/download/latest.json`

To publish an update from GitHub Actions:

1. In `Gayan897/IT_Portal_SCI`, add repository secret `TAURI_SIGNING_PRIVATE_KEY` containing the full contents of `~/.tauri/sci-itsm-desktop.key`.
2. If the key has a password, also add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
3. Optionally add repository variable `SCI_PORTAL_URL` to build against a different portal URL.
4. Bump the version in `desktop/src-tauri/tauri.conf.json` and `desktop/src-tauri/Cargo.toml` (and optionally `desktop/package.json`).
5. Commit, then push a tag such as `desktop-v1.0.1` (or manually run the **Build Desktop App** workflow).
6. The workflow creates a **draft** GitHub release containing the NSIS installer, `.sig` files, and `latest.json`.
7. Publish the draft release. Installed apps will find the update through the `releases/latest` endpoint, ask the user to install it, verify the signature, install it in passive mode, and restart.

The workflow is `.github/workflows/desktop-release.yml`. It builds on `windows-latest`, which already includes the MSVC toolchain and WebView2.

> Note: the endpoint above uses `releases/latest`, so the release must be published (not a draft or prerelease) before clients see the update. To publish from a machine without Visual Studio C++ Build Tools, use the GitHub Actions workflow instead of a local build.

## Runtime notes

- Autostart is enabled once on the first packaged launch. The marker file is stored in the app config directory, so if a user turns it off from the tray it stays off.
- Set `SCI_DESKTOP_DISABLE_AUTOSTART=1` before launching to skip the initial autostart registration (useful for testing).
- Startup launches pass `--minimized`, so the app starts hidden in the tray.
- Window close is intercepted and hides to tray. Quit from the tray exits the process.
- The installer is not Authenticode code-signed unless a Windows code-signing certificate is configured, so Windows SmartScreen may show a warning on first install.
