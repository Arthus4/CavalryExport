# Cavalry Export — version cloud

Décision du 23 septembre 2026, version **0.2.0-beta.1**. Aucun hébergement n'est provisionné. L'EXE cloud a été construit puis lancé depuis `build/cloud-2026-09-23T17-54-00-081Z/out/win-unpacked/Cavalry.exe`, à la demande de l'utilisateur. La bêta 6 installée reste inchangée ; le nouvel installeur est disponible dans `releases`.

## Architecture retenue

- Cavalry héberge les médias et réalise les rendus sur son serveur. Drive et Dropbox ne sont pas intégrés dans cette version.
- Le navigateur édite les projets, lit les médias et produit l'aperçu. Un rendu accepté continue après fermeture de l'onglet, tant que le serveur fonctionne.
- Le compagnon synchronise médias et rendus dans un dossier local réel, disponible hors ligne après téléchargement.
- L'utilisateur connecte son propre Hermes par MCP. Cavalry n'installe et ne gère plus son runtime, modèle, dashboard ou messageries.

## Sources et responsabilités

| Partie | Implémentation |
| --- | --- |
| Serveur cloud | `server/index.mjs`, `CAVALRY_MODE=cloud`. Réutilise les routes de projets, médias, rendus et MCP authentifiées. |
| Documents | `server/account-projects.mjs`. JSON centraux conservés, même dépôt et mêmes révisions pour les deux familles de routes de projets. |
| Métadonnées | PGlite dans `DATA_DIR/cloud-database`, migrations SQL existantes. |
| Médias/rendus | Volume privé du serveur, `DATA_DIR/media` et `DATA_DIR/exports`. Lecture authentifiée avec Range, contrôle par compte/projet. |
| Synchronisation | `server/cloud-sync.mjs`, `desktop/cloud-sync.mjs`. Manifeste du compte, transferts reprenables et SHA-256. |
| Compagnon | `desktop/cloud-main.mjs`, `src/CloudDesktopHome.tsx`. Connexion système, dossier, pause/reprise, progression, activité, mises à jour. |
| Paquet Windows | `scripts/package-cloud.mjs`, `desktop/cloud-installer.nsh`. Electron et client de synchronisation, sans Hermes, conteneurs, FFmpeg ou Chromium de rendu supplémentaire. |
| Hermes | `src/HermesSetup.tsx`, `src/BotsPanel.tsx`. Configuration MCP de la plateforme, clés révocables et permissions existantes. |

Le stockage est un **volume persistant serveur**, pas encore S3. Un seul processus possède ce volume : les verrous de documents, sessions d'upload et file de rendu sont locaux. Plusieurs réplicas demanderont un stockage partagé, des transactions et une file de travaux distribuée.

## Parcours

1. Se connecter au Studio et créer un projet.
2. Importer dans le Studio, ou déposer des médias dans le sous-dossier Medias du projet depuis le compagnon.
3. Les médias cloud sont téléchargés ; les dépôts locaux sont importés dans le projet.
4. Lancer le rendu dans le Studio ou Hermes. Le serveur travaille ; le compagnon récupère le résultat.
5. Copier la configuration MCP du compte Cavalry dans son Hermes personnel.

```text
%USERPROFILE%/Cavalry Export/<identifiant du compte>/
  Projects/<nom du projet> - <identifiant court>/
    Medias/<nom du média> - <identifiant court>.<extension>
    Renders/<nom du rendu> - <identifiant court>.mp4
  Renders/<rendus sans projet>.mp4
```

Dossier et index privé sont distincts par compte et origine de plateforme. Changer de dossier télécharge les copies cloud dans la nouvelle racine et conserve les fichiers précédents. Les accès sont fondés sur les identifiants complets et le compte, jamais sur le nom visible.

## Garanties et limites initiales

