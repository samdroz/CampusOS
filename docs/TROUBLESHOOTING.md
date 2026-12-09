# Troubleshooting

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| **Windows SmartScreen warning** | The installer is not signed with a commercial EV certificate. | Verify the `.sha256` checksum against the GitHub release, then click **More info → Run anyway**. |
| **Port 18420 already in use** | Another local service is bound to port `18420`. | `CampusOS.exe` automatically scans `18420–18999` and binds to the next available loopback port. |
| **Startup handshake timeout** | Security software delayed `campusos-backend.exe` startup or migration. | Inspect `%APPDATA%\CampusOS\logs\backend.log` and `%APPDATA%\CampusOS\logs\onboarding-debug.log`. |
| **Backup or restore error** | Corrupted archive or unavailable custom backup folder. | Verify the backup file integrity, check folder permissions, or restore from an earlier pre-migration/pre-restore snapshot in `%APPDATA%\CampusOS\backups`. |
| **Resetting local data** | You want a clean workspace. | Open **Profile menu → Backup & Recovery → Reset Local Data** and confirm the reset dialog. |
