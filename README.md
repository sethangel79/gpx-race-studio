# TraceCourse Studio — Fusion GPX, Calques Multi-Courses & Balisage (v01)

Application web **100 % côté client, gratuite et open-source** conçue pour les organisateurs de courses à pied (route & trail) afin d'assembler plusieurs fichiers GPX, superposer plusieurs formats de courses (5 km, 10 km, 25 km, 42 km…), générer automatiquement le balisage aux couleurs de chaque course et optimiser les postes de signaleurs.

## Nouveautés v01

- **Gestion de calques multi-parcours** (`5 km`, `10 km`, `25 km`, `42 km`…) :
  - Superposition simultanée sur la carte avec **couleur dédiée par course** (modifiable à la volée).
  - **Vérification automatique de superposition** : taux de recouvrement, distance commune, **écart latéral moyen en mètres**, surlignage des tronçons communs et détection des **points de bifurcation / regroupement** cliquables.
- **Flèches automatiques aux intersections — aux couleurs de chaque course** :
  - Détection des intersections réelles **OpenStreetMap (API gratuite Overpass)** + bifurcations multi-courses + auto-croisements + virages marqués.
  - Pose automatique des flèches (`⬅️`, `➡️`, `⬆️`, `↩️`) portant la **couleur et le badge de chaque parcours**.
- **Postes de signaleurs numérotés (`S1`, `S2`, `S3`…) & Optimisation multi-courses** :
  - Placement automatique d'un poste de signaleur numéroté à chaque intersection présentant un **risque de perte ou de sécurité** (bifurcation entre courses, traversée de route, carrefour multi-branches, auto-croisement, virage serré).
  - **Mutualisation / optimisation** : fusionne les postes proches entre plusieurs courses en **un seul signaleur partagé** avec pastilles couleurs et consignes précises par parcours (affiche le nombre de signaleurs économisés).
  - Export **Roadbook & Plan Signaleurs (.CSV)** incluant N° de poste, parcours couverts, niveau de risque, PK et consignes.

## Fonctionnalités v00 incluses

- Import multi-GPX (`<trk>`, `<rte>`, `<wpt>`), réordonnancement, inversion, découpe, rognage visuel, simplification **Douglas-Peucker**.
- **Insertion de boucle / variante** en cours de parcours (ex. sortie au km 15, boucle de 20 km, retour au km 12) avec recalcul automatique des km sans fausse liaison.
- **Menus contextuels au clic droit** sur la carte, les tracés, les points d'édition, les waypoints et les cartes du panneau latéral.
- **Routage automatique gratuit** : BRouter (Trail/Sentiers) & OSRM (Route/Bitume).
- **6 fonds de carte gratuits sans clé API** : Plan IGN v2, OpenTopoMap, OpenStreetMap, CyclOSM, IGN Satellite/Ortho, Esri Satellite + repères kilométriques (PK).
- **Profil altimétrique interactif** + enrichissement gratuit des altitudes (IGN Géoplateforme Altimétrie / Open-Meteo).
- **Export GPX 1.1** (trace unique ou segments distincts, calque actif ou tous les calques visibles) + sauvegarde/chargement local (`.json`).

## Lancer en local

```bash
npm install
npm run dev
```

Build statique de production :

```bash
npm run build
```
