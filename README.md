# Une lettre pour Maunicette

Une page personnelle en HTML, CSS et JavaScript, avec une API Node.js qui transmet le choix **Oui** ou **Non** par e-mail via Resend. Le projet est piloté avec **npm** (`package.json`) : aucun paquet externe, aucune base de données.

## Configuration de l’envoi par e-mail

L’adresse de réception et l’adresse d’expédition sont intégrées au backend (`response-api.js`) : **aucune variable d’environnement n’est requise pour elles**, ni de `PUBLIC_ORIGIN`. Il ne reste qu’une seule variable à fournir : la clé API Resend (elle ne doit jamais être écrite en dur dans le code public).

1. Crée un compte Resend et une clé API Resend.
2. En local, dans `.env` à la racine du projet, renseigne uniquement :

   ```env
   RESEND_API_KEY=re_ta_cle_resend
   ```

Le fichier `.env` local est ignoré par Git et Vercel.

> Pour utiliser ta propre adresse d’expédition au lieu de l’adresse de test `onboarding@resend.dev`, vérifie un domaine dans Resend (enregistrements DNS), puis modifie `MAIL_FROM` dans `response-api.js`.

## Lancement et test en local

Prérequis : Node.js 22 ou une version plus récente (npm est inclus).

1. `PORT` vaut `3000` par défaut en local.
2. Depuis la racine du projet, installe les dépendances (il n’y en a aucune, mais le `package-lock.json` est ainsi à jour) puis démarre le serveur :

   ```sh
   npm install
   npm start
   ```

   `npm start` exécute `node server.js`. L’alias `npm run dev` fait la même chose.

3. Ouvre <http://localhost:3000>. N’ouvre pas `index.html` directement : il faut passer par le serveur pour utiliser `/api/response`.
4. Après toute modification de `.env`, arrête le serveur (Ctrl + C) puis relance `npm start` afin qu’il relise la configuration.

Si le site indique que l’envoi n’est pas configuré, vérifie que `RESEND_API_KEY` n’est pas vide dans `.env`. Si une réponse échoue avec une configuration complète, vérifie le terminal du serveur ainsi que les journaux d’envoi et l’état du domaine dans Resend. Le serveur ne journalise pas le choix ni la clé API.

## Musique de la lettre

Le lecteur en bas à droite joue une musique originale composée pour cette histoire (fichier `music.js`, Web Audio, aucun fichier audio à héberger). Elle ne démarre jamais toute seule : Maunicette choisit de l’écouter, et le chapitre en cours (« Le début », « Nos échanges », « Nos conversations », « La suite ») s’affiche au fil de la mélodie.

## Déploiement sur Vercel

Vercel sert les fichiers HTML/CSS/JavaScript et exécute `api/response.js` comme fonction Node.js pour l’URL `/api/response`. Le serveur local `server.js` ne doit pas être lancé sur Vercel.

1. Pousse le projet vers un dépôt GitHub sans y ajouter `.env`, puis importe ce dépôt dans Vercel. Tu peux aussi lancer la CLI Vercel depuis la racine du projet.
2. Pour ce projet sans étape de compilation, choisis **Other** comme Framework Preset, laisse la commande de build vide et garde la racine du projet comme répertoire de sortie.
3. Dans **Project Settings → Environment Variables**, ajoute **une seule variable** pour l’environnement **Production** :
   - `RESEND_API_KEY` : la clé API Resend.
   C’est tout : l’adresse de réception, l’adresse d’expédition et l’origine publique sont intégrées au backend. Aucune autre variable n’est requise.
4. Une variable ajoutée ou modifiée n’affecte pas les déploiements déjà créés : relance un déploiement après chaque changement. Les aperçus Vercel utilisent leur propre origine HTTPS; leur fonction accepte leur domaine de déploiement exact.
5. Ouvre l’URL du déploiement et teste un bouton. Vérifie la boîte de réception et les indésirables, les journaux de la fonction dans Vercel et les événements d’envoi dans Resend.

Ne configure pas `PORT` sur Vercel : la plateforme gère le port des fonctions. Attention : si tu ajoutes `RESEND_API_KEY` à l’environnement **Preview**, les boutons des aperçus pourront envoyer de vrais courriels. Les fichiers `.env` et leurs variantes sont exclus des déploiements CLI par `.vercelignore`; `.env.example` ne contient que des exemples.

Si le clic affiche « Le service d’envoi n’est pas encore configuré », c’est que `RESEND_API_KEY` manque en Production ou que le redéploiement n’a pas encore été fait.

## Confidentialité et protection

- Seul le choix `oui` ou `non` est envoyé à l’API, puis à Daniel par Resend. Le site ne conserve pas la réponse dans une base de données et n’inclut pas d’adresse IP dans le courriel.
- Le serveur valide l’origine, le type et la taille de la requête et limite les envois répétés en mémoire. Cette limite est temporaire; sur Vercel, elle est propre à chaque instance de fonction et n’est pas un compteur global durable.
- `.env` est ignoré par Git et exclu des déploiements Vercel CLI. Ne publie jamais la clé Resend.
- Aucune réponse réelle ne peut être envoyée sans une clé Resend et une adresse expéditrice vérifiée. Si Resend ou le serveur refuse l’envoi, le site indique que la réponse n’a pas été transmise.

## Vérification rapide

```sh
npm test
npm run check
git diff --check
```
