---
name: tester-scan
description: Tester le flux de scan d'une carte comptoir Wallio (ajout de tampon / inscription). À utiliser quand Karim veut vérifier qu'un scan marche, tester un tampon, tester le flux NFC/QR, ou valider le deep-link vers l'app.
---

# Tester un scan comptoir Wallio

## Les deux types de QR/NFC comptoir
- `/nfc/[nfc_id]` → inscription **+ tampon** (carte comptoir principale).
- `/cartes/[nfc_id]` → **inscription seule** (QR « rejoignez-nous »), pas de tampon.

## Marchand de test
- **MORI Matcha** : `nfc_id = dada-np5g` (flex 5/10). Visible uniquement en test (`is_test` → exclu de Découvrir/Map).
- URL de test tampon : `https://app.walliocard.com/nfc/dada-np5g`
- Compte démo client : `+212600000000` / PIN `1234` (carte chez MORI).

## Comment tester
1. **Sur le web (Safari)** : ouvrir l'URL `/nfc/dada-np5g` → doit afficher le flux (inscription si nouveau, ou tampon si connu via localStorage).
2. **Dans l'app (deep-link / Universal Link)** : taper le lien depuis Notes/Messages, ou scanner le QR/NFC réel → doit **ouvrir l'app** et router vers le scan (voir `components/DeepLinkHandler.tsx`).
3. **Résultat attendu** : page `ResultPage` avec animation de tampon (MORI passe de N à N+1), ou « anti-doublon » (compte à rebours) si scan récent — ce qui prouve quand même que le routage marche.

## Points de vérif (états de la page résultat)
- Croix (X) en haut → retour Mes cartes.
- « Ajouter au Wallet » → ouvre le navigateur système si dans l'app (WKWebView ne présente pas un `.pkpass`).
- Bloc « Obtenir / télécharger l'app » masqué si dans l'app native (UA `WallioClient`).
- Prompt email affiché si le client n'a pas d'email.

## Anti-doublon
`anti_doublon_delai` = 86400s (1j) par défaut → un même scan rapproché renvoie un compte à rebours au lieu d'un tampon. Normal.
