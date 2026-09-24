> **Mode de compatibilité Node / Self-hosted.** Le parcours produit actuel est cloud : voir [CLOUD-MIGRATION.md](CLOUD-MIGRATION.md). Les procédures ci-dessous concernent uniquement les installations explicitement configurées dans ce mode.

# Connexion centrale des Nodes

> **Application Chromium 1.0.2** : voir [desktop/README.md](desktop/README.md). Le login se fait dans le navigateur habituel ; après confirmation, le Studio hébergé s'ouvre dans l'application et les fichiers restent locaux. Les sections suivantes concernent le Node Docker et les anciens lanceurs.


Le compte, le mot de passe et le TOTP appartiennent à la Webapp centrale. Le Node Windows/Docker ne crée plus de compte local et ne reçoit jamais ces identifiants. Son interface Studio, ses projets, médias et rendus restent servis localement. Cette modification ne déplace pas l'interface du Node sur le serveur central.

## Serveur pas encore lancé

Laisser l'adresse vide : le Node affiche « Waiting for your platform » et ne propose pas de connexion locale de secours. La Webapp hébergée conserve son login existant et son stockage navigateur. Aucun domaine ni déploiement de production n'est créé automatiquement.

Lorsque la plateforme est prête :

1. Déployer la Webapp centrale mise à jour, avec son authentification existante et HTTPS.
2. Activer le compte client sur cette plateforme.
3. Windows : saisir son email central et l'URL de la plateforme dans le lanceur. Pour préconfigurer les prochains installateurs, définir `CAVALRY_AUTH_URL=https://votre-domaine` lors du packaging.
4. Docker local : mettre ce même `CAVALRY_AUTH_URL` et `AUTH_OWNER_EMAIL` dans `deploy/local/.env`, puis recréer le service Node. Le bootstrap initialise uniquement le stockage.
5. Ouvrir le Node : le même onglet redirige automatiquement vers le login de la plateforme.
6. Se connecter avec le compte central : le navigateur revient automatiquement au Studio local. Si la session centrale est déjà active, le retour est immédiat.

Ce parcours automatique concerne le Node accessible en HTTP sur la boucle locale
(version portable et accès Docker local). Pour les Nodes distants dont le retour
n'est pas une adresse loopback, le parcours avec code et confirmation reste disponible.

Le service d'autorisation est intégré au mode Webapp `standalone`. Le Control Plane dédié n'est pas un serveur d'identité ; utiliser l'URL de la Webapp hébergée. Les anciens Nodes enregistrés peuvent activer ce mode avec `CAVALRY_AUTH_URL` ; leur authentification historique reste inchangée tant qu'ils ne sont pas migrés.

Pour le développement uniquement, une origine HTTP `127.0.0.1` ou `localhost` est acceptée. Ne pas renseigner une adresse de production fictive. Les autres origines exigent HTTPS, sans identifiants ni chemin dans l'URL.

## Sécurité et comportement

- Autorisation d'appareil first-party inspirée du device flow ; ce n'est pas un fournisseur OAuth générique.
- Demande valable cinq minutes, secret privé connu du Node uniquement et code de retour à usage unique remis au navigateur. Pour le retour automatique, les deux secrets sont nécessaires : le polling seul ne peut pas récupérer la session. Le retour est limité à une origine loopback HTTP, sans redirection vers un site arbitraire.
- Le code de retour passe dans le fragment de l'URL, est retiré immédiatement et échangé par une requête de même origine avec le cookie HttpOnly du Node. Aucun jeton de session central n'est mis dans l'URL. Les parcours distants historiques conservent leur confirmation explicite.
- L'adresse centrale vient de la configuration locale de confiance, jamais d'un paramètre HTTP utilisateur. Les redirections réseau ne sont pas suivies.
- Le compte retourné par le serveur central doit correspondre au propriétaire du workspace existant. Modifier un email dans le frontend n'accorde aucun accès aux données d'un autre compte.
- Jetons opaques conservés en mémoire seulement et cookie local HttpOnly/SameSite=Strict. Pas de copie du mot de passe/TOTP central.
- Session de huit heures maximum, liée à la session centrale et à la version du compte. Déconnexion/révocation centrale et changement de mot de passe invalidant la session centrale sont répercutés à la prochaine vérification (cache maximal 15 secondes en fonctionnement normal).
- Le Node vérifie l'autorisation avant les accès API, y compris Hermes/MCP. Hors ligne après expiration du cache, l'accès est fermé ; aucune connexion locale de secours. Les projets restent sur disque.
- Redémarrer le serveur central ou le Node demande une nouvelle autorisation. Les bots locaux restent stockés ; leur utilisation nécessite à nouveau une autorisation centrale active du propriétaire.
- Le profil et les préférences sont lus depuis la plateforme. Leur modification et la sécurité du compte s'effectuent sur la plateforme via le lien proposé dans Account.
- Aucun projet, média, rendu ou historique Hermes n'est envoyé par cette autorisation.

## Mise à niveau

Les anciens fichiers d'authentification locale sont conservés pour éviter une destruction de données, mais ne servent plus à se connecter au Node desktop. L'email propriétaire et les identifiants de projet restent inchangés. Aucun déplacement automatique de fichiers.

La construction d'un nouvel installateur sans URL configurée produit volontairement un Node en attente de la plateforme. Ne pas distribuer l'ancien installateur pour tester le nouveau parcours.
