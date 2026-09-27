# CavalryExport Desktop

CavalryExport Desktop is the Windows cloud synchronization client. It signs in through the browser, synchronizes account files with a local folder, displays server activity and downloads updates after explicit user action.

All final video rendering runs on the Cavalry cloud server. Desktop does not run a local Studio server, FFmpeg, a rendering browser, WebRTC host, Node service or Hermes runtime. Downloaded files remain readable offline; Studio and new exports require the server.

Build with `npm run package:app`, with CAVALRY_AUTH_URL set to the real platform origin. The only packaging script is scripts/package-cloud.mjs. CAVALRY_PACKAGE_DIR_ONLY=1 builds an unpacked application for local verification.

The product name is CavalryExport Desktop. The existing application ID, Cavalry.exe name, cavalry-desktop protocol and private data paths remain stable so upgrading does not abandon account sessions or synchronization state. Changing the synchronization folder preserves the old files. Uninstalling preserves synchronized user files.

The old local companion and self-hosted Node distributions are removed from source; existing installation artifacts and user data have not been deleted.
