# TraceCourse Studio — Fusion & Balisage GPX (Route & Trail)

Application web **100 % côté client, gratuite et open-source** conçue pour les organisateurs de courses à pied (route & trail) afin d'assembler plusieurs fichiers GPX partiels, corriger les chevauchements imparfaits, préparer le balisage et exporter un fichier GPX propre.

## Fonctionnalités

- **Import multi-GPX** : glisser-déposer ou sélection multiple (`<trk>`, `<rte>`, `<wpt>`).
- **Ordonnancement & fusion** : réorganisation des segments par glisser-déposer ou flèches, inversion du sens, découpe en deux segments sur la carte ou le profil altimétrique, fusion en un tracé unique.
- **Gestion des chevauchements & jonctions** :
  - Détection automatique des chevauchements avec bouton **Raccorder le chevauchement**.
  - Rognage visuel début/fin par curseurs avec aperçu en direct sur la carte.
  - **Routage automatique gratuit** entre deux tronçons séparés : **BRouter** (profil *Trail / Sentiers*) et **OSRM** (profil *Route / Bitume*).
- **Édition fine des points** : déplacer, insérer (`+` au milieu d'un segment), supprimer (`clic droit` ou `Maj+Clic`), couper/rogner à partir d'un point, ou tracer manuellement de nouveaux points.
- **Simplification** : algorithme **Douglas-Peucker** réglable en mètres pour nettoyer les points GPS superflus.
- **Waypoints métier & Signalétique aux embranchements** :
  - **Signalétique** : Flèche à gauche, Flèche à droite, Tout droit, Sens interdit / Barrage, Demi-tour + **détection automatique des virages marqués**.
  - **Logistique** : Départ, Arrivée, Ravitaillements liquide/solide, Signaleurs, Barrières horaires, Secours, Danger, Contrôle.
  - Aimantation sur la trace avec calcul automatique du **PK (km)** et export **Roadbook / Balisage (.CSV)**.
- **Cartes gratuites (sans clé API)** : Plan IGN v2 (France), OpenTopoMap, OpenStreetMap, CyclOSM, IGN Satellite/Ortho, Esri Satellite + repères kilométriques (PK) et flèches de sens.
- **Profil altimétrique interactif** : distance, D+/D-, pente au survol synchronisé avec la carte, et **enrichissement automatique des altitudes** (IGN Géoplateforme Altimétrie / Open-Meteo).
- **Export GPX 1.1** : choix entre **trace unique continue** (un seul `<trkseg>` sans horodatages incohérents) ou **segments distincts**, avec filtrage des waypoints (logistique / signalétique), ainsi que sauvegarde/chargement de projet local (`.json`).

## Lancer en local

```bash
npm install
npm run dev
```

Pour compiler la version statique (prête pour GitHub Pages, Netlify, Vercel) :

```bash
npm run build
```
