# RMM Zero-Touch Auto-Deploy (First Windows Logon)

The RMM tool now supports automatic enrollment without running PowerShell commands on each device.

## What is automatic already

- **IT Portal login (`/api/rmm/session-checkin`)**: every successful portal login automatically creates/updates the device in RMM as `WEB_SESSION`. No install or script is needed for this record. Browser sessions can only report browser/network metadata (logical cores, approximate RAM, storage quota, battery, network); OS-level CPU/RAM/Disk usage requires the native agent. The RMM console now labels these records clearly as **Web session only — agent telemetry pending** instead of showing blank metrics.

## Native agent auto-install on first Windows logon

For full telemetry (CPU, RAM, disk, software inventory, hardware defects, remote commands), the Windows agent can now be installed automatically on every computer at the first logon after a one-time IT setup.

### Option A — Group Policy Startup/Logon Script (recommended)

1. Open **RMM & Network Monitor → Agent & LAN Scanner Setup** in the IT Portal.
2. Click **Auto-Deploy Launcher (.cmd)**. URL query parameters automatically tag the generated script with the selected Company, Department and Owner Role.
3. Put `SCI-RMM-AutoDeploy.cmd` in a shared location (for example SYSVOL) and assign it once in Group Policy:
   - **Computer Configuration → Policies → Windows Settings → Scripts (Startup/Shutdown) → Startup** (runs as SYSTEM, installs machine-wide before/at logon), or
   - **User Configuration → Policies → Windows Settings → Scripts (Logon/Logoff) → Logon**.
4. Done. On every Windows logon the launcher runs hidden, downloads the live auto-deploy script, and:
   - checks whether the agent is already installed with the current enrollment key and version;
   - installs it silently on first logon if missing;
   - repairs/reinstalls it automatically if files are missing, the key changed, or the version is outdated;
   - exits silently in milliseconds when the agent is healthy.

It also works with **Intune / SCCM platform scripts**, **AD logon scripts (SYSVOL)**, or Windows imaging `unattend.xml` `FirstLogonCommands`.

### Option B — One-Time Domain GPO Setup

On a domain controller or admin workstation with RSAT Group Policy tools, download **One-Time Domain GPO Setup** (`Setup-SCI-RMM-DomainGPO.ps1`) from the RMM deploy tab and run it once as Domain Admin. It creates/updates and links the GPO `SCI-RMM Zero-Touch Auto-Deploy` at the domain root so all domain computers run the hidden auto-deploy bootstrap at every user logon.

### Verify / diagnose on a PC

The generated `SCI-RMM-AutoDeploy.ps1` also supports read-only diagnostics:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File SCI-RMM-AutoDeploy.ps1 -CheckOnly
```

This prints JSON showing whether the agent is installed, its version, key match, scheduled-task status, and whether an install is needed. Logs are written to `auto-deploy.log` in the install directory (`C:\ProgramData\SCI-RMM` for admin/SYSTEM, `%LOCALAPPDATA%\SCI-RMM` for standard users).

## New backend endpoints

- `GET /api/rmm/agent/download/auto-deploy.ps1?key=...` — idempotent logon bootstrapper
- `GET /api/rmm/agent/download/auto-deploy.cmd?key=...` — hidden launcher for GPO/Intune
- `GET /api/rmm/agent/download/setup-domain-gpo.ps1?key=...` — one-time Active Directory GPO creator/linker

All accept optional `company`, `department`, `ownerRole` query parameters. `GET /api/rmm/agent-script` now returns `autoDeployPs1DownloadUrl`, `autoDeployCmdDownloadUrl`, and `domainGpoSetupDownloadUrl`.
