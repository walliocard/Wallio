#!/bin/bash
# Backup auto des données Firestore → iCloud Drive (hebdomadaire via launchd).
cd /Users/karim/Desktop/wallio/app || exit 1
DEST="$HOME/Library/Mobile Documents/com~apple~CloudDocs/Wallio-Backups"
mkdir -p "$DEST"
echo "=== $(date) ===" >> "$DEST/backup.log"
WALLIO_BACKUP_DIR="$DEST" /usr/local/bin/node --env-file=.env.local scripts/backup-firestore.mjs >> "$DEST/backup.log" 2>&1
# Ne garder que les 8 dernières sauvegardes
ls -1t "$DEST"/wallio-data-backup-*.json 2>/dev/null | tail -n +9 | while read -r f; do rm -f "$f"; done
