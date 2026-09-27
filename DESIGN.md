# Cavalry — règles de design

Toute modification d’interface doit respecter ce document. Lire les composants existants avant de créer une variante.

## Sources de vérité

- Palette, polices, mesures et états : `src/design-system.css` (source unique).
- Initialisation/persistance : `src/theme.ts` ; bouton commun : `src/ThemeToggle.tsx`.
- Géométrie du studio : `src/index.css`. Mise en page de l’administration : `src/admin.css`.
- Modifier la déclaration existante. Ne pas empiler des correctifs contradictoires en fin de fichier.
- Aucun nouveau gris, bleu, arrondi ou taille de texte arbitraire dans un composant : utiliser les variables communes.
- Les styles inline historiques seront migrés au fil des composants modifiés, sans refonte incidente du moteur.

## Identité et couleurs

Deux variantes de la même interface : sombre et claire. La pile sans-serif partagée pour l’interface, DM Mono uniquement pour mesures, timecodes et code.
Fond → surface → surface-2 → surface-3 : chaque niveau indique une profondeur, sans dégradé décoratif.
Vert de référence (#A7F175) avec texte sombre pour l’action principale ; vert pour identité, sélection et focus. Vert pour succès, ambre pour attente, rouge pour danger.
Texte principal `--color-text`, secondaire `--color-text-dim`, aide `--color-text-muted`.
Pas de lueur sur les cartes ou contrôles. Ombres réservées aux menus flottants et modales.
Les couleurs des compositions, médias, pistes et images sont du contenu : ne pas les remplacer par la palette UI.

## Mesures communes

- Espacement : 4, 8, 10, 12, 16, 20, 24, 32, 40, 48 px ; employer `--space-*`.
- Typographie : 11 px légende ; 12 px outil compact ; 13 px label ; 14 px texte ; 16 px saisie ; 18 px section ; 24/28 px titre ; 32 px chiffre.
- Graisses : 400 texte, 500 contrôle, 600 titre. Pas de graisse supplémentaire sans nécessité.
- Rayons : 4 px petit repère, 6 px outil compact, 6 px contrôle, 8 px panneau, 12 px modale et action principale.
- Hauteurs : 32 px outil souris compact, 40 px contrôle standard, 44 px minimum tactile.
- Bordures : 1 px. Focus : 2 px avec décalage de 3 px.
- Icônes : réutiliser `src/editor/Icons.tsx`, SVG 16 px, trait 1.5, sans emoji.
- Géométrie liée au temps, zoom, poignées, thumbnails et aspect ratio : conserver les calculs fonctionnels exacts ; ne pas les arrondir à la grille.

## Composition et interaction

Une action principale par zone. Labels explicites, texte aligné à gauche, groupes séparés par l’espace.
Même action = même apparence entre accueil, studio, mobile, administration et modales.
Boutons : repos, survol, focus clavier et désactivé. La couleur ne doit jamais être le seul indicateur d’état.
Champs : label associé, erreur visible, saisie 16 px sur mobile. Ne pas retirer globalement le focus.
Animations courtes (150–200 ms), uniquement pour expliquer un changement. Respecter `prefers-reduced-motion`.
Desktop dense et mobile tactile ont des dimensions distinctes, définies par les variables, pas par écran.
N’ajouter ni framework UI ni dépendance pour reproduire un composant déjà présent.

## Discipline pixel perfect

Avant de modifier : identifier le composant, ses variantes, la règle gagnante dans la cascade et les écrans qui le réutilisent.
Contrôler alignements, baseline, padding, largeur, hauteur, rayon, contraste, icônes, overflow et tous les états.
Lorsqu’une validation visuelle est autorisée : comparer le rendu à la référence au même viewport, zoom 100 % et mêmes polices chargées ; regarder aussi mobile et clavier.
Ne jamais annoncer « pixel perfect vérifié » sans comparaison du rendu.
Vérifications locales autorisées explicitement pour cette harmonisation et l’audit : lint, TypeScript, tests, Chromium et build, sans modèle payant ni déploiement.

## Thèmes communs au site et au compagnon

À la demande de l’utilisateur, le site et le compagnon reprennent le vert #A7F175 des références fournies, sans jaune pour les actions. Les tokens spécifiques, y compris les contrastes sémantiques clairs/sombres, sont centralisés dans design-system.css : valeurs sombres par défaut, surcharge :root[data-theme=light]. Inter reste la police existante ; Export reste léger. L’action principale verte utilise le texte sombre --color-on-accent. Les boutons et les champs utilisent le même rayon de contrôle. Une icône soleil/lune à gauche de Settings change le thème. Settings est une vue intégrée, pas un popover. Les validations compactes se placent à côté des champs et leur hauteur correspond à celle des saisies. Ne pas appliquer cette palette aux compositions exportées.

Les actions sur fond accent utilisent exclusivement --color-on-accent pour le texte et leurs icônes héritent de cette couleur : sombre sur vert. Cette règle est commune aux formulaires, à la connexion, au studio, à l’administration et au compagnon. Ne pas réintroduire de color:white ou color:var(--color-text) sur ces fonds.

## Variables à réutiliser

| Usage | Variable | Valeur actuelle |
| --- | --- | --- |
| Marge de page | --page-padding | 16 px |
| Padding de carte | --panel-padding | 12 px |
| Espacement de sections | --section-gap | 16 px |
| Espacement label/champ | --field-gap | 4 px |
| Espacement entre contrôles | --control-gap | 8 px |
| Hauteur de contrôle | --control-ui | 32 px souris / 44 px tactile |
| Padding de contrôle | --control-padding-y / --control-padding-x | 4 / 12 px |
| Rayon de champ/bouton | --radius-control | 6 px |
| Rayon de carte | --radius-panel | 8 px |
| Rayon de modale | --radius-dialog | 12 px |

Modifier ces variables avant d’ajouter une règle locale. Les variantes clair/sombre changent la palette, jamais la géométrie. Les dimensions des timelines, médias et canvases restent fonctionnelles et ne doivent pas être remplacées mécaniquement. Le thème est porté par html, pour inclure les menus, dialogues et composants partagés. Les utilitaires Tailwind utilisent les variables CSS, sans figer la palette avec @theme inline.

Les fonds, surfaces, bordures et textes utilisent des gris neutres dans les deux modes. Le vert est réservé à l’identité, aux actions et au focus ; les fonds de sélection discrets restent gris. L’écran Electron de connexion inclut les mêmes tokens depuis ce fichier, copié explicitement dans le paquet. Son nom est Cavalry Export.

Accueil projets : inspiration de sobriété https://miroir.co/en/. Titres lisibles, surfaces grises, séparateurs fins, vert réservé aux accents. Privilégier une liste alignée avec les informations réelles aux grandes vignettes décoratives. Reprise du dernier montage compacte ; connexions secondaires. Réutiliser exclusivement les tokens communs.

## Identité et en-têtes communs

Le symbole détouré vient de src/brand-mark.svg et le composant Brand est partagé. Cavalry/Export : 600/300, écart --space-1 (4 px). Symbole seul dans le player et le compagnon ; identité complète sur le site et ses écrans de connexion. Le compagnon conserve son symbole 32 px à 16 px du haut et de la gauche, y compris pendant le démarrage, la connexion et les erreurs. Les en-têtes réutilisent --header-padding, --header-control et --header-height. Utiliser I.Gear pour Settings. La recherche de mises à jour figure en dernier dans les paramètres du compagnon, avec les styles de surface communs aux lignes de réglages.

Formulaires : --field-gap = 4 px entre label et champ, --form-gap = 16 px entre champs, --control-gap = 8 px entre contrôles associés. Le bouton d’aide Telegram est placé à côté de la saisie, avec la même hauteur de contrôle ; il ne modifie pas la hauteur des labels. Connexion : email/mot de passe ensemble, puis code de sécurité à validation automatique ; pas de carte décorative ni d’indicateur à trois étapes.

## Primitives et notifications

`src/ui.css` définit les contrôles natifs et états, les en-têtes, pages, formulaires, menus et dialogues. `src/UI.tsx` fournit AppHeader, WorkspaceBack, IconButton et InspectorPanel. Les pages ne redéfinissent que leur composition fonctionnelle.

Fond sombre commun : #111111, prélevé dans la référence utilisateur, via --color-background. La home publique utilise également ce noir. La connexion utilise 10 px entre saisies et 20 px entre groupes. Le code de sécurité comporte six cases visuelles avec une seule saisie native pour préserver collage, autoremplissage et lecteur d’écran ; il est vérifié au sixième chiffre.

`Notifications` et `Toast` partagent `src/notifications.css` avec la page Electron hors ligne. Alertes en bas au centre, marge 20 px et safe-area, au-dessus du contenu via la couche supérieure native. Pas de déplacement des champs lors d’une erreur. Les erreurs historiques de rendu restent dans leur tâche pour conserver le contexte.

Focus des champs texte, listes et zones de texte : bordure intérieure --color-focus uniquement, sans contour extérieur. Même règle pour les six cases de sécurité. Les boutons et autres actions conservent leur contour de focus clavier.

Compagnon : progression des exports et téléchargements par `ProgressRing` partagé, diamètre 20 px, à droite de la ligne. Cercle proportionnel au pourcentage réel ; rotation uniquement lorsque la progression est inconnue, désactivée en mouvement réduit. Les tâches terminées proposent l’icône de dossier. Ne pas réintroduire de barre linéaire dans ces lignes.


## Composants partagés

- `PageHeading` compose le titre, la description et les actions des pages projets/compte/admin. Préserver les refs et le focus de navigation via `headingProps`.
- `EmptyState` définit icône, titre, description et action pour projets, administration et activité. Les pages règlent uniquement la place disponible.
- `SettingsNavigation` dépend des primitives de `ui.css`, pas d'un shell d'administration. Ses labels utilisent `--field-gap`.
- `IconButton` porte les actions d'icône du compagnon et d'Hermes ; une variante danger conserve sa couleur sémantique, y compris au survol.
- Les menus de paramètres, de pistes, de projets et de compte partagent leur surface dans `ui.css`. Le positionnement reste fonctionnel et local à chaque menu.
- Largeurs partagées : `--settings-content-width`, `--settings-nav-width`, `--inspector-width`. `--text-micro` est réservé à la règle temporelle dense ; les métadonnées utilisent `--text-caption`.
- Les curseurs conservent un focus clavier visible. Les champs de renommage sans bordure utilisent un trait intérieur ; ne pas les rendre invisibles en ne changeant que la couleur d'une bordure de largeur nulle.
- La galerie Marver `system/controls` réutilise les composants de production. Les références Studio antérieures sont figées dans le tableau Archives ; elles ne constituent pas un second système UI.

La barre de projets du Studio est composée par `ProjectBar` : identité, retour accueil, zone d’onglets, création et état de sauvegarde. `Montages` conserve les callbacks métier ; Marver fournit uniquement des callbacks locaux.

## Références UI actives

Appliquer le langage de l’interface fournie à toute la plateforme : surfaces grises neutres, barres compactes, séparateurs fins et navigation hiérarchisée. Accent exact prélevé dans les deux captures : #A7F175 ; bouton secondaire #E0DCD6. Texte sombre sur ces boutons, rayon d’action 12 px ; les outils denses conservent le rayon de contrôle. Le mode clair emploie un vert foncé pour les liens et le focus. Accueil : identité et actions sur la première ligne, navigation sur une seconde ligne pleine largeur. Studio et Export conservent leurs onglets de projets.

Les contours de focus sont désormais gris neutres (`--color-focus: var(--color-text-muted)`) dans les deux thèmes, conformément à la demande utilisateur. Ne pas réintroduire de contours verts sur les champs, boutons ou poignées. Les remplissages verts des actions et sélections restent distincts du focus.

Icônes d’interface : Phosphor Icons via @phosphor-icons/react et src/editor/Icons.tsx, poids regular et taille 16 px. Conserver les logos, formes d’onde et graphiques fonctionnels ; ne plus ajouter de Font Awesome ou de pictogrammes SVG locaux. Les cases cochées ne changent pas au survol.
