#!/bin/sh
set -e

# Xcode Cloud — post-clone pour l'app CLIENT « Wallio » (native-client/).
# Distinct du script de Wallio Pro (../../../ios/App/ci_scripts).

# Désactive l'auto-update Homebrew (plus rapide, pas de messages stash/restore)
export HOMEBREW_NO_AUTO_UPDATE=1

# Node.js 22 LTS (Node 20 est déprécié depuis oct. 2026 → son install brew peut
# échouer ; 22 est supporté par Capacitor 7 ET 8). On NE masque PAS l'échec d'install,
# sinon node reste introuvable et le script sort en 127 plus loin (bug du build 53).
#
# IMPORTANT (build 76, 2026-12-30) : sans `brew update`, le node@22 installé était
# périmé vs le simdjson de l'image (node attendait libsimdjson.39.dylib absent) →
# `node` crashait en "Abort trap: 6" (exit 134) dès `npm install`. On met à jour les
# formules puis on (ré)installe node@22 pour que node ET simdjson soient cohérents.
brew update
brew reinstall node@22 || brew install node@22
brew link --force --overwrite node@22 2>/dev/null || true
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"

# Vérif explicite : si node manque, on échoue clairement ici (pas un 127 obscur)
command -v node >/dev/null 2>&1 || { echo "ERREUR: node introuvable après install brew"; exit 1; }

echo "Node: $(node --version)"
echo "npm:  $(npm --version)"
echo "Dir:  $CI_PRIMARY_REPOSITORY_PATH"

# Le projet client vit dans le sous-dossier native-client/ du repo
cd "$CI_PRIMARY_REPOSITORY_PATH/native-client"

# Dépendances du sous-projet client (npm install plus tolérant que npm ci en CI)
npm install --legacy-peer-deps

# Sync Capacitor : régénère la config + pod install
npx cap sync ios
