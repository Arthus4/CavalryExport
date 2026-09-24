# Tester Cavalry Cloud sans déploiement

Cette version place les médias et le rendu sur le serveur Cavalry. En recette locale, **le PC joue le rôle du serveur**. En production, ce sera l'hébergement retenu. Aucun compte Google Drive/Dropbox n'est nécessaire.

## Recette isolée

Depuis le dossier contenant `package.json`, utiliser le Node 22 du projet. Arrêter son serveur de développement existant avant la recette : ne pas lancer deux serveurs sur les mêmes ports.

Premier terminal PowerShell :

```powershell
$env:PATH = (Join-Path $PWD 'node-runtime') + ';' + $env:PATH
$env:DATA_DIR = Join-Path $PWD 'data-cloud-recette'
$env:APP_URL = 'http://localhost:5173'
$env:AUTH_COOKIE_SECURE = 'false'
$env:AUTH_OWNER_EMAIL = 'recette@example.test'
npm run dev:cloud
```

Ouvrir `http://localhost:5173`, créer le compte de recette par le parcours existant, importer un template et des médias factices. `data-cloud-recette` est indépendant du dossier `data` existant. Le rendu nécessite Chromium Playwright ; s'il est absent, l'installer explicitement avec `npx playwright install chromium`. FFmpeg est fourni par la dépendance existante.

Deuxième terminal, dans le même projet :

```powershell
$env:PATH = (Join-Path $PWD 'node-runtime') + ';' + $env:PATH
$env:CAVALRY_AUTH_URL = 'http://localhost:5173'
$env:CAVALRY_DESKTOP_DATA_DIR = Join-Path $PWD 'data-cloud-companion-recette'
npm run dev:companion
```

Le compagnon demande la connexion au même compte dans le navigateur. Son profil de recette est séparé de l'application installée. Le dossier de copies locales est proposé dans `Cavalry Export/<identifiant du compte>` du répertoire utilisateur ; il est accessible par **Open folder** et modifiable dans **Settings**. Utiliser un volume NTFS sur Windows : la publication des copies utilise des liens physiques pour éviter d'écraser un fichier concurrent. Éviter un dossier déjà synchronisé par un autre logiciel.

## Parcours de vérification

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

## Vérifications automatisées disponibles

```powershell
npm run typecheck
npm run lint
node --experimental-strip-types --test tests/cloud-sync.test.mjs tests/desktop-cloud-sync.test.mjs
npm run build
```

Les tests ciblés fournis utilisent des dossiers temporaires et des comptes factices. Ils couvrent la reprise, l'isolation des comptes, l'origine des écritures, les empreintes, la préservation des modifications et le rapprochement des fichiers importés. Ils ne constituent pas un test de rendu complet ni de l'installeur. Ils ne sont pas exécutés automatiquement par le compagnon.

## Fabriquer l'EXE après recette

Le paquet doit connaître l'URL de la plateforme cloud. Un EXE destiné aux clients ne doit pas pointer sur le `localhost` du développeur.

```powershell
$env:CAVALRY_AUTH_URL = 'https://studio.votre-domaine.fr'
npm run package:app
```

Sortie prévue : `releases/Cavalry-Setup-0.2.0-beta.1.exe`. Electron et le client de synchronisation sont inclus ; Hermes, Podman, WSL, FFmpeg et le Chromium supplémentaire de rendu ne le sont pas. Les médias privés de la bêta 6 ne sont pas migrés automatiquement.

Une URL `http://localhost:5173` est permise pour un paquet de recette locale uniquement ; le serveur local devra rester démarré. Le paquet n'est pas signé avec la configuration actuelle.

## Hébergement ultérieur

Prévoir un serveur avec volume persistant pour `DATA_DIR`, une origine HTTPS stable, Node 22, Chromium Playwright et FFmpeg. Après construction du frontend, `npm run start:cloud` lance le serveur. Configurer `APP_URL`, `AUTH_OWNER_EMAIL`, `AUTH_COOKIE_SECURE=true` et le domaine du compagnon. Garder le port HTTP interne derrière le proxy HTTPS, avec l'en-tête Host d'origine.

Le stockage utilise un volume serveur et PGlite avec un seul processus. Avant l'ouverture aux clients, dimensionner le volume et le rendu, définir sauvegardes/restauration et rétention des exports, puis valider sur l'hôte retenu. S3 et plusieurs workers sont des évolutions distinctes. Aucun déploiement n'est effectué par ce guide.
