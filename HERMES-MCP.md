# Hermes — MCP Cavalry Export

## Connexion actuelle

En version cloud, l’utilisateur connecte **son propre Hermes** à `/api/hermes/mcp`. Dans Account → Assistants, créer une connexion, puis copier sa configuration MCP dans Hermes. Utiliser les droits d’édition pour modifier et exporter ; les clés lecture seule restent limitées. Chaque clé est privée, liée à un compte et révocable.

Cavalry ne configure plus le modèle ni la gateway personnelle. Le compagnon cloud ne lance pas le runtime Hermes et le service Telegram de l’ancien compagnon n’est pas démarré. Ne jamais mettre un bearer dans un lien ou un message. Un agent connecté ne prouve pas que sa messagerie fonctionne.

## Variantes sans timeline

Demande : « Fais dix lower thirds Basic avec ces noms et fonctions, puis envoie-moi un ZIP. »

1. `list_templates` puis `read_template` : découvrir le modèle autorisé, ses vrais champs et leurs valeurs par défaut.
2. `render_template_variants` : fournir un template, un format, une clé stable et les variantes `{name, values}`. Une vidéo par variante ; aucun projet ou timeline créé.
3. `export_status` pour chaque job. Attendre les fichiers terminés avant de les regrouper.
4. `create_export_zip` si demandé, puis `export_status` pour l’archive.
5. Télécharger le résultat avec l’authentification requise, puis le transmettre par la gateway de l’Hermes personnel. N’annoncer la livraison qu’après sa confirmation.

Demander les informations manquantes, ne jamais inventer les noms de personnes ou identifiants. Les champs omis conservent les valeurs du template. Les variantes sont séquentielles, limitées à 50 et dix minutes cumulées par lot. La clé empêche la duplication ; un contenu différent sous la même clé est refusé.

Le ZIP regroupe 1–50 MP4 terminés du même compte, jusqu’à 2 Go, avec noms nettoyés, préfixes uniques et UTF-8. Ces limites ne remplacent pas celles du canal personnel d’envoi. En cloud, les fichiers sont sur le serveur puis synchronisés dans les copies locales ; ils ne sont pas rendus sur le PC.

## Projets et compositions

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

## Équipes et demandes

Les équipes regroupent membres et responsable du même client. `team_status` fournit le contexte ; `submit_request` enregistre un brief avec une clé stable, `update_request` l’assigne et `team_message` partage l’avancement. La gateway personnelle transmet les réponses Slack/Telegram. Ces outils ne lancent pas de modèle ni d’ordonnanceur autonome.

Limites existantes : 12 membres, 500 demandes par client et les 500 derniers messages par équipe. Une seule instance écrit les registres. Les mutations sont refusées aux clés lecture seule, y compris lorsqu’un appel ne passe pas par tools/list.

## Limites et compatibilité

Seuls les textes réellement exposés sont modifiables. Un fond peut être un média ou motion existant sur une piste distincte ; remplacer le décor d’une vidéo opaque nécessite un traitement supplémentaire. Pièces jointes vidéo entrantes, propriétés non exposées et contrôles couleur/image/numérique généralisés ne sont pas fournis par ces outils. Aucun shell ou chemin arbitraire n’est accordé au modèle.

## Vérification

Les tests MCP, variantes/ZIP, équipes, conflits et isolation utilisent des fixtures. Ils ne démontrent pas la livraison dans l’Hermes personnel d’un utilisateur. L’état de validation cloud et la recette à effectuer sont dans [CLOUD-MIGRATION.md](CLOUD-MIGRATION.md) et [CLOUD-SETUP.md](CLOUD-SETUP.md).
