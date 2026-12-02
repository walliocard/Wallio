---
name: mise-en-prod
description: Déployer un changement web Wallio en production. À utiliser quand Karim demande de déployer, mettre en prod, publier un changement du site/app web, ou pousser sur main. Couvre la vérif pré-push et le déploiement Vercel.
---

# Mise en production Wallio (web)

Le web (Next.js) est déployé sur **Vercel** depuis la branche **`main`** du repo `walliocard/Wallio`. Un push sur `main` déclenche le déploiement automatiquement. Prod : walliocard.com / app.walliocard.com.

## Contexte important
- Vrais utilisateurs en prod depuis sept. 2026 → prudence.
- L'app native (iOS client + Pro) charge le web à distance → un déploiement web met à jour les apps **sans rebuild natif** (sauf changement natif : entitlements, plugins).

## Procédure
1. **Vérifier avant de pousser** (obligatoire) :
   - `npx tsc --noEmit` → doit passer sans erreur.
   - `npx next build` → doit réussir (si le changement touche le rendu/routes).
2. **Committer** proprement en local (message clair, co-author Claude).
3. **Demander l'accord de Karim avant le push** (le push = mise en prod = irréversible côté utilisateurs).
4. **Pousser** : `git push origin main`.
5. **Vérifier le déploiement** : attendre ~1-2 min, puis tester l'URL concernée (curl ou navigateur). Pour un changement d'API, tester la route.

## Pièges connus
- Secrets sensibles dans l'env Vercel sont marqués « sensitive » → non récupérables en local (`vercel env pull` met `[SENSITIVE]`). Pour utiliser une clé serveur, passer par une route protégée (CRON_SECRET), pas un script local.
- WKWebView (app native) ne présente pas les `.pkpass` → les boutons Wallet doivent ouvrir le navigateur système si UA `WallioClient`.
