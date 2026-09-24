# Cavalry Export — cahier des charges

Référence consolidée le 24 septembre 2026 pour les sources **0.2.0-beta.1**. Ce document définit le produit et les critères de recette. Le contrat détaillé de synchronisation, les plafonds et l’état de livraison sont centralisés dans [CLOUD-MIGRATION.md](CLOUD-MIGRATION.md) ; les commandes dans [CLOUD-SETUP.md](CLOUD-SETUP.md).

## 1. Produit et responsabilités

Cavalry Export permet de personnaliser des motions Cavalry, organiser des projets et compositions, et produire des vidéos depuis le Studio ou un assistant Hermes personnel.

| Partie | Responsabilité actuelle |
| --- | --- |
| Plateforme Cavalry | Comptes, documents, templates autorisés, stockage des médias, corbeille et rendu serveur. |
| Studio web | Édition, bibliothèque, preview, données exposées et demandes d’export. |
| Compagnon Windows cloud | Synchroniser des copies locales et importer les dépôts autorisés, avec pause/reprise et suivi. |
| Hermes personnel | Comprendre la demande et appeler le MCP du compte. Son modèle et ses messageries sont configurés par l’utilisateur. |
| Administration | Gérer clients, templates, ressources attribuées et accès. |

Le serveur doit fonctionner pour le Studio et les rendus. Un rendu accepté continue après fermeture de l’onglet. Les fichiers déjà téléchargés restent lisibles hors ligne. Le compagnon n’est plus un moteur de rendu local ni un installateur Hermes. Drive et Dropbox ne sont pas intégrés.

## 2. Identité et cohérence UI

Nom unique : **Cavalry Export**. Interface sobre, gris neutres, accent vert de référence, thèmes clair et sombre cohérents entre site et compagnon. Les valeurs exactes, rayons, espacements, hauteurs et états sont définis une seule fois dans [DESIGN.md](DESIGN.md) et les tokens partagés.

- Symbole commun, position stable en haut à gauche ; symbole seul dans le player et le compagnon.
- Logotype sur le site, Export léger et écart réduit. Headers et marges cohérents entre pages.
- Contrôles et layouts mutualisés ; valeurs rondes et échelle régulière, pas de surcharges CSS concurrentes.
- Settings identifiable par la roue ; réglages du compagnon intégrés à sa fenêtre.
- Alertes globales en bas au centre, au-dessus du contenu, sans déplacement du formulaire.
- Progression circulaire et états réels ; aucune progression ou confirmation inventée.
- États vide, chargement, erreur, succès, focus et disabled prévus. Cibles tactiles accessibles, clavier et mouvement réduit pris en compte.

Le canvas Marver réutilise les composants et styles de production avec des données fictives. Il sert à comparer les écrans, pas à authentifier des comptes ou déclencher des opérations réelles.

## 3. Connexion

Email et mot de passe, puis code de sécurité en six cases visuelles sur une seule saisie native. Les labels restent accessibles, sans redondance visuelle. Collage/autoremplissage, validation au sixième chiffre et absence de boucle de soumission après refus.

Le compagnon ouvre la connexion dans le navigateur système et utilise le même compte. Le changement de compte ou de plateforme ne mélange pas les fichiers. Une session expirée exige une reconnexion ; une panne réseau ne donne aucun accès supplémentaire.

## 4. Projets et compositions

Les onglets représentent les projets. La section Compositions appartient au projet courant, avant Motion : une nouvelle composition ne crée pas d’onglet de projet. Les compositions partagent la médiathèque du projet et peuvent être sélectionnées, renommées, dupliquées ou supprimées sans effacer les sources.

Conserver timeline multipiste, audio des médias, formats paysage/portrait/carré, autosauvegarde, conflits de révision visibles et menu « + » commun aux actions du menu contextuel. La connexion du Studio au MCP ne déclenche pas d’appel payant au modèle.

Le Studio conserve une composition vide après suppression de la dernière ; le MCP refuse actuellement cette suppression. Cette différence reste à harmoniser. La limite existante est de 20 compositions par document.

Le player utilise le moteur officiel Cavalry/WASM ; le serveur calcule les images puis FFmpeg encode le MP4. Les médias et motions peuvent être superposés sur des pistes distinctes. Le MP4 est opaque ; un fond noir opaque n’est pas supprimé automatiquement. Les champs modifiables sont ceux réellement exposés, actuellement textuels.

