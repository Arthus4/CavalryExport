# Cavalry Webapp — carte du code

Ponytail actif : YAGNI, bibliothèque standard et code existant d'abord, pas d'abstractions anticipées. Garder les validations et l'accessibilité.

Design : lire et respecter la section `design-rules` de `README.md` avant toute modification UI. Réutiliser les variables de `src/design-system.css` et les primitives `src/ui.css` / `src/notifications.css`. Corriger les déclarations existantes plutôt qu'ajouter des surcharges successives. Harmoniser les variantes desktop/mobile et les états interactifs. Ne pas déclarer un résultat pixel perfect sans comparaison visuelle. L'utilisateur a autorisé les vérifications locales (lint, types, tests, build), sans modèle payant ni déploiement.

- Architecture unique : serveur cloud (stockage et rendu), CavalryExport Desktop (synchronisation, sans rendu local). Aucun Node auto-hébergé ni compagnon local.
- `src/mobile/MobileEditor.tsx` : interface mobile et timeline tactile.
- `src/templates/ImportDialog.tsx` : lecture du fichier et choix des textes exposés, sans clé.
- `src/templates/ExportDialog.tsx` : demande MP4 et progression réelle.
- `src/templates/Catalog.tsx` : catalogue ; src/api.ts : requêtes JSON et expiration de session ; `Dialog.tsx` : modale native.
- `src/player/LivePreview.tsx` : canvas et lecture en direct.
- `public/cavalry/session.js` : intégration du moteur officiel partagée par aperçu et rendu.
- `server/templates.mjs` : validation des champs ; `server/index.mjs` : HTTP et stockage.
- `server/renderer.mjs` : Cavalry dans Chromium et encodage FFmpeg, file séquentielle.
- `src/App.tsx` : assemblage et chargement différé ; `src/studio/Editor.tsx` : état du studio.
- `src/workspace/ProjectHome.tsx` : accueil ; `src/editor/Montages.tsx` : ouverture et sauvegarde des projets.
- `src/AuthGate.tsx`, `server/totp-auth.mjs`, `server/passwords.mjs` : connexion email → mot de passe → TOTP.
- `src/AdminDashboard.tsx`, `src/BotsPanel.tsx`, `server/studio-bots.mjs` : administration et accès Hermes.
- `shared/studioCommands.ts` : commandes communes au studio et à l’IA ; section `architecture` de `README.md` : limites et décisions.
- `src/index.css` : thème/mobile. `tests/` : validations et parcours réel de rendu.

Lire seulement les fichiers concernés et leurs imports. Éviter node_modules, node-runtime, dist, data, backups, test-results et les lockfiles, sauf nécessité précise. Ne pas parcourir le code généré de `public/cavalry/wasm-lib` ; utiliser l'API documentée.

Commandes : `npm run dev`, `npm test`, `npm run build`, `npm run test:browser`. Node 22, npm et package-lock.json font autorité. Le moteur nécessite `npx playwright install chromium` après installation sur une nouvelle machine.

Conserver les cibles tactiles >=44 px et les entrées >=16 px. Les clients envoient des identifiants de champs, jamais des chemins arbitraires. Le rendu serveur utilise exclusivement le manifeste stocké. La scène est distribuée au navigateur pour l'aperçu : ne pas promettre sa confidentialité.

## Version de référence

Modifier uniquement la copie du projet indiquée par le répertoire de travail courant. Mode actif : développement local, `npm run dev`, http://localhost:5173, actualisation automatique. `Demarrer.cmd` arrête le service Docker puis lance le développement. Ne pas déployer Docker sans demande utilisateur. Les vérifications locales sont autorisées. Pour une publication explicitement demandée : arrêter le développement puis utiliser `Deployer-Docker.cmd`. `data/` conserve les templates ; ne pas les remplacer pendant les tests.

La documentation du projet est consolidée dans `README.md`. Le canvas Marver a été retiré ; ses notes conservées dans le README sont historiques. Ne pas le recréer pour modifier l'interface de l'app.
