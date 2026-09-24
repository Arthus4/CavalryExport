> **Mode de compatibilité Node / Self-hosted.** Le parcours produit actuel est cloud : voir [CLOUD-MIGRATION.md](CLOUD-MIGRATION.md). Les procédures ci-dessous concernent uniquement les installations explicitement configurées dans ce mode.


> Évolution du 22 septembre 2026 : Windows et Docker/Linux locaux deviennent les choix principaux dans Account → Self-hosted. Ils fonctionnent sans Control Plane. Voir [DESKTOP.md](DESKTOP.md) et [deploy/local/README.md](deploy/local/README.md). Les instructions ci-dessous concernant enrollment/provisioning/signatures s'appliquent aux Nodes enregistrés avancés.

# Cavalry — Studio hébergé et option Self-hosted

État de l'implémentation : 22 septembre 2026. Lire aussi `SELF-HOSTED.md` et `ARCHITECTURE.md`.

## Choix produit

**Self-hosted est une option.** Aucune obligation de louer un VPS ou d'installer Hermes pour utiliser le Studio hébergé.

| Mode | Interface | Projets et fichiers de travail | Rendu |
| --- | --- | --- | --- |
| Studio hébergé, défaut `standalone` | Serveur de la plateforme | IndexedDB du navigateur, par compte | Moteur Web serveur existant, sur demande explicite |
| Option Self-hosted, `node` | Serveur appartenant au client | PostgreSQL et volume privé de ce Node | Même moteur Web, sur ce Node |
| Control Plane dédié | Serveur de la plateforme | Annuaire et métadonnées seulement | Aucun renderer chargé |

« Local » dans le Studio hébergé signifie stockage du navigateur sur l'ordinateur de l'utilisateur. Ce n'est ni une synchronisation de dossiers système ni une sauvegarde distante. Effacer les données du navigateur efface cette copie. Les originaux sur disque ne sont pas modifiés.

L'export MP4 hébergé existant envoie explicitement les médias sélectionnés au renderer hébergé. « Synchronize for Hermes » publie explicitement une copie de séquence. L'interface l'indique ; aucune de ces opérations n'est déclenchée en ouvrant Self-hosted. Un rendu entièrement local au navigateur n'est pas implémenté.

La nouvelle version supprime l'ancienne purge automatique `studio-reset-20260913`. Elle ne convertit ni ne transfère les bases IndexedDB. Les deux origines web sont indépendantes. Le téléchargement JSON historique n'embarque pas les médias et n'est pas un importateur portable complet ; le transfert global des projets entre origines reste à réaliser. Les migrations nécessaires au stockage Node sont SQL et additives.

## Architecture minimale et réutilisation

```text
Plateforme
  Studio hébergé (optionnel)
  Comptes / clients / annuaire projets / nodes / publications signées
                         ▲
                 HTTPS sortant uniquement
                         │
Serveur du client        │
  Proxy HTTPS → Studio + API + MCP + Web Renderer
                        │
                 PostgreSQL + stockage privé
                        ▲
  Updater → vérification et téléchargement des publications
  Application d'une version : commande locale de l'administrateur
```

Le moteur Web et FFmpeg restent dans le service Node existant : aucun nouveau broker, microservice renderer ou Cavalry Desktop. Les images applicatives regroupent Studio/API/MCP/moteur ; leurs versions logiques figurent dans le manifeste.

`shared/studioCommands.ts` contient les commandes communes, réexportées au chemin frontend historique. Studio enregistre le modèle Project et Hermes lit/modifie ce même document via `list_projects`, `read_project`, `edit_project`, `render_project`. Chaque écriture exige la révision précédente ; un conflit renvoie 409 au lieu d'écraser une modification. Le Studio ouvert recharge une révision distante lorsqu'il n'a pas de changement local en attente.

Les outils MCP existants, équipes, messages et snapshots d'export sont conservés. Sur Node, les outils Project permettent de travailler sans navigateur ouvert. Dans le Studio hébergé, l'ancien montage interactif nécessite toujours le navigateur ; l'export offline utilise la copie explicitement synchronisée.

L'annuaire central contient seulement des noms et associations à des serveurs. Ajouter un nom à cet annuaire ne crée pas un montage sur un Node et ne lit pas son contenu.

## Activer l'option sans remplacer le Studio hébergé

Configurer l'environnement du serveur existant :

```dotenv
CAVALRY_MODE=standalone
SELF_HOSTED_ENABLED=true
CONTROL_PLANE_URL=https://studio.votre-domaine.fr
UPDATE_PUBLIC_KEY_FILE=/chemin/prive/signing.pub
AUTH_OWNER_EMAIL=proprietaire@votre-domaine.fr
```

