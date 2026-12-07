#!/bin/bash
DATE=$(date +%F_%H-%M)
sqlite3 /opt/chronos/data/chronos.db ".backup /opt/chronos/backups/chronos-$DATE.db"
find /opt/chronos/backups -name "chronos-*.db" -mtime +7 -delete
