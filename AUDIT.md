# Audit et refactoring — 24 septembre 2026

Le projet utilise désormais un seul serveur cloud pour les comptes, projets, médias, MCP et rendus. CavalryExport Desktop synchronise les fichiers et ouvre le Studio. Le produit Node auto-hébergé et l'ancien compagnon local ont été retirés, conformément aux précisions données pendant l'audit.

Point de restauration : commit Git initial `f3bd9b3`. Les changements sont consultables dans le diff, sans commit final ni déploiement. Le bilan Git avant ce rapport est de 198 fichiers concernés, avec 1 187 lignes ajoutées et 11 683 retirées ; les déplacements sont détectés lorsque leur contenu reste suffisamment similaire.

## 1. Fichiers supprimés

79 suppressions détectées par Git, dont certains fichiers remplacés ou fusionnés listés ci-dessous. Suppression des anciens services Desktop natifs/WebRTC, du Node, du control plane, de leurs installateurs et tests spécifiques. L'inventaire exact figure à la fin de ce rapport. Les distributions déjà construites et les fichiers utilisateur ne sont pas supprimés.

## 2. Fichiers fusionnés

- `src/editor/nodeProjectStore.ts` intégré à `src/editor/projectStore.ts` : une seule persistance serveur.
- `src/AssistantConnections.tsx` remplacé par l'utilisation directe de `BotsPanel`.
- `src/editor/studioCommands.ts` supprimé au profit du module partagé existant.
- Les petits utilitaires de médias encore nécessaires rejoignent `server/media-file.mjs` ; les scanners de dossiers locaux sont retirés.

## 3. Fichiers renommés ou déplacés

- Le cœur serveur utile de `server/byoc/` rejoint `server/` : HTTP, base de données, projets, modèle, uploads et migrations SQL. `postgres.mjs` devient `database.mjs`.
- `useLocalMedia.ts` devient `useProjectMedia.ts`.
- `CentralSignIn.tsx` devient `DesktopApproval.tsx`, limité à l'autorisation explicite de Desktop.
- `self-hosted.css` devient `desktop-download.css`, limité au téléchargement.
- Les tests BYOC/self-hosted pertinents deviennent `projects.test.mjs`, `cloud-projects.spec.ts` et `desktop-download.spec.ts`.
- Le produit est nommé CavalryExport Desktop. La commande de développement est `npm run dev:desktop`.

## 4. Dépendances supprimées

`pg` et `node-datachannel` retirés du manifeste et du lockfile. PGlite reste la base serveur ; les dépendances de rendu restent exclusivement côté serveur. Les anciennes dépendances éventuellement encore présentes dans le node_modules local ne sont pas livrées dans Desktop.

## 5. Duplications éliminées

Le client JSON est centralisé dans `src/api.ts`, la vérification d'origine dans `server/http.mjs`, les commandes Studio dans `shared/studioCommands.ts`. Les stores local/Node/cloud concurrents et les démarrages cloud alternatifs sont supprimés.

## 6. Simplifications

Une entrée serveur, un contrat de déploiement cloud, une persistance projet et une application Windows. Les exports demandent un rendu serveur ; Desktop conserve la synchronisation, l'ouverture des dossiers, l'authentification et les mises à jour. Les réglages Hermes produisent directement l'adresse MCP du serveur. Les embranchements de compte central inatteignables sont retirés de l'interface ; les contrôles d'authentification serveur restent en place.

## 7. Code mort retiré

Routage local, présence/signaling WebRTC, service local de fichiers, découverte de dossiers, installation et mise à jour du Node, anciens panneaux Desktop, wrappers, utilitaires inutilisés et styles associés. La seconde passe a notamment retiré `httpsOrigin` et les dernières classes orphelines. Les classes dynamiques de docks restent nécessaires. Le service worker historique ne fait plus de routage et désinscrit les anciennes installations.

## 8. Architecture corrigée

Le navigateur affiche l'aperçu interactif ; le serveur calcule les vidéos finales. Les documents JSON existants et leurs révisions, les métadonnées PGlite et les médias ont des rôles distincts au sein du même serveur. Le dossier Windows contient les copies synchronisées, pas une seconde base de projets. Documentation et prévisualisations de design mises à jour.

## 9. Sécurité

Les anciennes routes de contrôle Node, de présence locale et de jeton de navigateur local ne sont plus exposées. Une demande de connexion Desktop exige toujours un flux Desktop, une adresse de retour loopback autorisée et l'approbation explicite du compte. Les vérifications de session, d'origine, de tenant, de chemins, de révisions, de quota et d'intégrité sont conservées. Des assertions couvrent le rejet des anciennes routes et les origines HTTP. L'audit npm autorisé signale zéro vulnérabilité connue ; cela ne constitue pas une certification de sécurité.

## 10. Éléments volontairement conservés

- Données, sauvegardes, anciennes installations et releases : aucune suppression ni migration implicite.
- Migrations SQL inchangées, y compris les tables historiques, pour préserver les bases existantes.
- Préfixe public `/api/node-login`, paramètres de protocole et chemins privés historiques : compatibilité des versions Desktop déjà installées, sans réactiver le Node.
- Identifiant d'application, protocole et nom technique `Cavalry.exe` : continuité de l'installation et des comptes.
- Bibliothèques officielles Cavalry/WASM, Chromium et FFmpeg serveur : nécessaires au rendu réel.
- Node.js : runtime technique, distinct du produit Node supprimé.
- Données IndexedDB anciennes : conservées mais plus utilisées. Hermes et ses données restent externes ou conservés.
- Répertoires générés/vendor exclus des réécritures ; la revue porte sur le code du projet et ses interfaces.

## 11. Vérifications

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

## 12. Limites et suites

Le paquet Windows est un build de validation configuré pour localhost:5173. Aucun déploiement, installateur signé, mise à jour des postes existants ni transfert automatique des anciens projets locaux n'a été effectué. Le serveur reste un processus avec volume persistant ; une architecture multi-instance et un stockage objet ne sont pas ajoutés. Les anciens projets exclusivement IndexedDB ou fichiers locaux restent à importer explicitement. La recette sur un vrai serveur distant et un poste utilisateur installé reste distincte des validations locales.



## Inventaire des suppressions Git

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
