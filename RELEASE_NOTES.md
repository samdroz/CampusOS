# CampusOS v1.2.4 — Subject Management Update

## What's new

- **Edit subjects directly:** The editor opens immediately from Classes → Subjects → subject details. Save, cancel and return to the list without a delayed drawer.
- **Sort your subjects:** Choose subject name (A–Z/Z–A), course code (ascending/descending) or credits (low/high). Your preference is saved locally.
- **Shared theory/lab codes:** A single theory subject and a single lab subject can share a code within each semester. Duplicate theory or duplicate lab codes remain blocked.
- **Credit and faculty fixes:** Zero and fractional credits are saved correctly, and faculty can be cleared.
- **Safe data upgrade:** SQLite schema 10 preserves subject IDs and linked records. Backup and semester import/export retain separate theory/lab identities and short names.

## Upgrade

Close CampusOS and install over the existing version. Do not uninstall or delete your academic database. CampusOS creates a pre-migration backup before upgrading the local SQLite schema. All records stay on your device; no accounts, cloud sync or telemetry.

Download the Windows installer and its SHA-256 checksum from this release. Verify the checksum before running the installer.
