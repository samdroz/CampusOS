# Building & Packaging (Windows)

CampusOS uses a reproducible PowerShell build pipeline (`build_desktop.ps1`) and NSIS installer script (`installer/CampusOS.nsi`).

## Prerequisites

- Python 3.11 virtual environment (`.venv`) with `backend/requirements.txt` (includes PyInstaller)
- Node.js 22+ (`frontend/node_modules`)
- .NET Framework 4.x C# compiler (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`)
- NSIS (`makensis.exe` in `PATH` or `%LOCALAPPDATA%\NSIS\nsis-3.10\Bin`)

## Build the Release Installer

```powershell
powershell -ExecutionPolicy Bypass -File ".\build_desktop.ps1" -AppVersion "1.1.0"
```

### Build Stages

1. Runs backend `pytest` verification.
2. Runs frontend `vitest` and `npm run build` (`frontend/dist/`).
3. Packages `backend/desktop_entry.py` + `frontend/dist/` into `dist\campusos-backend.exe` with `assets/branding/icon.ico`.
4. Compiles `launcher/Program.cs` into `dist\CampusOS.exe` with `/win32icon:assets/branding/icon.ico`.
5. Compiles `installer/CampusOS.nsi` into `dist\CampusOS_1.1.0_Setup.exe`.

## CI/CD Release Workflow

Pushing a `v*` tag to `samdroz/CampusOS` triggers `.github/workflows/release.yml` on `windows-latest`, which runs all frontend/backend tests, builds `CampusOS_<version>_Setup.exe`, generates its `.sha256` checksum file, and publishes the GitHub release using `RELEASE_NOTES.md`.
