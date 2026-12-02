---
name: nouveau-marchand
description: Onboarder un nouveau marchand/commerçant sur Wallio. À utiliser quand Karim signe un nouveau client (café, resto, boutique) et veut le créer dans le système, générer sa carte comptoir et son QR, et classer ses documents.
---

# Onboarding d'un nouveau marchand Wallio

## 1. Création du compte marchand (super admin)
- Via `/admin` (cookie `wallio_admin`) → route `POST /api/admin/create-marchand { nom, email, password }` → retourne `{ uid, nfc_id }`.
- Le `nfc_id` est géré uniquement par le super admin (jamais exposé au marchand).
- `actif` est activé **uniquement** par le super admin.

## 2. Configuration de la fidélité (doc `marchands/{uid}` Firestore)
Champs clés à renseigner :
- `mode_recompense` : `"cyclique"` | `"progressif"` | `"flex"`.
- `objectif_tampons`, `nom_recompense`, `icone_tampons`, couleurs (`apple_bg_color`, `couleur_principale`, `couleur_secondaire`).
- `logo_url`, `strip_url` (Firebase Storage).
- `anti_doublon_delai` (défaut 86400s), `fuseau_horaire`.
- Mode flex : `palier_intermediaire`, `nom_recompense_petit`, `nom_recompense_grand`, `objectif_tampons`.
- `ville`, `categorie`, `latitude`/`longitude` ou `maps_url` (pour Découvrir/Map).

## 3. Supports physiques (carte comptoir + QR)
- Carte comptoir A6 générée via `lib/carte-comptoir-draw.ts` → URL `app.walliocard.com/nfc/{nfc_id}` (inscription + tampon) ou `/cartes/{nfc_id}` (inscription seule).
- Maquettes dans `../brand/design/` (fiche enseigne, stand NFC…).

## 4. Dossier client (hors repo)
Créer `~/Desktop/wallio/clients/{Nom}/` avec : contrat, facture, carte/QR imprimables (PDF). Voir les dossiers existants (8AM, YUMI, Maison Matcha, Comptoir de l'homme) comme modèle.

## 5. Infos à récupérer auprès du marchand
Pour les pages légales / paiement : raison sociale, ICE/IF, email gérant, adresse. (Cf. mémoire SERVY pour le gabarit d'infos.)

## Vérifs
- Le marchand n'apparaît dans Découvrir/Map que si `actif=true` et pas `is_test`.
- Tester le scan ensuite (voir skill `tester-scan`).
