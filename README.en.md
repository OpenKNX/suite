# OpenKNX Suite

**English** · [Deutsch](README.de.md)

The OpenKNX Suite is a collection of programs for KNX and OpenKNX devices. You can use it as a program on your computer or as a Docker image.

## What is included?

- **OpenKNX Editor** is an alternative to the official ETS. You can edit KNX projects (`.knxproj`) with the familiar parameter view, program devices over KNXnet/IP and check the bus with the diagnostic tools. The Editor follows the ETS closely and saves your projects in a compatible way, so you can go back to the ETS at any time.
- **OpenKNX Device Manager** is a manager for your OpenKNX devices and will replace the OpenKNX Toolbox in the future. You can find devices on the network and over USB, flash firmware, open a device's console and manage the files on a device over the KNX bus.
- **OpenKNX Viewer** is a web page for browsing KNX projects. You can open a project in the browser and look through it, but not change it. The data stays in your browser. You can find it at https://tools.openknx.de/viewer/. It is not part of the releases and not part of the Docker image.
- **OpenKNX Virtual** is a virtual KNX bus with simulated devices. You can try out the Editor and the Device Manager without real hardware. We mainly use it for our own tests; it is of little interest to end users.

Editor, Device Manager and Virtual are available as programs (apps) for Windows, macOS (Apple Silicon) and Linux. Each program is a separate download per platform.
There is no program for Intel Macs.

## Windows

The programs are single, portable `.exe` files. You do not need to install anything.

The programs are **not signed**. Windows therefore shows a Microsoft Defender SmartScreen warning on first start ("Windows protected your PC"). This is how you allow a program:

1. In the message, click **More info**.
2. Click **Run anyway**.

You do this once for each `.exe`.

## macOS

The apps are **not signed and not notarized** (only ad-hoc signed). macOS Gatekeeper therefore blocks them. Before the first start, unblock each downloaded app with one command.

1. Move the apps to `/Applications`.
2. Open Terminal and enter the following. The command may name several apps; keep only the ones you have:

```sh
xattr -dr com.apple.quarantine "/Applications/OpenKNX Editor.app" "/Applications/OpenKNX Devices.app" "/Applications/OpenKNX Virtual.app"
```

The command removes the quarantine flag that macOS attaches to the file on download. If an app is somewhere else, adjust the path.

**Allow local network access.** macOS does not ask by itself. After the first start, open **System Settings › Privacy & Security › Local Network** and turn on the switch next to the program. Without this permission the Editor finds no KNX interfaces and the Device Manager finds no devices.

## Linux

The programs are AppImages.

1. Make each AppImage executable if needed: `chmod +x <file>.AppImage`.
2. An AppImage needs FUSE 2 (`libfuse2`). Without FUSE, start it with `--appimage-extract-and-run`.
3. For USB devices you must be a member of the group `dialout` (on Arch, Fedora and openSUSE it may be called `uucp`). Log in again afterwards.

## Docker

