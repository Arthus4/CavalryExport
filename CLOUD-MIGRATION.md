# Architecture cloud unique — 24 septembre 2026

Le serveur et le cloud désignent le même service. Il conserve les projets et les médias, authentifie les utilisateurs et calcule tous les rendus vidéo. CavalryExport Desktop synchronise les fichiers avec un dossier Windows et ouvre le Studio.

Les anciens compagnons locaux, le Node auto-hébergé, le control plane, les connexions WebRTC et leurs installateurs ont été retirés du code. Aucun de ces modes ne peut être activé par configuration. Node.js reste le runtime du serveur, sans rapport avec l'ancien produit « Node ».

## Données conservées

Les documents JSON centraux et leurs révisions restent dans DATA_DIR/projects. Les métadonnées restent dans DATA_DIR/cloud-database, les médias dans DATA_DIR/media et les rendus dans DATA_DIR/exports. Les migrations SQL existantes restent appliquées sans suppression de tables.

Les anciens dossiers utilisateur, sauvegardes, installations et distributions déjà construites ne sont pas effacés. Les projets IndexedDB ne sont plus utilisés par le Studio mais ne sont pas supprimés. Les médias uniquement présents sur un ancien PC ne sont pas automatiquement envoyés au serveur : les importer dans le Studio ou dans le dossier synchronisé d'un projet existant.

Le nom du produit devient CavalryExport Desktop. Les identifiants d'installation, le protocole de connexion et les chemins privés historiques restent stables pour préserver les comptes et l'état de synchronisation.

## Fonctionnement

Le navigateur produit l'aperçu interactif. Les exports acceptés sont exécutés par le serveur et continuent après fermeture du Studio ou de Desktop, tant que le serveur reste disponible. Desktop télécharge les résultats et importe les médias déposés dans les dossiers de projets connus.

La synchronisation conserve ses contrôles de chemin, de compte, de quota et de SHA-256. Changer de dossier ne supprime pas l'ancien. Les copies téléchargées restent lisibles hors ligne ; le Studio nécessite le serveur.

Le serveur utilise un volume persistant local et un seul processus. Aucun stockage S3, déploiement, migration automatique des anciens postes ou suppression de données n'a été effectué. Hermes reste externe et ses données historiques restent intactes.

Voir [ARCHITECTURE.md](ARCHITECTURE.md), [CLOUD-SETUP.md](CLOUD-SETUP.md) et [DESKTOP.md](DESKTOP.md).
