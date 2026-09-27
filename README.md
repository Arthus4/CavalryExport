# Cavalry Export — documentation du projet

Documentation consolidée le 27 septembre 2026. Les informations des anciens documents sont conservées ci-dessous. Les sections de migration, d’audit et de maquettes sont historiques : elles décrivent parfois des outils ou fichiers retirés et ne constituent pas des instructions pour les recréer.

## Dossier de travail

- `src/`, `server/`, `shared/`, `public/` : application, serveur et moteur Cavalry.
- `desktop/`, `scripts/` : client Windows, démarrage, configuration et packaging.
- `tests/` : tests et fixtures nécessaires à la validation.
- `data/`, `.env` : données utilisateur et configuration locale à conserver.
- `node-runtime/`, `node_modules/`, `.cache/playwright/` : outils installés et navigateur nécessaire aux rendus.
- `dist/` : version compilée utilisée par le serveur ; régénérée par `npm run build`.
- `releases/` : installateur proposé par le serveur au téléchargement.
- `.git/` : historique du projet.

Les maquettes Marver et sa dépendance, les anciens dossiers `.test-data*`, copies de diagnostic et captures ne font pas partie de l’application. Les tests actuels créent leurs données temporaires. Les consignes pour les agents restent dans `AGENTS.md` ; les mentions légales du paquet desktop restent dans `THIRD_PARTY.md`.

## Sommaire

