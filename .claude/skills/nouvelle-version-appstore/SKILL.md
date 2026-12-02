---
name: nouvelle-version-appstore
description: Publier une nouvelle version de l'app client Wallio sur l'App Store (mise à jour). À utiliser quand Karim veut soumettre une mise à jour iOS, bumper la version, ou que des changements natifs (entitlements, plugins Capacitor) nécessitent un nouveau build.
---

# Nouvelle version App Store — app client Wallio

App client = `com.wallio.client`, dans `native-client/`. Build via **Xcode Cloud** (déclenché par push sur `main`). Distincte de Wallio Pro.

## Quand un nouveau build natif est nécessaire
Un déploiement web suffit pour la plupart des changements (l'app charge le web à distance). Un **build natif** n'est requis que pour : entitlements (ex. `applinks:`), ajout/retrait de plugin Capacitor, changement de config native (Info.plist, SceneDelegate…).

## Procédure
1. **Bump de version OBLIGATOIRE** si l'app est déjà publiée : sinon Xcode Cloud échoue à l'étape « Prepare Build for App Store Connect » (même version refusée).
   - Éditer `MARKETING_VERSION` dans `native-client/ios/App/App.xcodeproj/project.pbxproj` (2 occurrences : Debug + Release). Ex. `1.0.1` → `1.0.2`.
   - Le build number est auto-incrémenté par Xcode Cloud.
2. Si plugin Capacitor ajouté : `cd native-client && npm install && npx cap sync ios` (committer Podfile/lock/pbxproj).
3. **Committer + (après accord) pousser** sur `main` → déclenche le build Xcode Cloud.
4. Attendre que le build passe + soit traité dans TestFlight.
5. **Tester sur device** via TestFlight (désinstaller l'ancienne app d'abord).
6. **Compte démo review OBLIGATOIRE** (app login-gated) : vérifier que `+212600000000` / PIN `1234` fonctionne (carte chez MORI Matcha). Le recréer s'il a été supprimé.
7. Dans App Store Connect : créer la version (ex. `1.0.2`), sélectionner le build, remplir « Nouveautés », vérifier App Review Info (Sign-in required + identifiants démo), soumettre.

## Notes de review (gabarit)
```
Login: phone number + 4-digit PIN.
Demo account — User Name: +212600000000 / Password (PIN): 1234
Wallio is a free digital loyalty card app. After signing in you see the
loyalty card(s), stamps and rewards. Account deletion: Profile > Delete my account.
```

## Astuce
Pour éviter que chaque commit web déclenche un build iOS inutile, filtrer le déclencheur Xcode Cloud sur le dossier `native-client/` (App Store Connect → Xcode Cloud → Start Conditions → Files and Folders).
