# Email + authentificateur, sans Resend

## Premier accès propriétaire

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

## Clients

Connectez-vous puis ouvrez Accès clients. Saisissez l’email autorisé et créez son lien privé. Transmettez-le vous-même par un canal privé. Le lien expire après 24 heures et devient inutilisable après activation. Aucun email n’est envoyé, l’adresse est un identifiant et sa boîte mail n’est pas vérifiée.

Le client se connecte ensuite avec email + code d’authentificateur. Les templates sont partagés, les sauvegardes locales sont séparées et les exports sont réservés à leur propriétaire.

## Téléphone perdu

Pour un client : cochez Réinitialiser dans Accès clients. Cela invalide immédiatement son ancien secret et ses sessions. Pour le propriétaire : arrêtez l’app et utilisez la commande ci-dessus avec --reset, puis redémarrez.

## Hébergement

HTTPS obligatoire en ligne : APP_URL=https://votre-domaine, AUTH_COOKIE_SECURE=true et NODE_ENV=production. Sauvegardez data/auth en lieu sûr : il contient les comptes chiffrés et la clé de chiffrement. La clé et les données étant sur la même machine, protégez aussi l’accès au serveur. Ne démarrez qu’une instance serveur sur ce répertoire.

Codes TOTP SHA-1, six chiffres, renouvelés toutes les 30 secondes, tolérance ±30 secondes. Un code déjà accepté ne peut pas être réutilisé, même après redémarrage. Cinq essais par compte et par quart d’heure, limitation par adresse réseau. Sessions HttpOnly de huit heures, révoquées au redémarrage.

Les paramètres RESEND_API_KEY, AUTH_FROM et AUTH_ALLOWED_EMAILS ne sont plus utilisés. Les tests de sécurité sont fournis dans tests/totp-auth.test.mjs ; aucun email ni service QR externe n’est utilisé.

## Mot de passe et connexion en trois étapes

Le parcours est désormais email → mot de passe → code d’authentificateur. Le mot de passe est créé pendant l’activation, confirmé et stocké par scrypt avec un sel aléatoire. Les comptes activés avant cet ajout doivent être réinitialisés via un nouveau lien (propriétaire : procédure locale --reset). Aucun mot de passe en clair n’est enregistré.
