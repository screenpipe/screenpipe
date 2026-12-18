<!-- screenpipe — AI that knows everything you've seen, said, or heard -->
<!-- https://screenpipe.com -->

# Windows On-Demand Update Service

When Screenpipe is installed machine-wide (`For all users`, `/SPALLUSERS`, or
under `NT AUTHORITY\SYSTEM`), setup installs `screenpipe-updater.exe` into the
application directory under `%ProgramFiles%` and registers the dormant Windows
service `ScreenpipeUpdater` (`Screenpipe Update Service`) with
`SERVICE_DEMAND_START` (`Manual`).

Unlike `ScreenpipeEnterprisePersistence` (packaged only in the separate
persistent installer), `ScreenpipeUpdater`:

- **Never runs 24x7**: its startup type is `OnDemand` (`Manual`), and setup
  never starts it during installation. Zero background processes run while
  Screenpipe is idle or recording.
- **Never supervises or force-launches the app**: it has no session polling loop
  and never restarts Screenpipe if the user quits.
- **Runs offline as `LocalSystem` for ~10–15 seconds only during an update**:
  interactive users receive `SERVICE_START | SERVICE_QUERY_STATUS` on the
  service DACL (never `STOP`, `CHANGE_CONFIG`, or `DELETE`). When woken, the
  service copies the staged installer from `%USERPROFILE%\.screenpipe\machine-update`
  into `SYSTEM`/`Administrators`-only `%ProgramData%\screenpipe\updater\staging`,
  verifies the pinned Minisign updater signature, Windows Authenticode
  signature, and monotonic semantic version (`requested > installed`), runs the
  installer silently in all-users update mode, optionally relaunches Screenpipe
  in the requesting user's interactive session, cleans staging files, reports
  `SERVICE_STOPPED`, and exits.
- **Never touches per-user installs**: `%LOCALAPPDATA%` installations do not
  extract `screenpipe-updater.exe`, create `%ProgramData%\screenpipe\updater`,
  or register `ScreenpipeUpdater`.