- Réconciliation toutes les 15 secondes, pause et rafraîchissement manuel. Transferts en flux, uploads de 4 Mio ; empreintes locales mises en cache selon les métadonnées.
- Reprise des transferts interrompus par identifiant et offset. Vérification d'intégrité avant publication ; temporaires conservés hors du dossier public.
- Modifier un média local importe une nouvelle version : les montages gardent leur média original. La copie modifiée est conservée puis réconciliée avec le nom canonique de sa nouvelle version.
- Un fichier apparu pendant le téléchargement n'est pas écrasé. Publication atomique par lien physique sur le volume de destination (NTFS sur Windows). Refus des chemins sortants, liens/jonctions et noms Windows dangereux.
- Supprimer une copie locale la laisse dans le cloud et ne la retélécharge pas dans cette même racine. Une nouvelle racine la récupère. Supprimer un projet cloud ne purge pas les copies locales.
- Seuls les médias supportés directement dans les Medias des projets connus sont importés. Pas de fichiers arbitraires, sous-dossiers libres, projets créés depuis Explorer ou synchronisation de Template.
- Renommer un projet dans le Studio réconcilie les chemins. Renommer/déplacer des fichiers dans Explorer peut créer un nouvel import, pas un renommage cloud. Les dossiers vides historiques restent présents.
- La carte Cloud de l'accueil ouvre le gestionnaire : recherche, filtre par projet, ajout d'images/vidéos/audio, téléchargement et mise à la corbeille avec restauration. La corbeille est conservée côté serveur et isolée par compte. Elle masque les fichiers du manifeste de synchronisation sans casser les références des montages ; les octets restent comptés dans le stockage. Les copies locales conservées ne sont pas réimportées automatiquement.
- Pas de purge définitive, suppression bidirectionnelle, fichiers à la demande ou édition hors ligne du Studio. Les copies téléchargées restent lisibles hors ligne ; le Studio nécessite le serveur.
- Limites : 250 Mo par média, 200 sources par projet, 1 000 médias et 10 Go par compte. L'historique des sessions d'upload est borné à 1 000, sans nettoyage automatique. Le compagnon récupère les rendus jusqu'à 2 Go par fichier ; leur stockage serveur nécessite une politique de rétention avant ouverture publique.
- Une déconnexion ou désinstallation du compagnon conserve les fichiers et les anciennes données Hermes.
- La clé MCP n'atteste pas la santé globale de l'agent. Hermes garde ses fonctionnalités dans son installation propre ; sa messagerie y est configurée. Le service Telegram de l'ancien runtime local n'est pas démarré en mode cloud.

## Migration de la bêta 6

Le lancement habituel (`npm run dev`, `npm start`, `Demarrer.cmd`) utilise désormais le mode cloud par défaut. `npm run dev:cloud` / `npm run start:cloud` permettent de le forcer si un ancien environnement indique encore `CAVALRY_MODE=standalone`. Les modes historiques restent disponibles par configuration explicite pour récupérer les données ; `npm run package:app` construit le compagnon cloud.

Les documents centraux JSON restent utilisables avec le même DATA_DIR. Les médias uniquement présents sur l'ancien PC ne sont pas déjà dans le cloud : les importer volontairement ou les copier dans le nouveau Medias du projet. Aucun scan global du disque ni déplacement automatique.

Les anciennes instances Hermes/Podman ne sont ni arrêtées ni supprimées. L'installeur cloud retire uniquement la reprise automatique CavalrySetup et remplace le programme. Les clés MCP historiques restent révocables depuis le compte ; changer de serveur exige une nouvelle configuration de l'agent.

## Validation et livraison

Installeur Windows cloud construit : `releases/Cavalry-Setup-0.2.0-beta.1.exe`, 100 209 495 octets, relié à `http://localhost:5173` pour cette recette locale. Paquet vérifié : 19 entrées dans l'archive applicative, aucun `node_modules` embarqué. Compagnon lancé ; présence d'une fenêtre « Cavalry Export » confirmée. Aucun déploiement ni transfert de fichier déclenché par l'agent. Les tests ciblés `tests/cloud-sync.test.mjs` et `tests/desktop-cloud-sync.test.mjs` restent fournis pour exécution par l'utilisateur sur des données temporaires.

Vérifications effectuées : TypeScript (`tsc --noEmit`), lint des fichiers modifiés et syntaxe Node des nouveaux modules. Aucun test fonctionnel exécuté ; aucune comparaison visuelle effectuée.

Correctif du lancement local : le serveur de développement actif utilise maintenant `cloud`, confirmé par `/api/platform` et `/api/deployment` via le port 5173 (`renderLocation=server`, `projectStorage=node`). Le Studio redétecte le mode lorsqu'il reprend le focus, sans rechargement volontaire de l'onglet. L'import de médias par l'utilisateur reste à vérifier ; aucun transfert réel n'a été déclenché par l'agent.

Voir [CLOUD-SETUP.md](CLOUD-SETUP.md) pour la recette et le packaging. Les raccourcis de la bêta précédente restent inchangés jusqu'à installation du nouveau paquet. Ce paquet de recette locale ne constitue pas une validation de production ou un audit de sécurité.