Seule la **clé publique** de publication est installée sur le serveur central. Le menu Paramètres → My account → **Self-hosted** donne accès à l'annuaire et à l'ajout de serveurs. Sans activation, le menu présente l'option et le Studio continue normalement.

Pour séparer le Control Plane : utiliser `deploy/control-plane/compose.yml` et son Dockerfile, définir `CONTROL_PLANE_URL`, `AUTH_OWNER_EMAIL` et `UPDATE_PUBLIC_KEY_FILE`, puis placer un reverse proxy HTTPS devant le port local 3001. Cette image n'installe ni Chromium ni FFmpeg et ne conserve pas le moteur WASM. Un seul processus écrit le registre central.

Le bootstrap du propriétaire réutilise `scripts/setup-owner.mjs` avec le même `DATA_DIR`, `AUTH_OWNER_EMAIL` et `APP_URL` que le serveur. Lancer ce script localement, conserver son lien privé, puis redémarrer le service pour recharger les comptes. En Control Plane natif, définir explicitement `DATA_DIR=data/control`.

## Publier une version

1. Construire et publier l'image Node depuis le Dockerfile existant.
2. Récupérer les vrais digests SHA-256 de Node, PostgreSQL et Caddy. Aucun tag flottant n'est accepté dans un manifeste.
3. Générer les clés sur une machine de publication hors du Control Plane :

```sh
node scripts/release.mjs keygen /stockage-hors-ligne/signing
```

4. Préparer un manifeste JSON avec :
   - `schema: 1`, `sequence` entier strictement croissant, `version` SemVer ;
   - `issuedAt`, `expiresAt` en millisecondes Unix, validité maximale de 90 jours ;
   - `components.node`, `postgres`, `proxy` : chacun `{image: "registre/image@sha256:EMPREINTE_REELLE", version: "..."}` ;
   - `components.engine` et `components.mcp` : versions logiques ;
   - `templates` : `[{id: "famille", version: "1.0.0", file: "package.json"}]`, ou `[]`.

Chaque package template est `{schema: 1, template: <corps d'import Cavalry existant>}` : nom, filename, source base64, duration, inputs exposés et assets autorisés. Le script calcule taille et SHA-256 ; il ne décompresse pas d'archive.

5. Signer :

```sh
SIGNING_KEY_FILE=/stockage-hors-ligne/signing/signing.key \
SIGNING_PASSPHRASE_FILE=/stockage-hors-ligne/signing/signing.passphrase \
node scripts/release.mjs sign manifest.json publication.json
```

6. Dans Self-hosted → Clients & releases, sélectionner le client actif et importer la publication signée.

La clé privée est chiffrée ; conserver sa passphrase séparément et hors du serveur central. La première clé publique doit être vérifiée par un canal de confiance. Sa rotation exige une intervention locale, pas une substitution silencieuse par HTTP.

Les versions de releases et de templates sont immuables. Une nouvelle version crée un nouvel identifiant ; les anciens montages continuent de référencer leur ancienne version et leurs textes personnalisés. Les volumes médias, projets et conversations ne font jamais partie d'un package.

## Workflow client complet

**Créer client → Ajouter serveur → compte cloud ou VPS personnel → provisionner → installer Cavalry Node → Webapp locale → Renderer prêt.**

1. Le propriétaire crée une invitation client dans Self-hosted. L'activation et le TOTP réutilisent l'authentification existante. Publier une release pour ce compte après activation.
2. Le client ouvre Paramètres → My account → Self-hosted → Add a server et indique le domaine HTTPS du futur Node.
3. Il choisit :
   - **Hetzner Cloud** : charger les offres avec un token temporaire read/write d'un projet dédié, choisir type/région, fournir les IDs de ses propres clés SSH, confirmer la facturation directe et créer le VPS.
   - **My Linux server** : utiliser un VPS existant, chez n'importe quel fournisseur, sans donner d'accès SSH à la plateforme.
   - **Manual Docker installation** : installer directement sur un Linux disposant de Docker et du plugin Compose.
