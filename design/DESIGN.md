# Cavalry Export — marque du canvas

- Source unique des tokens : `../src/design-system.css` ; règles complètes : `../DESIGN.md`.
- `theme.css` importe `../src/index.css`, qui charge tokens, contrôles et notifications.
- Réutiliser les composants React existants ; aucune importation de `design/` dans l’application.
- Fond sombre neutre, surfaces grises, accent issu de `--color-accent` pour actions, sélection et focus ; suivre les références actives de `../DESIGN.md`.
- Même géométrie dans les modes clair et sombre ; thème porté par `html[data-theme]`.
- Inter pour l’interface, DM Mono pour les mesures et timecodes ; aucune nouvelle police.
- Échelle et espacements : variables `--space-*`, `--form-gap`, `--control-gap`, `--page-padding`.
- Rayons par rôle : `--radius-control`, `--radius-panel`, `--radius-dialog`.
- Bordures fines ; ombres uniquement sur menus et modales.
- En-têtes : AppHeader et variables `--header-*` ; icônes : `src/editor/Icons.tsx`.
- Brand complet sur le site, symbole seul dans le compagnon et le player.
- ProgressRing pour les progressions ; notifications globales en bas au centre.
- Texte bref, actions explicites ; copie produit en anglais comme dans l’application.
- Les cadres utilisent des fixtures, sans compte réel ni requête à l’API.
- Le canvas est local. Live Jam désactivé tant qu’aucun CLI d’agent n’est configuré.

- Galerie partagée : `system/controls` / `components/ui/variants.tsx`. Titres, états vides et boutons viennent de `src/UI.tsx` ; aucune copie de leur CSS dans les scènes.