## 5. Fichiers et synchronisation cloud

Le dossier de copies est distinct de l’installation et isolé par compte et origine. L’organisation principale est Projects → projet → Medias / Renders, avec Renders à la racine pour les sorties sans projet. Les identifiants restent dans les noms pour éviter les collisions.

Le compagnon télécharge les médias/rendus et importe les dépôts supportés dans Medias des projets connus. Les transferts sont reprenables et contrôlés par empreinte. Modifier un média importe une nouvelle version ; les montages conservent leur source originale.

**Changer le dossier cloud télécharge les copies dans la nouvelle racine et conserve les fichiers précédents.** Ce comportement remplace, pour le produit actuel, le déplacement physique de l’ancien compagnon local.

Supprimer une copie locale ne supprime pas le cloud. La corbeille du gestionnaire Cloud est restaurable, masque le fichier de la synchronisation et conserve les références des montages. Pas de purge définitive, synchronisation de suppression dans les deux sens, disque virtuel ou fichiers à la demande. Les détails de conflits, plafonds, renommages et limites sont dans la spécification cloud.

Les ressources Template sont administrées côté serveur. Le nouveau compagnon n’ajoute pas une synchronisation de Template. Les anciens médias restés sur le PC doivent être importés volontairement ; aucune migration silencieuse du disque.

## 6. Hermes et livrables

L’utilisateur connecte son Hermes dans Account → Assistants, avec une clé MCP privée et révocable. Pour créer, modifier et exporter, la connexion doit disposer des droits d’édition. Les autres clés en lecture seule restent limitées ; l’agent ne reçoit pas de droits généraux sur le système de fichiers.

Demandes à supporter :

1. Trouver un template autorisé et présenter les champs exposés utiles.
2. Lire/modifier un projet et ses compositions en respectant les révisions.
3. Produire des variantes indépendantes sans créer de projet ni toucher à la timeline.
4. Regrouper des vidéos terminées dans un ZIP si demandé.
5. Télécharger les fichiers avec l’authentification appropriée et les transmettre via la messagerie de l’Hermes personnel.

Exemple : « Fais dix lower thirds Basic avec ces noms et fonctions, puis envoie-moi un ZIP. » Hermes utilise les vrais identifiants de champs, demande les informations manquantes et vérifie chaque résultat. Une admission en file, un rendu terminé et une livraison sont trois états distincts.

Le service Telegram de l’ancien compagnon n’est pas démarré en mode cloud. L’envoi relève de la gateway personnelle ; il ne peut être annoncé qu’après confirmation. Ne jamais envoyer le token lui-même. [HERMES-MCP.md](HERMES-MCP.md) décrit les outils et les limites. L’ingestion directe de pièces jointes vidéo et les paramètres non textuels généralisés restent à développer.

## 7. Administration et sécurité

L’administrateur attribue les templates et ressources aux clients. Un compte ne lit ni ne modifie les projets, fichiers, exports ou outils privés d’un autre compte. Le serveur valide chaque opération, indépendamment de la liste d’outils affichée.

Conserver authentification TOTP, révocation, contrôle des origines, limites de taille/quota, chemins bornés, révisions et protection des secrets. Les scènes transmises au navigateur pour le preview ne sont pas confidentielles vis-à-vis de leur utilisateur autorisé. Les garanties et contraintes d’exploitation sont dans [ARCHITECTURE.md](ARCHITECTURE.md).

## 8. Critères de recette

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

## 9. Livraison et priorités

Les sources cloud et l’installateur 0.2.0-beta.1 sont disponibles pour recette locale ; aucun hébergement public n’est provisionné. Le compagnon cloud a été lancé depuis le build. Les raccourcis de l’ancienne installation ne sont pas remplacés à ce stade documenté. Voir la spécification cloud pour les preuves et l’artefact précis.

Priorités : recette utilisateur imports/synchronisation/rendus/corbeille ; recette MCP et livraison dans l’Hermes personnel ; sauvegardes, restauration, rétention et quotas d’exploitation avant exposition publique ; ensuite pièces jointes entrantes et champs exposés supplémentaires selon besoin.

Ne pas ajouter implicitement de fournisseur cloud payant, de provisionnement VPS, de disque virtuel ou de synchronisation générale du PC. Toute publication distante nécessite une décision et une recette d’infrastructure explicites.