4. Pour Hetzner, cloud-init installe Docker et la stack. Aucun token cloud n'est écrit dans le registre, les images ou le cloud-init. Aucun compte de facturation intermédiaire. En cas de timeout, vérifier le compte hébergeur avant toute nouvelle création ; aucune répétition automatique de l'achat.
5. En installation manuelle, télécharger le fichier privé d'enrollment, suivre la commande affichée et exécuter `sh start-node.sh` depuis le dossier créé. Le domaine doit pointer sur le serveur et les ports 80/443 doivent être accessibles pour HTTPS.
6. Ouvrir localement le lien `owner-activation.txt`, activer le compte du Node, puis retirer ce lien après usage. Les comptes du Node sont indépendants du compte central : aucun SSO ni accès administrateur distant implicite.
7. Le Node s'enregistre par HTTPS avec un jeton valable une heure, utilisé une fois. Ensuite, il signe ses requêtes avec sa propre clé Ed25519.
8. L'updater récupère les templates de la version installée ; le Node les charge dans la minute suivant leur disponibilité. Le Studio devient accessible directement sur son domaine. Créer les montages et importer les médias sur ce Node.
9. Pour connecter un Hermes existant, créer un token dans Account → Assistants et copier l'URL MCP et le bearer dans sa configuration. Cavalry ne déploie pas Hermes sur le Node.
10. Vérifier `tools/list`, puis `read_project`, `edit_project`, `render_project` et `export_status` avec un projet de test. Un état serveur « ready » reflète la disponibilité de l'API.

L'installation Linux/systemd peut activer la reconstruction des secrets en mémoire à chaque reboot avec `sudo sh install-service.sh`. C'est activé par cloud-init Hetzner. Le script refuse d'écraser un service système existant. Sans systemd, relancer `start-node.sh` à chaque démarrage via l'init local.

Ne réexécuter jamais l'installateur sur des données existantes ; il refuse de remplacer une installation. Un déploiement Node par serveur est prévu par le nom Compose et le chemin tmpfs fournis.

## Mises à jour et sauvegardes

L'updater vérifie toutes les cinq minutes le Control Plane par HTTPS sortant : signature Ed25519, origine publique, expiration, séquence et SHA-256 des packages. Il dépose une release dans `updates/`, sans accès au socket Docker ou aux médias.

Pour appliquer localement une release :

```sh
cd /opt/cavalry-node
sudo sh apply-update.sh
```

Le script revérifie la signature et les packages, refuse une séquence ancienne, sauvegarde PostgreSQL et démarre les images identifiées par digest. Un échec de démarrage restaure les références d'images précédentes ; il ne prétend pas annuler une migration SQL destructive. Les migrations actuelles sont additives. Un changement d'image PostgreSQL exige une maintenance séparée et est refusé par ce script.

Terminer les rendus avant maintenance. Un encodage interrompu est marqué failed au redémarrage, jamais complete. Sauvegarder PostgreSQL **et** `data/`, `secrets/`, `release.env` et les volumes proxy. `pg_dump` seul ne sauvegarde pas les médias. Conserver séparément les clés de déchiffrement, et tester la restauration.

Les secrets persistants sont chiffrés AES-256-GCM ; le script local prépare des fichiers restreints dans `/dev/shm` pour Docker. La clé maîtresse appartient au propriétaire du serveur : cela protège les fichiers de secrets isolés, pas une compromission root complète. Le modèle et la messagerie éventuels restent sous la responsabilité de l'installation Hermes personnelle.

Révoquer un Node coupe les appels au Control Plane. Cela ne détruit ni son VPS, ni ses données, ni ses comptes locaux.

## Limites et extension

- Premier adaptateur de création : Hetzner, x86, Ubuntu 24.04, token de projet. Révoquer ce token après l'installation.
- OVHcloud et DigitalOcean : enregistrement/install manuelle disponibles, provisioning API non implémenté. Le registre `providers.mjs` l'annonce explicitement. Ajouter un adaptateur à partir de l'API officielle ; OAuth uniquement si adapté au fournisseur.
- Single writer par serveur ; pas de déploiement multi-réplicas ni haute disponibilité inventée.
- Node : 200 projets/compte, 200 clips stockés/projet ; renderer existant limité à 50 clips et 10 minutes/export ; 3 exports admis simultanément ; médias 250 Mo/fichier, 1 000 fichiers et 10 Go/compte. Les formats restent soumis aux codecs du navigateur et de FFmpeg.
- Les quotas ne remplacent pas une limite disque et une rétention des exports au niveau du serveur.
- Les sauvegardes des projets locaux, leur import entre origines et la migration des comptes entre installations ne sont pas automatisés.
- Une recette réelle provider/Linux, HTTPS, restauration et mises à jour doit être effectuée avant exposition publique. Les anciens essais locaux ne constituent pas cette validation.

## Sources officielles

- [Hetzner Cloud API](https://docs.hetzner.cloud/reference/cloud)
- [DigitalOcean OAuth](https://docs.digitalocean.com/reference/api/oauth/)
- [OVHcloud API](https://api.ovh.com/)
- [Hermes MCP](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/features/mcp.md)

La plateforme ne facture pas les VPS. Le logiciel n'impose ni commission ni service cloud payant central. Les ressources d'hébergement et les éventuels modèles payants restent facturés directement par leurs fournisseurs.