- [README.md](#overview)
- [ARCHITECTURE.md](#architecture)
- [AUTH-SETUP.md](#authentication)
- [CLOUD-SETUP.md](#cloud-setup)
- [DESKTOP.md](#desktop)
- [CENTRAL-LOGIN.md](#desktop-sign-in)
- [HERMES-MCP.md](#hermes-mcp)
- [DESIGN.md](#design-rules)
- [CAHIER-DES-CHARGES-ET-PASSATION.md](#product-specification)
- [CLOUD-MIGRATION.md](#migration-history)
- [AUDIT.md](#audit-history)
- [desktop/README.md](#desktop-entrypoint)
- [Notes historiques des maquettes](#design-notes)

---

<a id="overview"></a>

## Cavalry Export

Cavalry Export is a web Studio for editing motion templates, arranging media and rendering videos. A single cloud server stores projects and media and performs final video rendering. **CavalryExport Desktop** synchronizes cloud files with a local Windows folder; it never renders video locally.

### Development and validation

Use `Demarrer.cmd` or `npm run dev` for local development. `npm start` starts the server after a production build. Node.js 22 is the runtime.

- `npm run lint`
- `npm run typecheck`
- `npm run format:check`
- `npm test`
- `npm run test:browser`
- `npm run build`
- `npm audit`

Build the Windows client with `npm run package:app`. Server dependencies are not copied into its application package. package.json and package-lock.json define dependencies; node_modules is an ignored local installation.

Hermes is external. Create a scoped, revocable connection in **Account → Assistants**, then configure its MCP endpoint in your Hermes instance. Cavalry does not install or manage Hermes.

### Documentation

- [Architecture](#architecture)
- [Cloud setup](#cloud-setup)
- [Desktop app](#desktop)
- [Desktop sign-in](#desktop-sign-in)
- [Hermes MCP](#hermes-mcp)
- [Migration and data preservation](#migration-history)

---

<a id="architecture"></a>

## Architecture

Cavalry has one server, the cloud server, and one Windows client, CavalryExport Desktop. The server owns authentication, project documents, media, rendering and MCP. Desktop synchronizes files and opens the web Studio; it contains no application server, FFmpeg, rendering browser or WebRTC host.

### Code map

- `src/main.tsx`: workspace entrypoint at /.
- `src/api.ts`: JSON requests, API errors and session-expiration notifications.
- `src/editor/projectStore.ts`: server project persistence, media uploads and revision tracking. Browser project databases are no longer written or deleted.
- `src/editor/Montages.tsx`: project lifecycle; `src/studio/Editor.tsx`: editing; `src/mobile/MobileEditor.tsx`: mobile controls.
- `src/templates/Catalog.tsx`: template context; `src/templates/ExportDialog.tsx` and `src/batch/BatchPage.tsx`: server export requests.
- `server/index.mjs`: cloud HTTP entrypoint; `server/projects.mjs`: project, media and render operations.
- `server/account-projects.mjs`: existing account-scoped JSON documents and revisions.
- `server/database.mjs`, `server/migrations/`: PGlite metadata in DATA_DIR/cloud-database. Existing schemas and stored data are preserved.
- `server/renderer.mjs`, `server/montage-export.mjs`, `server/template-renders.mjs`: server-only rendering.
- `server/cloud-sync.mjs`, `desktop/cloud-sync.mjs`: authenticated synchronization, resumable uploads and integrity checks.
- `desktop/cloud-main.mjs`: CavalryExport Desktop shell; `desktop/updates.mjs`: validated application updates.
- `server/http.mjs`: shared HTTP validation. Each endpoint retains its authentication and origin requirements.
- `shared/`: project composition and Studio command logic shared with MCP.
- `src/design-system.css`, `src/ui.css`: shared visual tokens and primitives.

The browser produces the interactive preview. Final video encoding runs on the server, including when Desktop is closed. A single server process owns its persistent volume and render queue.

The old local companion, self-hosted Node, control plane and their installers have been removed. The Node.js runtime remains a development/server dependency. Historical Desktop protocol names and private storage paths are retained where needed to preserve installed clients and account state. The old service worker URL only retires existing local routing; it never forwards requests.

Hermes remains external and connects through scoped, revocable credentials at /api/hermes/mcp. See [HERMES-MCP.md](#hermes-mcp), [CLOUD-SETUP.md](#cloud-setup) and [DESKTOP.md](#desktop).

---

<a id="authentication"></a>

## Email + authentificateur, sans Resend

### Premier accès propriétaire

1. Dans le fichier .env à la racine du projet, renseignez :

```env
AUTH_OWNER_EMAIL=owner@example.com
APP_URL=http://127.0.0.1:5173
AUTH_COOKIE_SECURE=false
```

2. Arrêtez le serveur de développement avant toute création ou réinitialisation du propriétaire.
3. Dans un terminal à la racine du projet, exécutez :

```powershell
.\node-runtime\node.exe scripts/setup-owner.mjs
```

4. Gardez le lien affiché privé, redémarrez Demarrer.cmd et ouvrez le lien. Scannez le QR avec votre authentificateur et confirmez avec le code à six chiffres.

### Clients

Connectez-vous puis ouvrez Accès clients. Saisissez l’email autorisé et créez son lien privé. Transmettez-le vous-même par un canal privé. Le lien expire après 24 heures et devient inutilisable après activation. Aucun email n’est envoyé, l’adresse est un identifiant et sa boîte mail n’est pas vérifiée.

Le client se connecte ensuite avec email + code d’authentificateur. Les templates sont partagés, les sauvegardes locales sont séparées et les exports sont réservés à leur propriétaire.

### Téléphone perdu

Pour un client : cochez Réinitialiser dans Accès clients. Cela invalide immédiatement son ancien secret et ses sessions. Pour le propriétaire : arrêtez l’app et utilisez la commande ci-dessus avec --reset, puis redémarrez.

### Hébergement

HTTPS obligatoire en ligne : APP_URL=https://votre-domaine, AUTH_COOKIE_SECURE=true et NODE_ENV=production. Sauvegardez data/auth en lieu sûr : il contient les comptes chiffrés et la clé de chiffrement. La clé et les données étant sur la même machine, protégez aussi l’accès au serveur. Ne démarrez qu’une instance serveur sur ce répertoire.

Codes TOTP SHA-1, six chiffres, renouvelés toutes les 30 secondes, tolérance ±30 secondes. Un code déjà accepté ne peut pas être réutilisé, même après redémarrage. Cinq essais par compte et par quart d’heure, limitation par adresse réseau. Sessions HttpOnly de huit heures, révoquées au redémarrage.

Les paramètres RESEND_API_KEY, AUTH_FROM et AUTH_ALLOWED_EMAILS ne sont plus utilisés. Les tests de sécurité sont fournis dans tests/totp-auth.test.mjs ; aucun email ni service QR externe n’est utilisé.

### Mot de passe et connexion en trois étapes

Le parcours est désormais email → mot de passe → code d’authentificateur. Le mot de passe est créé pendant l’activation, confirmé et stocké par scrypt avec un sel aléatoire. Les comptes activés avant cet ajout doivent être réinitialisés via un nouveau lien (propriétaire : procédure locale --reset). Aucun mot de passe en clair n’est enregistré.

---

<a id="cloud-setup"></a>

## Tester Cavalry Cloud sans déploiement

Cette version place les médias et le rendu sur le serveur Cavalry. En recette locale, **le PC joue le rôle du serveur**. En production, ce sera l'hébergement retenu. Aucun compte Google Drive/Dropbox n'est nécessaire.

### Recette isolée

Depuis le dossier contenant `package.json`, utiliser le Node 22 du projet. Arrêter son serveur de développement existant avant la recette : ne pas lancer deux serveurs sur les mêmes ports.

Premier terminal PowerShell :

```powershell
$env:PATH = (Join-Path $PWD 'node-runtime') + ';' + $env:PATH
$env:DATA_DIR = Join-Path $PWD 'data-cloud-recette'
$env:APP_URL = 'http://localhost:5173'
$env:AUTH_COOKIE_SECURE = 'false'
$env:AUTH_OWNER_EMAIL = 'recette@example.test'
npm run dev
```

Ouvrir `http://localhost:5173`, créer le compte de recette par le parcours existant, importer un template et des médias factices. `data-cloud-recette` est indépendant du dossier `data` existant. Le rendu nécessite Chromium Playwright ; s'il est absent, l'installer explicitement avec `npx playwright install chromium`. FFmpeg est fourni par la dépendance existante.

Deuxième terminal, dans le même projet :

```powershell
$env:PATH = (Join-Path $PWD 'node-runtime') + ';' + $env:PATH
$env:CAVALRY_AUTH_URL = 'http://localhost:5173'
$env:CAVALRY_DESKTOP_DATA_DIR = Join-Path $PWD 'data-cloud-companion-recette'
npm run dev:desktop
```

Le compagnon demande la connexion au même compte dans le navigateur. Son profil de recette est séparé de l'application installée. Le dossier de copies locales est proposé dans `Cavalry Export/<identifiant du compte>` du répertoire utilisateur ; il est accessible par **Open folder** et modifiable dans **Settings**. Utiliser un volume NTFS sur Windows : la publication des copies utilise des liens physiques pour éviter d'écraser un fichier concurrent. Éviter un dossier déjà synchronisé par un autre logiciel.

### Parcours de vérification

1. Créer un projet dans le Studio et vérifier son dossier `Medias` dans le compagnon.
2. Importer une image dans le Studio, vérifier sa copie locale puis sa lecture hors réseau.
3. Déposer une autre image dans le `Medias` du projet. Vérifier son apparition dans le Studio et l'absence de double copie locale permanente après réconciliation.
4. Interrompre le réseau pendant une vidéo factice, puis reconnecter. Vérifier la reprise, pause/reprise et fermeture/réouverture du compagnon.
5. Modifier un média local. Vérifier la conservation de la modification comme nouveau média et du média original utilisé par le montage.
6. Lancer un rendu, attendre son acceptation, fermer le navigateur. Vérifier que le serveur termine et que le compagnon récupère le MP4. Tester aussi les variantes et ZIP.
7. Renommer un projet dans le Studio et vérifier les chemins locaux. Supprimer une copie locale : le cloud doit la conserver.
8. Changer de compte et vérifier l'isolation des projets, médias, rendus et index.
9. Générer la configuration MCP dans le compte et la copier dans son Hermes. Un agent distant ne peut pas atteindre ce serveur de recette avec une adresse `localhost`.
10. Vérifier les thèmes, le clavier, les marges du compagnon, les erreurs réseau, le changement de dossier et la déconnexion. La recette visuelle reste à effectuer.
11. Ouvrir Cloud depuis l'accueil : rechercher un fichier, sélectionner un projet et ajouter un média. Vérifier son téléchargement, sa mise à la corbeille, sa restauration et l'impossibilité d'agir sur les fichiers d'un autre compte. Les montages et copies hors ligne restent préservés ; la corbeille ne libère pas encore le stockage.

### Vérifications automatisées disponibles

```powershell
npm run typecheck
npm run lint
node --experimental-strip-types --test tests/cloud-sync.test.mjs tests/desktop-cloud-sync.test.mjs
npm run build
```

Les tests ciblés fournis utilisent des dossiers temporaires et des comptes factices. Ils couvrent la reprise, l'isolation des comptes, l'origine des écritures, les empreintes, la préservation des modifications et le rapprochement des fichiers importés. Ils ne constituent pas un test de rendu complet ni de l'installeur. Ils ne sont pas exécutés automatiquement par le compagnon.

### Fabriquer l'EXE après recette

Le paquet doit connaître l'URL de la plateforme cloud. Un EXE destiné aux clients ne doit pas pointer sur le `localhost` du développeur.

```powershell
$env:CAVALRY_AUTH_URL = 'https://studio.votre-domaine.fr'
npm run package:app
```

Sortie prévue : `releases/Cavalry-Setup-0.2.0-beta.1.exe`. Electron et le client de synchronisation sont inclus ; Hermes, Podman, WSL, FFmpeg et le Chromium supplémentaire de rendu ne le sont pas. Les médias privés de la bêta 6 ne sont pas migrés automatiquement.

Une URL `http://localhost:5173` est permise pour un paquet de recette locale uniquement ; le serveur local devra rester démarré. Le paquet n'est pas signé avec la configuration actuelle.

### Hébergement ultérieur

Prévoir un serveur avec volume persistant pour `DATA_DIR`, une origine HTTPS stable, Node 22, Chromium Playwright et FFmpeg. Après construction du frontend, `npm start` lance le serveur. Configurer `APP_URL`, `AUTH_OWNER_EMAIL`, `AUTH_COOKIE_SECURE=true` et le domaine du compagnon. Garder le port HTTP interne derrière le proxy HTTPS, avec l'en-tête Host d'origine.

Le stockage utilise un volume serveur et PGlite avec un seul processus. Avant l'ouverture aux clients, dimensionner le volume et le rendu, définir sauvegardes/restauration et rétention des exports, puis valider sur l'hôte retenu. S3 et plusieurs workers sont des évolutions distinctes. Aucun déploiement n'est effectué par ce guide.

---

<a id="desktop"></a>

## CavalryExport Desktop

CavalryExport Desktop is the Windows cloud synchronization client. It signs in through the browser, synchronizes account files with a local folder, displays server activity and downloads updates after explicit user action.

All final video rendering runs on the Cavalry cloud server. Desktop does not run a local Studio server, FFmpeg, a rendering browser, WebRTC host, Node service or Hermes runtime. Downloaded files remain readable offline; Studio and new exports require the server.

Build with `npm run package:app`, with CAVALRY_AUTH_URL set to the real platform origin. The only packaging script is scripts/package-cloud.mjs. CAVALRY_PACKAGE_DIR_ONLY=1 builds an unpacked application for local verification.

The product name is CavalryExport Desktop. The existing application ID, Cavalry.exe name, cavalry-desktop protocol and private data paths remain stable so upgrading does not abandon account sessions or synchronization state. Changing the synchronization folder preserves the old files. Uninstalling preserves synchronized user files.

The old local companion and self-hosted Node distributions are removed from source; existing installation artifacts and user data have not been deleted.

---

<a id="desktop-sign-in"></a>

## CavalryExport Desktop sign-in

The browser handles the platform password and TOTP. Desktop opens a request with a short-lived verification code; the user explicitly confirms the matching code on the server.

The handoff requires both the application's private verifier and a one-time browser callback. Callback addresses are restricted to HTTP loopback origins, and the cavalry-desktop protocol additionally validates the handoff and state. The server exchanges the desktop grant for an authenticated application session.

Approval is account-scoped, rate-limited and expires after five minutes. Replayed or denied codes, foreign origins and forged callbacks are rejected. The application does not collect the user's platform password.

The /api/node-login endpoint prefix and node_login URL parameter remain historical protocol identifiers used by installed Desktop versions. They do not start or authorize a self-hosted Node. New authorization requests require the desktop flow; the old local browser token endpoint has been removed.

Configure CAVALRY_AUTH_URL for packaging. Production origins require HTTPS; HTTP localhost is reserved for development. See [DESKTOP.md](#desktop).

---

<a id="hermes-mcp"></a>

## Hermes — MCP Cavalry Export

### Connexion actuelle

En version cloud, l’utilisateur connecte **son propre Hermes** à `/api/hermes/mcp`. Dans Account → Assistants, créer une connexion, puis copier sa configuration MCP dans Hermes. Utiliser les droits d’édition pour modifier et exporter ; les clés lecture seule restent limitées. Chaque clé est privée, liée à un compte et révocable.

Cavalry ne configure plus le modèle ni la gateway personnelle. Le compagnon cloud ne lance pas le runtime Hermes et le service Telegram de l’ancien compagnon n’est pas démarré. Ne jamais mettre un bearer dans un lien ou un message. Un agent connecté ne prouve pas que sa messagerie fonctionne.

### Variantes sans timeline

Demande : « Fais dix lower thirds Basic avec ces noms et fonctions, puis envoie-moi un ZIP. »

1. `list_templates` puis `read_template` : découvrir le modèle autorisé, ses vrais champs et leurs valeurs par défaut.
2. `render_template_variants` : fournir un template, un format, une clé stable et les variantes `{name, values}`. Une vidéo par variante ; aucun projet ou timeline créé.
3. `export_status` pour chaque job. Attendre les fichiers terminés avant de les regrouper.
4. `create_export_zip` si demandé, puis `export_status` pour l’archive.
5. Télécharger le résultat avec l’authentification requise, puis le transmettre par la gateway de l’Hermes personnel. N’annoncer la livraison qu’après sa confirmation.

Demander les informations manquantes, ne jamais inventer les noms de personnes ou identifiants. Les champs omis conservent les valeurs du template. Les variantes sont séquentielles, limitées à 50 et dix minutes cumulées par lot. La clé empêche la duplication ; un contenu différent sous la même clé est refusé.

Le ZIP regroupe 1–50 MP4 terminés du même compte, jusqu’à 2 Go, avec noms nettoyés, préfixes uniques et UTF-8. Ces limites ne remplacent pas celles du canal personnel d’envoi. En cloud, les fichiers sont sur le serveur puis synchronisés dans les copies locales ; ils ne sont pas rendus sur le PC.

### Projets et compositions

| Besoin | Outils |
| --- | --- |
| Projets | `list_projects`, `create_project`, `read_project`, `edit_project` |
| Médias déjà importés | `list_project_media` |
| Compositions | `edit_composition` : créer, sélectionner, renommer, dupliquer, supprimer sauf la dernière |
| Modifications atomiques | `edit_project_batch`, 1–50 commandes et une entrée d’annulation |
| Rendu | `render_project`, `export_status` |
| Studio ouvert | `read_montage`, `edit_montage` |
| Copies synchronisées historiques | `list_sequences`, `export_sequence` |

`read_project` lit la version actuelle et ignore une revision facultative. Les écritures exigent la bonne révision ; relire en cas de conflit. Le rendu autonome n’exige pas un Studio ouvert. Les commandes de timeline partagées couvrent textes exposés, motions/médias, déplacement, duplication, découpe, suppression, format, audio et annulation.

Un groupe invalide ne sauvegarde aucune modification partielle. Lire le projet retourné pour récupérer les identifiants générés. Ne pas créer d’identifiants de champs supposés.

### Équipes et demandes

Les équipes regroupent membres et responsable du même client. `team_status` fournit le contexte ; `submit_request` enregistre un brief avec une clé stable, `update_request` l’assigne et `team_message` partage l’avancement. La gateway personnelle transmet les réponses Slack/Telegram. Ces outils ne lancent pas de modèle ni d’ordonnanceur autonome.

Limites existantes : 12 membres, 500 demandes par client et les 500 derniers messages par équipe. Une seule instance écrit les registres. Les mutations sont refusées aux clés lecture seule, y compris lorsqu’un appel ne passe pas par tools/list.

### Limites et compatibilité

Seuls les textes réellement exposés sont modifiables. Un fond peut être un média ou motion existant sur une piste distincte ; remplacer le décor d’une vidéo opaque nécessite un traitement supplémentaire. Pièces jointes vidéo entrantes, propriétés non exposées et contrôles couleur/image/numérique généralisés ne sont pas fournis par ces outils. Aucun shell ou chemin arbitraire n’est accordé au modèle.

### Vérification

Les tests MCP, variantes/ZIP, équipes, conflits et isolation utilisent des fixtures. Ils ne démontrent pas la livraison dans l’Hermes personnel d’un utilisateur. L’état de validation cloud et la recette à effectuer sont dans [CLOUD-MIGRATION.md](#migration-history) et [CLOUD-SETUP.md](#cloud-setup).

---

<a id="design-rules"></a>

## Cavalry — règles de design

Toute modification d’interface doit respecter ce document. Lire les composants existants avant de créer une variante.

### CSS naming

Use English `kebab-case` names that describe the component and its role: `project-tab`, `shortcut-card`, `timeline-track`. Use the same prefix for related elements (`shortcut-card-icon`, `shortcut-card-content`). Shared components must use names independent of their original screen (`workspace-header`, `selection-toolbar`, `ui-dialog`). Reserve page-specific prefixes for elements exclusive to that page. Update JSX, CSS, DOM selectors, browser tests and design references together when renaming a class; preserve IDs used by labels and ARIA relationships.

After bulk renames, compare the affected screens on the running development server with their previous rendering. A passing build or a fresh test server does not validate the active Vite session: confirm its served CSS contains the new selectors and restart it if the transformed stylesheet is stale.

### Sources de vérité

- Palette, polices, mesures et états : `src/design-system.css` (source unique).
- Initialisation/persistance : `src/theme.ts` ; bouton commun : `src/ThemeToggle.tsx`.
- Géométrie du studio : `src/index.css`. Mise en page de l’administration : `src/admin.css`.
- Modifier la déclaration existante. Ne pas empiler des correctifs contradictoires en fin de fichier.
- Aucun nouveau gris, bleu, arrondi ou taille de texte arbitraire dans un composant : utiliser les variables communes.
- Les styles inline historiques seront migrés au fil des composants modifiés, sans refonte incidente du moteur.

### Identité et couleurs

Deux variantes de la même interface : sombre et claire. La pile sans-serif partagée pour l’interface, DM Mono uniquement pour mesures, timecodes et code.
Fond → surface → surface-2 → surface-3 : chaque niveau indique une profondeur, sans dégradé décoratif.
Vert de référence (#A7F175) avec texte sombre pour l’action principale ; vert pour identité, sélection et focus. Vert pour succès, ambre pour attente, rouge pour danger.
Texte principal `--color-text`, secondaire `--color-text-dim`, aide `--color-text-muted`.
Pas de lueur sur les cartes ou contrôles. Ombres réservées aux menus flottants et modales.
Les couleurs des compositions, médias, pistes et images sont du contenu : ne pas les remplacer par la palette UI.

### Mesures communes

- Espacement : 4, 8, 10, 12, 16, 20, 24, 32, 40, 48 px ; employer `--space-*`.
- Typographie : 11 px légende ; 12 px outil compact ; 13 px label ; 14 px texte ; 16 px saisie ; 18 px section ; 24/28 px titre ; 32 px chiffre.
- Graisses : 400 texte, 500 contrôle, 600 titre. Pas de graisse supplémentaire sans nécessité.
- Rayons : 4 px petit repère, 6 px outil compact, 6 px contrôle, 8 px panneau, 12 px modale et action principale.
- Hauteurs : 32 px outil souris compact, 40 px contrôle standard, 44 px minimum tactile.
- Bordures : 1 px. Focus : 2 px avec décalage de 3 px.
- Icônes : réutiliser `src/editor/Icons.tsx`, SVG 16 px, trait 1.5, sans emoji.
- Géométrie liée au temps, zoom, poignées, thumbnails et aspect ratio : conserver les calculs fonctionnels exacts ; ne pas les arrondir à la grille.

### Composition et interaction

Une action principale par zone. Labels explicites, texte aligné à gauche, groupes séparés par l’espace.
Même action = même apparence entre accueil, studio, mobile, administration et modales.
Boutons : repos, survol, focus clavier et désactivé. La couleur ne doit jamais être le seul indicateur d’état.
Champs : label associé, erreur visible, saisie 16 px sur mobile. Ne pas retirer globalement le focus.
Animations courtes (150–200 ms), uniquement pour expliquer un changement. Respecter `prefers-reduced-motion`.
Desktop dense et mobile tactile ont des dimensions distinctes, définies par les variables, pas par écran.
N’ajouter ni framework UI ni dépendance pour reproduire un composant déjà présent.

### Discipline pixel perfect

Avant de modifier : identifier le composant, ses variantes, la règle gagnante dans la cascade et les écrans qui le réutilisent.
Contrôler alignements, baseline, padding, largeur, hauteur, rayon, contraste, icônes, overflow et tous les états.
Lorsqu’une validation visuelle est autorisée : comparer le rendu à la référence au même viewport, zoom 100 % et mêmes polices chargées ; regarder aussi mobile et clavier.
Ne jamais annoncer « pixel perfect vérifié » sans comparaison du rendu.
Vérifications locales autorisées explicitement pour cette harmonisation et l’audit : lint, TypeScript, tests, Chromium et build, sans modèle payant ni déploiement.

### Thèmes communs au site et au compagnon

À la demande de l’utilisateur, le site et le compagnon reprennent le vert #A7F175 des références fournies, sans jaune pour les actions. Les tokens spécifiques, y compris les contrastes sémantiques clairs/sombres, sont centralisés dans design-system.css : valeurs sombres par défaut, surcharge :root[data-theme=light]. Inter reste la police existante ; Export reste léger. L’action principale verte utilise le texte sombre --color-on-accent. Les boutons et les champs utilisent le même rayon de contrôle. Une icône soleil/lune à gauche de Settings change le thème. Settings est une vue intégrée, pas un popover. Les validations compactes se placent à côté des champs et leur hauteur correspond à celle des saisies. Ne pas appliquer cette palette aux compositions exportées.

Les actions sur fond accent utilisent exclusivement --color-on-accent pour le texte et leurs icônes héritent de cette couleur : sombre sur vert. Cette règle est commune aux formulaires, à la connexion, au studio, à l’administration et au compagnon. Ne pas réintroduire de color:white ou color:var(--color-text) sur ces fonds.

### Variables à réutiliser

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

### Identité et en-têtes communs

Le symbole détouré vient de src/brand-mark.svg et le composant Brand est partagé. Cavalry/Export : 600/300, écart --space-1 (4 px). Symbole seul dans le player et le compagnon ; identité complète sur le site et ses écrans de connexion. Le compagnon conserve son symbole 32 px à 16 px du haut et de la gauche, y compris pendant le démarrage, la connexion et les erreurs. Les en-têtes réutilisent --header-padding, --header-control et --header-height. Utiliser I.Gear pour Settings. La recherche de mises à jour figure en dernier dans les paramètres du compagnon, avec les styles de surface communs aux lignes de réglages.

Formulaires : --field-gap = 4 px entre label et champ, --form-gap = 16 px entre champs, --control-gap = 8 px entre contrôles associés. Le bouton d’aide Telegram est placé à côté de la saisie, avec la même hauteur de contrôle ; il ne modifie pas la hauteur des labels. Connexion : email/mot de passe ensemble, puis code de sécurité à validation automatique ; pas de carte décorative ni d’indicateur à trois étapes.

### Primitives et notifications

`src/ui.css` définit les contrôles natifs et états, les en-têtes, pages, formulaires, menus et dialogues. `src/UI.tsx` fournit AppHeader, WorkspaceBack, IconButton et InspectorPanel. Les pages ne redéfinissent que leur composition fonctionnelle.

Fond sombre commun : #111111, prélevé dans la référence utilisateur, via --color-background. La home publique utilise également ce noir. La connexion utilise 10 px entre saisies et 20 px entre groupes. Le code de sécurité comporte six cases visuelles avec une seule saisie native pour préserver collage, autoremplissage et lecteur d’écran ; il est vérifié au sixième chiffre.

`Notifications` et `Toast` partagent `src/notifications.css` avec la page Electron hors ligne. Alertes en bas au centre, marge 20 px et safe-area, au-dessus du contenu via la couche supérieure native. Pas de déplacement des champs lors d’une erreur. Les erreurs historiques de rendu restent dans leur tâche pour conserver le contexte.

Focus des champs texte, listes et zones de texte : bordure intérieure --color-focus uniquement, sans contour extérieur. Même règle pour les six cases de sécurité. Les boutons et autres actions conservent leur contour de focus clavier.

Compagnon : progression des exports et téléchargements par `ProgressRing` partagé, diamètre 20 px, à droite de la ligne. Cercle proportionnel au pourcentage réel ; rotation uniquement lorsque la progression est inconnue, désactivée en mouvement réduit. Les tâches terminées proposent l’icône de dossier. Ne pas réintroduire de barre linéaire dans ces lignes.


### Composants partagés

- `PageHeading` compose le titre, la description et les actions des pages projets/compte/admin. Préserver les refs et le focus de navigation via `headingProps`.
- `EmptyState` définit icône, titre, description et action pour projets, administration et activité. Les pages règlent uniquement la place disponible.
- `SettingsNavigation` dépend des primitives de `ui.css`, pas d'un shell d'administration. Ses labels utilisent `--field-gap`.
- `IconButton` porte les actions d'icône du compagnon et d'Hermes ; une variante danger conserve sa couleur sémantique, y compris au survol.
- Les menus de paramètres, de pistes, de projets et de compte partagent leur surface dans `ui.css`. Le positionnement reste fonctionnel et local à chaque menu.
- Largeurs partagées : `--settings-content-width`, `--settings-nav-width`, `--inspector-width`. `--text-micro` est réservé à la règle temporelle dense ; les métadonnées utilisent `--text-caption`.
- Les curseurs conservent un focus clavier visible. Les champs de renommage sans bordure utilisent un trait intérieur ; ne pas les rendre invisibles en ne changeant que la couleur d'une bordure de largeur nulle.
- La galerie Marver `system/controls` réutilise les composants de production. Les références Studio antérieures sont figées dans le tableau Archives ; elles ne constituent pas un second système UI.

La barre de projets du Studio est composée par `ProjectBar` : identité, retour accueil, zone d’onglets, création et état de sauvegarde. `Montages` conserve les callbacks métier ; Marver fournit uniquement des callbacks locaux.

### Références UI actives

Appliquer le langage de l’interface fournie à toute la plateforme : surfaces grises neutres, barres compactes, séparateurs fins et navigation hiérarchisée. Accent exact prélevé dans les deux captures : #A7F175 ; bouton secondaire #E0DCD6. Texte sombre sur ces boutons, rayon d’action 12 px ; les outils denses conservent le rayon de contrôle. Le mode clair emploie un vert foncé pour les liens et le focus. Accueil : identité et actions sur la première ligne, navigation sur une seconde ligne pleine largeur. Studio et Export conservent leurs onglets de projets.

Les contours de focus sont désormais gris neutres (`--color-focus: var(--color-text-muted)`) dans les deux thèmes, conformément à la demande utilisateur. Ne pas réintroduire de contours verts sur les champs, boutons ou poignées. Les remplissages verts des actions et sélections restent distincts du focus.

Icônes d’interface : Phosphor Icons via @phosphor-icons/react et src/editor/Icons.tsx, poids regular et taille 16 px. Conserver les logos, formes d’onde et graphiques fonctionnels ; ne plus ajouter de Font Awesome ou de pictogrammes SVG locaux. Les cases cochées ne changent pas au survol.

---

<a id="product-specification"></a>

## Cavalry Export — cahier des charges

Référence consolidée le 24 septembre 2026 pour les sources **0.2.0-beta.1**. Ce document définit le produit et les critères de recette. Le contrat détaillé de synchronisation, les plafonds et l’état de livraison sont centralisés dans [CLOUD-MIGRATION.md](#migration-history) ; les commandes dans [CLOUD-SETUP.md](#cloud-setup).

### 1. Produit et responsabilités

Cavalry Export permet de personnaliser des motions Cavalry, organiser des projets et compositions, et produire des vidéos depuis le Studio ou un assistant Hermes personnel.

| Partie | Responsabilité actuelle |
| --- | --- |
| Plateforme Cavalry | Comptes, documents, templates autorisés, stockage des médias, corbeille et rendu serveur. |
| Studio web | Édition, bibliothèque, preview, données exposées et demandes d’export. |
| Compagnon Windows cloud | Synchroniser des copies locales et importer les dépôts autorisés, avec pause/reprise et suivi. |
| Hermes personnel | Comprendre la demande et appeler le MCP du compte. Son modèle et ses messageries sont configurés par l’utilisateur. |
| Administration | Gérer clients, templates, ressources attribuées et accès. |

Le serveur doit fonctionner pour le Studio et les rendus. Un rendu accepté continue après fermeture de l’onglet. Les fichiers déjà téléchargés restent lisibles hors ligne. Le compagnon n’est plus un moteur de rendu local ni un installateur Hermes. Drive et Dropbox ne sont pas intégrés.

### 2. Identité et cohérence UI

Nom unique : **Cavalry Export**. Interface sobre, gris neutres, accent vert de référence, thèmes clair et sombre cohérents entre site et compagnon. Les valeurs exactes, rayons, espacements, hauteurs et états sont définis une seule fois dans [DESIGN.md](#design-rules) et les tokens partagés.

- Symbole commun, position stable en haut à gauche ; symbole seul dans le player et le compagnon.
- Logotype sur le site, Export léger et écart réduit. Headers et marges cohérents entre pages.
- Contrôles et layouts mutualisés ; valeurs rondes et échelle régulière, pas de surcharges CSS concurrentes.
- Settings identifiable par la roue ; réglages du compagnon intégrés à sa fenêtre.
- Alertes globales en bas au centre, au-dessus du contenu, sans déplacement du formulaire.
- Progression circulaire et états réels ; aucune progression ou confirmation inventée.
- États vide, chargement, erreur, succès, focus et disabled prévus. Cibles tactiles accessibles, clavier et mouvement réduit pris en compte.

Le canvas Marver réutilise les composants et styles de production avec des données fictives. Il sert à comparer les écrans, pas à authentifier des comptes ou déclencher des opérations réelles.

### 3. Connexion

Email et mot de passe, puis code de sécurité en six cases visuelles sur une seule saisie native. Les labels restent accessibles, sans redondance visuelle. Collage/autoremplissage, validation au sixième chiffre et absence de boucle de soumission après refus.

Le compagnon ouvre la connexion dans le navigateur système et utilise le même compte. Le changement de compte ou de plateforme ne mélange pas les fichiers. Une session expirée exige une reconnexion ; une panne réseau ne donne aucun accès supplémentaire.

### 4. Projets et compositions

Les onglets représentent les projets. La section Compositions appartient au projet courant, avant Motion : une nouvelle composition ne crée pas d’onglet de projet. Les compositions partagent la médiathèque du projet et peuvent être sélectionnées, renommées, dupliquées ou supprimées sans effacer les sources.

Conserver timeline multipiste, audio des médias, formats paysage/portrait/carré, autosauvegarde, conflits de révision visibles et menu « + » commun aux actions du menu contextuel. La connexion du Studio au MCP ne déclenche pas d’appel payant au modèle.

Le Studio conserve une composition vide après suppression de la dernière ; le MCP refuse actuellement cette suppression. Cette différence reste à harmoniser. La limite existante est de 20 compositions par document.

Le player utilise le moteur officiel Cavalry/WASM ; le serveur calcule les images puis FFmpeg encode le MP4. Les médias et motions peuvent être superposés sur des pistes distinctes. Le MP4 est opaque ; un fond noir opaque n’est pas supprimé automatiquement. Les champs modifiables sont ceux réellement exposés, actuellement textuels.

### 5. Fichiers et synchronisation cloud

Le dossier de copies est distinct de l’installation et isolé par compte et origine. L’organisation principale est Projects → projet → Medias / Renders, avec Renders à la racine pour les sorties sans projet. Les identifiants restent dans les noms pour éviter les collisions.

Le compagnon télécharge les médias/rendus et importe les dépôts supportés dans Medias des projets connus. Les transferts sont reprenables et contrôlés par empreinte. Modifier un média importe une nouvelle version ; les montages conservent leur source originale.

**Changer le dossier cloud télécharge les copies dans la nouvelle racine et conserve les fichiers précédents.** Ce comportement remplace, pour le produit actuel, le déplacement physique de l’ancien compagnon local.

Supprimer une copie locale ne supprime pas le cloud. La corbeille du gestionnaire Cloud est restaurable, masque le fichier de la synchronisation et conserve les références des montages. Pas de purge définitive, synchronisation de suppression dans les deux sens, disque virtuel ou fichiers à la demande. Les détails de conflits, plafonds, renommages et limites sont dans la spécification cloud.

Les ressources Template sont administrées côté serveur. Le nouveau compagnon n’ajoute pas une synchronisation de Template. Les anciens médias restés sur le PC doivent être importés volontairement ; aucune migration silencieuse du disque.

### 6. Hermes et livrables

L’utilisateur connecte son Hermes dans Account → Assistants, avec une clé MCP privée et révocable. Pour créer, modifier et exporter, la connexion doit disposer des droits d’édition. Les autres clés en lecture seule restent limitées ; l’agent ne reçoit pas de droits généraux sur le système de fichiers.

Demandes à supporter :

1. Trouver un template autorisé et présenter les champs exposés utiles.
2. Lire/modifier un projet et ses compositions en respectant les révisions.
3. Produire des variantes indépendantes sans créer de projet ni toucher à la timeline.
4. Regrouper des vidéos terminées dans un ZIP si demandé.
5. Télécharger les fichiers avec l’authentification appropriée et les transmettre via la messagerie de l’Hermes personnel.

Exemple : « Fais dix lower thirds Basic avec ces noms et fonctions, puis envoie-moi un ZIP. » Hermes utilise les vrais identifiants de champs, demande les informations manquantes et vérifie chaque résultat. Une admission en file, un rendu terminé et une livraison sont trois états distincts.

Le service Telegram de l’ancien compagnon n’est pas démarré en mode cloud. L’envoi relève de la gateway personnelle ; il ne peut être annoncé qu’après confirmation. Ne jamais envoyer le token lui-même. [HERMES-MCP.md](#hermes-mcp) décrit les outils et les limites. L’ingestion directe de pièces jointes vidéo et les paramètres non textuels généralisés restent à développer.

### 7. Administration et sécurité

L’administrateur attribue les templates et ressources aux clients. Un compte ne lit ni ne modifie les projets, fichiers, exports ou outils privés d’un autre compte. Le serveur valide chaque opération, indépendamment de la liste d’outils affichée.

Conserver authentification TOTP, révocation, contrôle des origines, limites de taille/quota, chemins bornés, révisions et protection des secrets. Les scènes transmises au navigateur pour le preview ne sont pas confidentielles vis-à-vis de leur utilisateur autorisé. Les garanties et contraintes d’exploitation sont dans [ARCHITECTURE.md](#architecture).

### 8. Critères de recette

| Réf. | Résultat attendu |
| --- | --- |
| AC-01 | Thèmes, headers, formulaires, alertes et focus utilisent le système partagé sans débordement sur les tailles cibles. |
| AC-02 | Une composition reste dans son projet et sa suppression préserve les médias. |
| AC-03 | Un import Studio est disponible dans le player, sur le serveur et dans les copies du bon compte. |
| AC-04 | Un dépôt local autorisé est importé ; une interruption reprend sans fichier partiel publié. |
| AC-05 | Un rendu serveur accepté finit après fermeture de l’onglet, et le compagnon récupère son résultat. |
| AC-06 | Un changement de dossier conserve les anciens fichiers et peuple la nouvelle racine sans écrasement. |
| AC-07 | La corbeille peut être restaurée sans casser les médias déjà référencés par un montage. |
| AC-08 | Hermes lit avec ou sans revision facultative ; une écriture avec une revision périmée est refusée. |
| AC-09 | Dix variantes produisent dix fichiers sans projet supplémentaire ; rejouer la clé ne duplique pas les rendus. |
| AC-10 | Le ZIP contient uniquement les exports autorisés et terminés, avec noms lisibles. |
| AC-11 | La gateway confirme une livraison avant annonce ; une livraison incertaine n’est pas répétée aveuglément. |
| AC-12 | Installation, mise à jour et déconnexion conservent les copies personnelles et respectent les comptes. |

Ces critères sont une recette à exécuter, pas une déclaration de validation complète. La version cloud dispose de tests fournis mais sa recette utilisateur et sa comparaison visuelle restent à faire ; les résultats des anciennes versions locales ne les remplacent pas.

### 9. Livraison et priorités

Les sources cloud et l’installateur 0.2.0-beta.1 sont disponibles pour recette locale ; aucun hébergement public n’est provisionné. Le compagnon cloud a été lancé depuis le build. Les raccourcis de l’ancienne installation ne sont pas remplacés à ce stade documenté. Voir la spécification cloud pour les preuves et l’artefact précis.

Priorités : recette utilisateur imports/synchronisation/rendus/corbeille ; recette MCP et livraison dans l’Hermes personnel ; sauvegardes, restauration, rétention et quotas d’exploitation avant exposition publique ; ensuite pièces jointes entrantes et champs exposés supplémentaires selon besoin.

Ne pas ajouter implicitement de fournisseur cloud payant, de provisionnement VPS, de disque virtuel ou de synchronisation générale du PC. Toute publication distante nécessite une décision et une recette d’infrastructure explicites.

---

<a id="migration-history"></a>

## Architecture cloud unique — 24 septembre 2026

Le serveur et le cloud désignent le même service. Il conserve les projets et les médias, authentifie les utilisateurs et calcule tous les rendus vidéo. CavalryExport Desktop synchronise les fichiers avec un dossier Windows et ouvre le Studio.

Les anciens compagnons locaux, le Node auto-hébergé, le control plane, les connexions WebRTC et leurs installateurs ont été retirés du code. Aucun de ces modes ne peut être activé par configuration. Node.js reste le runtime du serveur, sans rapport avec l'ancien produit « Node ».

### Données conservées

Les documents JSON centraux et leurs révisions restent dans DATA_DIR/projects. Les métadonnées restent dans DATA_DIR/cloud-database, les médias dans DATA_DIR/media et les rendus dans DATA_DIR/exports. Les migrations SQL existantes restent appliquées sans suppression de tables.

Les anciens dossiers utilisateur, sauvegardes, installations et distributions déjà construites ne sont pas effacés. Les projets IndexedDB ne sont plus utilisés par le Studio mais ne sont pas supprimés. Les médias uniquement présents sur un ancien PC ne sont pas automatiquement envoyés au serveur : les importer dans le Studio ou dans le dossier synchronisé d'un projet existant.

Le nom du produit devient CavalryExport Desktop. Les identifiants d'installation, le protocole de connexion et les chemins privés historiques restent stables pour préserver les comptes et l'état de synchronisation.

### Fonctionnement

Le navigateur produit l'aperçu interactif. Les exports acceptés sont exécutés par le serveur et continuent après fermeture du Studio ou de Desktop, tant que le serveur reste disponible. Desktop télécharge les résultats et importe les médias déposés dans les dossiers de projets connus.

La synchronisation conserve ses contrôles de chemin, de compte, de quota et de SHA-256. Changer de dossier ne supprime pas l'ancien. Les copies téléchargées restent lisibles hors ligne ; le Studio nécessite le serveur.

Le serveur utilise un volume persistant local et un seul processus. Aucun stockage S3, déploiement, migration automatique des anciens postes ou suppression de données n'a été effectué. Hermes reste externe et ses données historiques restent intactes.

Voir [ARCHITECTURE.md](#architecture), [CLOUD-SETUP.md](#cloud-setup) et [DESKTOP.md](#desktop).

---

<a id="audit-history"></a>

## Audit et refactoring — 24 septembre 2026

Le projet utilise désormais un seul serveur cloud pour les comptes, projets, médias, MCP et rendus. CavalryExport Desktop synchronise les fichiers et ouvre le Studio. Le produit Node auto-hébergé et l'ancien compagnon local ont été retirés, conformément aux précisions données pendant l'audit.

Point de restauration : commit Git initial `f3bd9b3`. Les changements sont consultables dans le diff, sans commit final ni déploiement. Le bilan Git avant ce rapport est de 198 fichiers concernés, avec 1 187 lignes ajoutées et 11 683 retirées ; les déplacements sont détectés lorsque leur contenu reste suffisamment similaire.

### 1. Fichiers supprimés

79 suppressions détectées par Git, dont certains fichiers remplacés ou fusionnés listés ci-dessous. Suppression des anciens services Desktop natifs/WebRTC, du Node, du control plane, de leurs installateurs et tests spécifiques. L'inventaire exact figure à la fin de ce rapport. Les distributions déjà construites et les fichiers utilisateur ne sont pas supprimés.

### 2. Fichiers fusionnés

- `src/editor/nodeProjectStore.ts` intégré à `src/editor/projectStore.ts` : une seule persistance serveur.
- `src/AssistantConnections.tsx` remplacé par l'utilisation directe de `BotsPanel`.
- `src/editor/studioCommands.ts` supprimé au profit du module partagé existant.
- Les petits utilitaires de médias encore nécessaires rejoignent `server/media-file.mjs` ; les scanners de dossiers locaux sont retirés.

### 3. Fichiers renommés ou déplacés

- Le cœur serveur utile de `server/byoc/` rejoint `server/` : HTTP, base de données, projets, modèle, uploads et migrations SQL. `postgres.mjs` devient `database.mjs`.
- `useLocalMedia.ts` devient `useProjectMedia.ts`.
- `CentralSignIn.tsx` devient `DesktopApproval.tsx`, limité à l'autorisation explicite de Desktop.
- `self-hosted.css` devient `desktop-download.css`, limité au téléchargement.
- Les tests BYOC/self-hosted pertinents deviennent `projects.test.mjs`, `cloud-projects.spec.ts` et `desktop-download.spec.ts`.
- Le produit est nommé CavalryExport Desktop. La commande de développement est `npm run dev:desktop`.

### 4. Dépendances supprimées

`pg` et `node-datachannel` retirés du manifeste et du lockfile. PGlite reste la base serveur ; les dépendances de rendu restent exclusivement côté serveur. Les anciennes dépendances éventuellement encore présentes dans le node_modules local ne sont pas livrées dans Desktop.

### 5. Duplications éliminées

Le client JSON est centralisé dans `src/api.ts`, la vérification d'origine dans `server/http.mjs`, les commandes Studio dans `shared/studioCommands.ts`. Les stores local/Node/cloud concurrents et les démarrages cloud alternatifs sont supprimés.

### 6. Simplifications

Une entrée serveur, un contrat de déploiement cloud, une persistance projet et une application Windows. Les exports demandent un rendu serveur ; Desktop conserve la synchronisation, l'ouverture des dossiers, l'authentification et les mises à jour. Les réglages Hermes produisent directement l'adresse MCP du serveur. Les embranchements de compte central inatteignables sont retirés de l'interface ; les contrôles d'authentification serveur restent en place.

### 7. Code mort retiré

Routage local, présence/signaling WebRTC, service local de fichiers, découverte de dossiers, installation et mise à jour du Node, anciens panneaux Desktop, wrappers, utilitaires inutilisés et styles associés. La seconde passe a notamment retiré `httpsOrigin` et les dernières classes orphelines. Les classes dynamiques de docks restent nécessaires. Le service worker historique ne fait plus de routage et désinscrit les anciennes installations.

### 8. Architecture corrigée

Le navigateur affiche l'aperçu interactif ; le serveur calcule les vidéos finales. Les documents JSON existants et leurs révisions, les métadonnées PGlite et les médias ont des rôles distincts au sein du même serveur. Le dossier Windows contient les copies synchronisées, pas une seconde base de projets. Documentation et prévisualisations de design mises à jour.

### 9. Sécurité

Les anciennes routes de contrôle Node, de présence locale et de jeton de navigateur local ne sont plus exposées. Une demande de connexion Desktop exige toujours un flux Desktop, une adresse de retour loopback autorisée et l'approbation explicite du compte. Les vérifications de session, d'origine, de tenant, de chemins, de révisions, de quota et d'intégrité sont conservées. Des assertions couvrent le rejet des anciennes routes et les origines HTTP. L'audit npm autorisé signale zéro vulnérabilité connue ; cela ne constitue pas une certification de sécurité.

### 10. Éléments volontairement conservés

- Données, sauvegardes, anciennes installations et releases : aucune suppression ni migration implicite.
- Migrations SQL inchangées, y compris les tables historiques, pour préserver les bases existantes.
- Préfixe public `/api/node-login`, paramètres de protocole et chemins privés historiques : compatibilité des versions Desktop déjà installées, sans réactiver le Node.
- Identifiant d'application, protocole et nom technique `Cavalry.exe` : continuité de l'installation et des comptes.
- Bibliothèques officielles Cavalry/WASM, Chromium et FFmpeg serveur : nécessaires au rendu réel.
- Node.js : runtime technique, distinct du produit Node supprimé.
- Données IndexedDB anciennes : conservées mais plus utilisées. Hermes et ses données restent externes ou conservés.
- Répertoires générés/vendor exclus des réécritures ; la revue porte sur le code du projet et ses interfaces.

### 11. Vérifications

- Lint, TypeScript et contrôle du format : réussis.
- Tests serveur : 57/57 réussis, dont isolation des comptes, autorisations MCP, révisions, synchronisation, intégrité et rendu MP4 réel.
- Suite navigateur finale : 72/72 réussis en production et développement, dont imports, exports MP4, synchronisation, projets, autorisation Desktop, mises à jour explicites, thèmes et écrans étroits.
- Build frontend : réussi avec la suite navigateur.
- Audit npm : 0 vulnérabilité connue.
- Analyse syntaxique et imports relatifs de 203 fichiers JS/TS : aucune erreur ni référence cassée.
- Recherche finale des exports nommés et classes CSS : aucun candidat inexpliqué.
- Diff Git : aucune erreur d'espacement.
- Captures des états Desktop et téléchargement inspectées ; thèmes clair/sombre et parcours responsive couverts par les tests UI.
- Paquet Windows final construit en mode répertoire dans build/cloud-2026-09-24T04-53-29-529Z. L'archive app.asar contient seulement le client, ses ressources et les utilitaires de connexion : aucun serveur applicatif, FFmpeg, navigateur de rendu, WebRTC ni node_modules.

### 12. Limites et suites

Le paquet Windows est un build de validation configuré pour localhost:5173. Aucun déploiement, installateur signé, mise à jour des postes existants ni transfert automatique des anciens projets locaux n'a été effectué. Le serveur reste un processus avec volume persistant ; une architecture multi-instance et un stockage objet ne sont pas ajoutés. Les anciens projets exclusivement IndexedDB ou fichiers locaux restent à importer explicitement. La recette sur un vrai serveur distant et un poste utilisateur installé reste distincte des validations locales.



### Inventaire des suppressions Git

<details>
<summary>Afficher les 79 chemins retirés</summary>

```text
SELF-HOSTED.md
deploy/control-plane/Dockerfile
deploy/control-plane/compose.yml
deploy/desktop/Launcher.cs
deploy/desktop/PORTABLE.txt
deploy/desktop/Setup.cs
deploy/local/README.md
deploy/local/bootstrap.yml
deploy/local/compose.yml
deploy/node/Caddyfile
deploy/node/apply-update.sh
deploy/node/compose.yml
deploy/node/install-service.sh
deploy/node/start-node.sh
design/scenes/companion/messaging.tsx
design/scenes/companion/model.tsx
desktop/NativePanel.cs
desktop/bridge.mjs
desktop/native-companion.mjs
desktop/native-installer.nsi
desktop/native-peer.mjs
desktop/portable-cache.nsi
desktop/uninstall.mjs
desktop/working-folder.mjs
desktop/workspace.mjs
scripts/check-desktop-cleanup.mjs
scripts/check-native-panel.ps1
scripts/desktop.mjs
scripts/dev-cloud.mjs
scripts/install-node.mjs
scripts/node-agent.mjs
scripts/package-desktop.mjs
scripts/package-native.mjs
scripts/prepare-secrets.mjs
scripts/release.mjs
scripts/setup-local-node.mjs
scripts/smoke-desktop.mjs
scripts/smoke-portable.mjs
scripts/start-cloud.mjs
scripts/start-local-node.mjs
scripts/verify-update.mjs
server/byoc/central-project-repository.mjs
server/byoc/control-plane.mjs
server/byoc/control-store.mjs
server/byoc/enrollment.mjs
server/byoc/installer.mjs
server/byoc/network.mjs
server/byoc/providers.mjs
server/byoc/releases.mjs
server/byoc/secrets.mjs
server/byoc/template-versions.mjs
server/desktop-browser.mjs
server/desktop-signaling.mjs
server/desktop.mjs
server/local-files.mjs
server/project-folders.mjs
server/template-files.mjs
src/AssistantConnections.tsx
src/CentralSignIn.tsx
src/CompanionUnavailable.tsx
src/DesktopHome.tsx
src/DesktopSessions.tsx
src/LocalWorkspacePanel.tsx
src/SelfHosted.tsx
src/editor/nodeProjectStore.ts
src/editor/studioCommands.ts
src/localCompanion.ts
src/peerTransport.ts
src/remoteCompanion.ts
src/self-hosted.css
src/workspace/HomeConnection.tsx
tests/browser-companion.test.mjs
tests/browser/home-connection.spec.ts
tests/desktop-workspace.test.mjs
tests/desktop.test.mjs
tests/local-files.test.mjs
tests/project-folders.test.mjs
tests/template-files.test.mjs
tests/working-folder.test.mjs
```

</details>

---

<a id="desktop-entrypoint"></a>

## CavalryExport Desktop

The single desktop entrypoint is cloud-main.mjs. Build it with `npm run package:app`.

Desktop signs in to the cloud server and synchronizes files. Video rendering happens exclusively on the server. No local application server, renderer, native WebRTC binding or Hermes runtime is packaged.

See [DESKTOP.md](#desktop) for packaging and upgrade compatibility, and [HERMES-MCP.md](#hermes-mcp) for connecting an existing assistant.

---

<a id="design-notes"></a>

## Notes historiques des maquettes

Les informations spécifiques au projet sont conservées ici. Le canvas Marver a été retiré ; ses instructions génériques et son code de démonstration ne sont plus utilisés. Les chemins de scènes ci-dessous indiquent leur provenance historique.

<a id="canvas-design-history"></a>

### design/DESIGN.md

## Cavalry Export — marque du canvas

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

<a id="design-note-access-note-md"></a>

### design/scenes/access/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-account-note-md"></a>

### design/scenes/account/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-admin-note-md"></a>

### design/scenes/admin/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-batch-brief-md"></a>

### design/scenes/batch/_brief.md

## Batch

- Audience: clients producing repeated motion graphics, especially lower thirds.
- Job: one template + rows of data → separate named videos, never a montage.
- Mode: production page, existing Cavalry design tokens and shared controls.
- Flow: workspace → Batch → template → editable variants → preview → render → download.
- Sources: account-visible templates, manual entry, CSV, pasted spreadsheet cells.
- Layout: setup bar, wide table, preview inspector, separate render results.
- States: no template, import error, disconnected renderer, submitting, rendering, failed, ready.
- Reuse: LivePreview, authenticated direct-template renderer, ZIP, companion downloads.
- Scope: 50 variants / ten minutes per batch; MP4 without alpha; Google OAuth out of scope.
- Verification: user requested to perform tests; automated and visual execution left to them.

### Handoff

TypeScript and targeted lint passed. Tests, production build and visual review not run.
Runnable checks from the repository: `node-runtime/node.exe --test tests/batch-data.test.mjs tests/batch-routes.test.mjs tests/template-renders.test.mjs`.
Render requires a connected Desktop/Node with the updated backend. Existing account authentication,
same-origin checks and account-scoped template/export validation are reused; no schema or dependency changes.
Drafts remain in memory while navigating between Batch and Studio, not after a reload. Accepted jobs run
on the connected machine; keep that machine running. ZIP preserves variant names; direct downloads
retain the existing endpoint's naming behavior. Google sync and transparent exports are not implemented.

<a id="design-note-cavalry-note-md"></a>

### design/scenes/cavalry/_note.md

Écrans actuels, avec composants réels et données fictives. Les formulaires illustrent le parcours sans authentifier personne. L’accueil est affiché dans son mode de stockage navigateur ; la découverte du compagnon est désactivée dans cette démonstration. Le démarrage du compagnon est un état terminal simulé. Aucun fichier n’est créé et aucun rendu n’est lancé depuis ce tableau.

<a id="design-note-companion-note-md"></a>

### design/scenes/companion/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-studio-note-md"></a>

### design/scenes/studio/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-workspace-brief-md"></a>

### design/scenes/workspace/_brief.md

---
title: "Accueil projets"
---
## Accueil projets — reprendre ou retrouver un montage (UNCONFIRMED)

Audience : designer motion, bureau, après connexion. Mode Operate.
Job (à trancher) : soit reprendre le dernier montage, soit scanner la liste.
Périmètre : home remplie seulement. Fichiers, corbeille, batch hors essai.
Référence produit : liste sobre, vert pour l’action, pas de grosses vignettes.
Flux : home → ouvrir un projet → studio. État vide plus tard.
Deux directions sur le canvas : Resume-first et Index-first. Production inchangée.

<a id="design-note-workspace-note-md"></a>

### design/scenes/workspace/_note.md

Écrans de production avec données de démonstration en mémoire. Aucun accès au compte, aux fichiers, au compagnon ni à un modèle. Les actions qui nécessitent le serveur affichent une erreur de prévisualisation ; seules les interactions locales sont fonctionnelles.

<a id="design-note-workspace-b-index-note-md"></a>

### design/scenes/workspace/b-index.note.md

**Index-first.** L’accueil se comporte comme un gestionnaire de fichiers. Reprendre le dernier projet reste un bouton, collé au titre. Pas de tuiles de raccourcis.