The image `ghcr.io/openknx/suite` contains the Editor and the Device Manager and, optionally, Virtual (mainly for our own tests). All of them run under **one** port, and you use them in the browser.
The start page is at `/`, behind it `/editor/` and `/devices/`, and with `OPENKNX_VIRTUAL=1` also `/virtual/`. The Viewer is not in the image; you can find it at [tools.openknx.de/viewer/](https://tools.openknx.de/viewer/).

The image is private. Before the first start, sign in with `docker login ghcr.io` (access token with the `read:packages` permission). Docker must be version 25 or newer.

### Example command

```sh
docker run -d --name openknx-suite --restart unless-stopped --stop-timeout 30 \
  --network host \
  -v openknx-suite-data:/data \
  -e OPENKNX_PASSWORD= \
  ghcr.io/openknx/suite:latest
```

Enter your password after `OPENKNX_PASSWORD=`.

Virtual only runs if you also pass `-e OPENKNX_VIRTUAL=1` (you do not need it for normal use). Then open `http://<address-of-your-computer>:6569/` in the browser. You sign in once; after that no other program asks for the password again.

### Example: start with systemd (Linux server)

On a Linux server the most convenient way to start the container is systemd: it runs by itself after boot, is restarted after a crash, and the logs go to the journal. The password is not in the unit but in a file of its own.

1. Create `/etc/openknx-suite.env` and protect it (`sudo chmod 600 /etc/openknx-suite.env`):

   ```
   OPENKNX_PASSWORD=
   ```

   Enter your password after `OPENKNX_PASSWORD=`.

2. Create `/etc/systemd/system/openknx-suite.service`:

   ```ini
   [Unit]
   Description=OpenKNX Suite
   After=docker.service network-online.target
   StartLimitIntervalSec=300
   StartLimitBurst=5
   Requires=docker.service
   Wants=network-online.target

   [Service]
   TimeoutStartSec=0
   ExecStartPre=-/usr/bin/docker rm -f openknx-suite
   ExecStartPre=-/usr/bin/docker pull ghcr.io/openknx/suite:latest
   ExecStart=/usr/bin/docker run --rm --name openknx-suite --network host -v openknx-suite-data:/data --env-file /etc/openknx-suite.env ghcr.io/openknx/suite:latest
   ExecStop=/usr/bin/docker stop -t 30 openknx-suite
   TimeoutStopSec=40
   Restart=always
   RestartSec=5
   RestartPreventExitStatus=2

   [Install]
   WantedBy=multi-user.target
   ```

3. Reload systemd and start the service right away, and with every system start:

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now openknx-suite
   ```

Write the values in `/etc/openknx-suite.env` without quotation marks (otherwise `--env-file` passes them on with the quotation marks). The `-` before `docker pull` makes the service start with the existing image even without a network; `TimeoutStartSec=0` gives the download as much time as it needs. If the settings are wrong (the container exits with exit code 2, for example with a missing password or an invalid entry), the service does not restart endlessly; the reason is in `journalctl -u openknx-suite`.

Updating: every restart of the service fetches a new version if there is one: `sudo systemctl restart openknx-suite`. Logs: `journalctl -u openknx-suite -f`. You add further settings (see below) as more lines in `/etc/openknx-suite.env`. The `docker login` for `ghcr.io` must apply to the user under which systemd calls Docker (usually `root`).

### Important: use the host network

Always use `--network host`. Searching for KNXnet/IP interfaces, KNX IP Routing and device discovery via mDNS need multicast.
In the normal bridge network (`-p 6569:6569`) the web interface still works, but multicast does not reach your real network. Automatic discovery is then unavailable, and the log says so.

**Docker Desktop on Windows and macOS** runs in a virtual machine. There, even host mode usually means the network of that VM, not your real LAN. Multicast and discovery therefore mostly do not work.
It is best to run Docker on a Linux machine (server or NAS). The image is available for `linux/amd64` and `linux/arm64`. On Windows and macOS, use the programs instead.

### Password

`OPENKNX_PASSWORD` protects all programs with one shared sign-in.

### Settings

All settings are environment variables. Instead of `1` you can also use `true` and `yes`.

| Variable | Purpose | Default |
|---|---|---|
| `OPENKNX_PORT` | the one port for all programs | `6569` |
| `OPENKNX_PASSWORD` | password for all programs | none; without it the container does not start |
| `OPENKNX_VIRTUAL` | `1`: also start Virtual. Virtual is mainly meant for development; Editor and Device Manager always run | off |
| `OPENKNX_INSECURE` | `1`: start without a password, all programs open (only as a deliberate exception) | off |
| `OPENKNX_HOST` | optional: IP address of the network interface the port is bound to, e.g. `192.168.1.10` | `0.0.0.0` (all interfaces) |
| `OPENKNX_ALLOWED_HOSTS` | additional host names that may be used to reach the programs, separated by commas (IP addresses and `localhost` always work) | – |
| `OPENKNX_ALLOWED_PEERS` | networks in CIDR notation that may connect, separated by commas, e.g. `192.168.1.0/24,fd00::/8`; everyone else gets 403 | `0.0.0.0/0,::/0` (anyone) |
| `OPENKNX_ALLOWED_PROXIES` | addresses or networks of the reverse proxies in front of the container, separated by commas, e.g. `127.0.0.1`; only from them do `X-Forwarded-For` and `X-Forwarded-Proto` count | – (no proxy) |

The password is all you need to start.

### Day to day

- **Stop:** `docker stop -t 30 openknx-suite`. The Editor needs up to about 26 seconds to shut down. Give the container that time (`--stop-timeout 30` or `docker stop -t 30`, as in the examples above).
- **View the log:** `docker logs -f openknx-suite`, with systemd `journalctl -u openknx-suite -f`
- **Is everything running?** The container checks itself. `docker ps` shows its state.
- **Update:** with systemd `sudo systemctl restart openknx-suite`, otherwise `docker pull ghcr.io/openknx/suite:latest`, remove the container with `docker rm -f openknx-suite` and repeat the example command. Your data in the volume is kept. After a restart you sign in once again.
- **Back up:** back up the volume `/data` (`openknx-suite-data` in the example).

## Without Docker (Node)

You need Node 24 or newer. Get the repo and start the Suite. `npm start` installs the dependencies and builds the program by itself on the first start (this takes a few minutes):

```sh
git clone https://github.com/openknx/suite.git
cd suite
npm start
```

The console prints the address with a token, e.g. `http://127.0.0.1:6569/?token=…`. Without further settings the Suite only runs on your own computer, without a password, protected by this token. Change the port (`6569`) with `OPENKNX_PORT`. The data lives in the `data/` folder of the repo.

For access from the network, set the same variables as for the Docker image (table under “Settings”), e.g. `OPENKNX_PASSWORD`. Then there is no token; the password applies, and the Suite listens on `OPENKNX_HOST` (default `0.0.0.0`):

```sh
OPENKNX_PASSWORD=<passwort> npm start
```

```powershell
$env:OPENKNX_PASSWORD="<passwort>"; npm start
```

The address is then `http://<address-of-your-computer>:6569/`.

## Where is my data?

The programs store everything in one data folder. On Windows it is `%LOCALAPPDATA%\OpenKNX\Suite`, on macOS `~/Library/Application Support/OpenKNX/Suite`, on Linux `~/.local/share/OpenKNX/Suite`.
In the Docker image it is the volume `/data`. Everything stays there, even if you delete or update the container.
The layout is described in [README.Data.md](README.Data.md) (in German).

## License

The OpenKNX Suite is licensed under the [European Union Public Licence 1.2 (EUPL-1.2)](LICENSE). You may use it freely, including commercially, modify it and pass it on. If you distribute a modified version or offer it as a service, you must publish the source code under the same licence, keep the copyright notices and mark your changes.

A note on development with AI is in [README.AI.md](README.AI.md) (in German).
