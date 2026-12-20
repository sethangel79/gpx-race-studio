# TraceCourse Studio — Fusion GPX, Calques Multi-Courses, Signaleurs & Export PDF (v02)

Application web **100 % côté client, gratuite et open-source** conçue pour les organisateurs de courses à pied (route & trail) afin d'assembler des fichiers GPX, gérer plusieurs parcours superposés, organiser le balisage et les signaleurs, et générer des plans PDF haute définition (A0 à A4, mosaïque multi-pages) ainsi que des fiches signaleurs A4.

## Nouveautés v02

- **Impression & Export PDF — Cartes (formats A4, A3, A2, A1, A0)** :
  - Choix complet des éléments à exporter : sélection d'une ou plusieurs courses/traces, fond de carte (ou fond blanc), flèches directionnelles, postes signaleurs, autres waypoints, repères kilométriques, mode Noir & Blanc.
  - **Découpe multi-pages / mosaïque assemblable** (`N × M` feuilles) avec chevauchement configurable (ex. 10 mm), traits de coupe, repères de grille (`A1`, `A2`, `B1`, `B2`…) et renvois vers les feuilles voisines.
  - **Mini-carte d'ensemble en haut à droite** de chaque feuille avec un cadre rouge entourant la zone zoomée de la page.
- **Export Fiches Signaleurs A4 (PDF couleur sobre & Impression Noir & Blanc optimisée)** :
  - Export individuel ou lot complet (1 page A4 par poste).
  - Inclut : **zoom haute définition sur le carrefour**, **mini-carte de situation globale**, **coordonnées GPS (décimal + DMS)**, **lien Google Maps cliquable** et **QR code scannable** ouvrant directement le poste dans Google Maps.
  - **Schéma vectoriel directionnel sur chaque page** (rose des vents N/E/S/O + flèches d'arrivée en pointillés et de sortie pleines pour **chaque course**, avec tableau récapitulatif PK / arrivée / direction).
  - Blocs dédiés : **Consignes au poste**, **Horaires**, **Stationnement**, **Consignes de débalisage** et **Contacts PC Course / Secours**.
- **Page dédiée « Signaleurs »** :
  - Vue principale éditable en ligne (modification rapide du **numéro S#**, nom, risque, courses couvertes, consignes, **horaires**, **stationnement**, **consignes de débalisage**) + **carte synchronisée à droite** avec déplacement direct des postes.
- **Persistance automatique & Gestionnaire de Projets / Paramètres** :
  - Sauvegarde automatique dans le navigateur (IndexedDB / `localStorage`) des paramètres, contacts PC Course et de l'état complet de l'application (restauré automatiquement à la réouverture).
  - Gestionnaire multi-projets intégré au navigateur + export/import `.tracecourse.json`.

## Fonctionnalités v00 & v01 incluses

- Gestion de calques multi-parcours (`5 km`, `10 km`, `25 km`, `42 km`…) avec couleurs dédiées et vérification automatique des superpositions / bifurcations.
- Placement automatique des flèches aux intersections (OpenStreetMap Overpass + bifurcations + virages) orientées dans le sens réel de la course et colorées par parcours.
- Placement automatique et optimisation/mutualisation multi-courses des postes de signaleurs numérotés (`S1`, `S2`…).
- Fusion multi-GPX, insertion de boucles/variantes avec recalcul automatique des km, menus contextuels au clic droit, routage gratuit BRouter/OSRM, altimétrie IGN/Open-Meteo, profil altimétrique interactif, export GPX 1.1 & Roadbook CSV.

## Lancer en local

```bash
npm install
npm run dev
```

Build statique de production :

```bash
npm run build
```
