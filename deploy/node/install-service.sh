#!/bin/sh
# Optional boot service, installed locally by the server owner.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
case "$root" in *[!a-zA-Z0-9_./-]*) echo "Use a path without spaces or special characters for the boot service." >&2; exit 1;; esac
test "$(id -u)" -eq 0
command -v systemctl >/dev/null
test ! -e /etc/systemd/system/cavalry-node.service || { echo "An existing boot service was retained." >&2; exit 1; }
printf '%s\n' '[Unit]' 'Description=Cavalry Node local secret preparation and startup' 'Requires=docker.service' 'After=docker.service network-online.target' '[Service]' 'Type=oneshot' 'RemainAfterExit=yes' "WorkingDirectory=$root" "ExecStart=/bin/sh $root/start-node.sh" 'TimeoutStartSec=600' '[Install]' 'WantedBy=multi-user.target' > /etc/systemd/system/cavalry-node.service
systemctl daemon-reload
systemctl enable --now cavalry-node.service
