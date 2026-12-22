# Commandes Dedjo : mise en place

Quand un client clique sur « Commander avec obligation de paiement » :

```
Site (/commande) ──▶ Fonction Netlify (/api/commande) ──▶ Google Apps Script ──▶ Google Sheet « Commandes »
                      URL du script + secret                revérifie et recalcule   ├──▶ e-mail de récapitulatif au client
                      gardés côté serveur                                                 └──▶ message Telegram sur ton téléphone
                                                                                               (e-mail de secours si Telegram échoue)
```

Compte environ 20 minutes. Il te faut : ton compte Google, l'accès à Netlify, ton téléphone avec Telegram.

> **Mise à jour « Atelier (stock) »** (lot 1, octobre 2026) : un second fichier, `Stock.gs`, rejoint `Code.gs` dans l'éditeur, et `Code.gs` change. Suis la section « [Atelier (stock)](#atelier-stock) », en bas de ce document. Tant que la propriété `STOCK_ACTIF` est absente, les commandes fonctionnent exactement comme avant.

> **Mise à jour « livraison tous les jours »** (décembre 2026) : à Marseille, le client choisit n'importe quel jour. **Le script d'abord** : recolle **tout** le nouveau `Code.gs`, 💾 Enregistrer, puis **Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer**. **Puis le site** (fusion dans `main`). Dans l'autre ordre, toutes les commandes seraient refusées (nouvelle version des CGV inconnue du script).

> **Mise à jour « CGV »** (lot 2) : le script refuse désormais toute commande sans acceptation des CGV. Publie donc **d'abord le site** (fusion dans `main`, déploiement Netlify terminé), **puis** recolle **tout** le nouveau `Code.gs`, 💾 Enregistrer, et publie une **nouvelle version** du déploiement. Dans l'autre ordre, toutes les commandes seraient refusées en attendant le site. La colonne « Version CGV » s'ajoute toute seule, en dernière position, à la commande suivante.

> **Mise à jour « limites anti-abus »** (octobre 2026) : recolle **tout** le nouveau `Code.gs`, 💾 Enregistrer, puis publie une **nouvelle version** du déploiement (point 3 ci-dessous). Aucune propriété à ajouter : le script crée lui-même `EMAILS_CLIENTS_JOUR`. Détails : « Limites anti-abus », plus bas.

> **Mise à jour d'une installation existante** (e-mail de récapitulatif au client, bouton WhatsApp) :
> 1. Recolle **tout** le nouveau `Code.gs` dans l'éditeur Apps Script, puis 💾 Enregistrer.
> 2. Lance **`testEmailClient`** (étape 6). Apps Script demande une **nouvelle autorisation**, pour envoyer des e-mails en ton nom : accepte-la (même procédure qu'à la première installation).
> 3. Publie une **nouvelle version** du déploiement : **Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer**. Sans cette étape, le site continue d'appeler l'ancien code.
>
> La colonne « E-mail envoyé » est ajoutée automatiquement à ton onglet « Commandes » à la commande suivante, après la colonne « Payée ».

> **Tu avais déjà installé la version ntfy ?** Recolle le nouveau `Code.gs` (étape 2), supprime les propriétés `NTFY_TOPIC`, `NTFY_TOKEN` et `NTFY_SERVER` (étape 4), suis l'étape 5 (Telegram), relance `testNotification` (étape 6), puis déploie une **nouvelle version** (voir « Au quotidien »). Tu peux désinstaller l'app ntfy.

---

## 1. Créer le Google Sheet

1. Sur [Google Drive](https://drive.google.com) : **Nouveau > Google Sheets**. Nomme-le par exemple « Dedjo — Commandes ».
2. **Fichier > Paramètres > Fuseau horaire** : choisis **(GMT+01:00) Paris**, puis enregistre.

L'onglet « Commandes » et ses en-têtes seront créés automatiquement à la première commande.

## 2. Coller le script

1. Dans le Sheet : **Extensions > Apps Script**.
2. Supprime le contenu du fichier `Code.gs` proposé, et colle **tout** le contenu de `apps-script/Code.gs` (ce dossier).
3. Renomme le projet en haut à gauche (« Dedjo commandes »), puis **💾 Enregistrer**.
4. **⚙️ Paramètres du projet** (menu de gauche) : règle le **fuseau horaire** sur `(GMT+01:00) Paris`.

## 3. Générer le secret partagé

Dans le Terminal :

```bash
openssl rand -hex 24
```

Cette valeur sert de **secret partagé** entre Netlify et le script. Elle empêche quiconque d'autre que ta fonction Netlify d'utiliser le script.

## 4. Définir les propriétés du script

Dans Apps Script : **⚙️ Paramètres du projet > Propriétés du script > Ajouter une propriété du script** :

| Propriété | Valeur |
|---|---|
| `SHARED_SECRET` | la valeur générée à l'étape 3 |
| `TELEGRAM_TOKEN` | le jeton du bot (étape 5) |
| `TELEGRAM_CHAT_ID` | l'identifiant de ta conversation avec le bot (étape 5) |
| `ALERT_EMAIL` | *(facultatif)* ton adresse : reçoit l'e-mail de secours, et sert d'adresse de réponse (« répondre à ») des e-mails clients. Par défaut : l'adresse de ton compte Google |

Enregistre. Le script ajoutera lui-même `DERNIER_NUMERO` (le compteur des numéros de commande) et `EMAILS_CLIENTS_JOUR` (le nombre d'e-mails de récapitulatif envoyés dans la journée).

## 5. Créer le bot Telegram

### Créer le bot avec BotFather

1. Dans Telegram, ouvre la conversation avec **[@BotFather](https://t.me/BotFather)** (le compte officiel, avec la coche bleue).
2. Envoie `/newbot`, puis réponds aux deux questions :
   - le **nom** affiché, par exemple `Dedjo Commandes` ;
   - l'**identifiant**, qui doit finir par `bot`, par exemple `dedjo_commandes_bot`.
3. BotFather répond avec le **jeton** du bot, sous la forme `123456789:AAH…`. Copie-le dans la propriété **`TELEGRAM_TOKEN`** (étape 4).
4. *(Facultatif)* Pour donner au bot le logo Dedjo : envoie `/setuserpic` à BotFather, choisis ton bot, puis envoie l'image `public/notif-icon.png`.

> Le jeton donne le contrôle du bot : il ne va que dans les propriétés du script, jamais dans le code ni sur Netlify. S'il fuit, envoie `/revoke` à BotFather pour en générer un nouveau.

### Trouver ton identifiant de conversation (chat ID) avec getUpdates

1. Dans Telegram, cherche ton bot (`@dedjo_commandes_bot`), ouvre la conversation et appuie sur **Démarrer** (ou envoie-lui `/start`, puis n'importe quel message, par exemple « bonjour »).
2. Dans ton navigateur, ouvre l'adresse suivante, en remplaçant `TON_JETON` par le jeton du bot :

   ```
   https://api.telegram.org/botTON_JETON/getUpdates
   ```

3. Dans la réponse, repère le bloc `"chat":{"id":123456789, …}`. Ce nombre est ton **chat ID** : copie-le dans la propriété **`TELEGRAM_CHAT_ID`** (étape 4).
   - Si la réponse est `{"ok":true,"result":[]}` (vide) : renvoie un message au bot, puis recharge la page.
   - Pour recevoir les commandes à plusieurs : crée un groupe Telegram, ajoutes-y le bot, envoie un message dans le groupe, puis relis `getUpdates`. L'identifiant d'un groupe commence par `-`.

### Vérifier depuis le Terminal (facultatif)

```bash
curl -s "https://api.telegram.org/botTON_JETON/sendMessage" -d chat_id=TON_CHAT_ID -d text="Test Dedjo"
```

Le message « Test Dedjo » doit arriver dans la conversation avec le bot.

## 6. Premiers tests, depuis l'éditeur

Dans Apps Script, choisis la fonction à lancer dans la liste en haut, puis **▶ Exécuter**.

> **Autorisations.** À la première exécution, et après chaque mise à jour qui ajoute une capacité (comme l'envoi d'e-mails aux clients), Google demande des autorisations : **Examiner les autorisations**, choisis ton compte. Si Google affiche « Google n'a pas validé cette application », clique sur **Paramètres avancés > Accéder à Dedjo commandes (non sécurisé)** : c'est ton propre script. Puis **Autoriser**. La liste inclut l'**envoi d'e-mails en ton nom** : c'est pour le récapitulatif envoyé aux clients et pour l'e-mail de secours.

1. **`testNotification`** envoie un message Telegram d'exemple, sans rien écrire dans le Sheet.
   - Tu dois recevoir « 🥐 Commande D-TEST » avec les boutons **Ouvrir le Sheet** et **Confirmer sur WhatsApp**. Les caractères `< > &` du message d'exemple doivent s'afficher tels quels.
   - Si le journal indique « Telegram : … Envoi de l'e-mail de secours… », lis la raison (jeton ou chat ID faux) et vérifie ta boîte mail : l'e-mail de secours a dû arriver.
2. **`testEmailClient`** t'envoie l'e-mail de récapitulatif d'exemple, celui que reçoivent les clients. Vérifie sa présentation sur ton téléphone et sur ton ordinateur.
3. **`testerCommande`** passe une vraie commande de test, avec **ton** adresse comme adresse client. Vérifie :
   - le journal d'exécution affiche `{"ok":true,"id":"D-0001"}` ;
   - le Sheet contient un onglet « Commandes » avec une ligne de test, et « oui » dans la colonne **E-mail envoyé** ;
   - tu reçois l'e-mail « Ta commande Dedjo D-0001 est bien reçue » ;
   - Telegram affiche « Commande D-0001 » avec le prénom, le téléphone (cliquable pour appeler), les produits, le total de 25 € (2 sachets + 5 € de livraison), le code postal, le créneau et « ✉️ Récapitulatif envoyé au client » ;
   - le bouton **Confirmer sur WhatsApp** ouvre WhatsApp avec le message de confirmation prérempli.
4. **Nettoie** : supprime la ligne de test du Sheet, puis remets la propriété `DERNIER_NUMERO` à `0`. La première vraie commande sera ainsi la `D-0001`.

## L'e-mail de récapitulatif au client

Après chaque commande, le script envoie au client un e-mail « Ta commande Dedjo D-000X est bien reçue » : numéro, détail des sachets, livraison (offerte ou 5 €), total, adresse, créneau souhaité, version des CGV acceptée, confirmation du créneau sur WhatsApp (moment où la commande devient ferme), paiement à la récupération de la commande (constante `PAIEMENT`), et un rappel de cuisson. Si le client a laissé un commentaire, l'e-mail indique seulement « Ton commentaire : bien reçu » : le texte libre n'est jamais recopié (voir « Limites anti-abus »).

- **Expéditeur** : l'e-mail part de ton compte Gmail, avec le nom affiché **« Dedjo »**. Si le client répond, sa réponse arrive à ton adresse (`ALERT_EMAIL` si défini, sinon celle de ton compte).
- **Personnaliser le texte** : la signature est la constante `SIGNATURE`, en haut de `Code.gs`. Le rappel de cuisson (four préchauffé, une durée pour les viennoiseries et une pour les feuilletés) s'adapte aux produits commandés ; température et durées se règlent dans la constante `CUISSON`, avec les **mêmes valeurs** que `CUISSON` dans `src/lib/catalog.ts`. Après modification : nouvelle version du déploiement.
- **Suivi** : la colonne **E-mail envoyé** du Sheet indique `oui` ou `non`. En cas d'échec, la commande est quand même enregistrée, et le message Telegram l'indique (« ⚠️ Récapitulatif NON envoyé au client », avec la raison).
- **Quota** : Google limite les envois à environ **100 e-mails par jour** avec un compte Gmail gratuit (1 500 avec Google Workspace). Le script n'envoie pas plus de **40 récapitulatifs par jour**, et garde toujours **10 envois** de côté pour l'e-mail de secours (voir « Limites anti-abus »).

## Limites anti-abus

Elles empêchent un robot d'utiliser le formulaire pour envoyer des e-mails depuis ton compte Gmail, ou de remplir ton Sheet.

- **Commandes rapprochées** : au plus **3 commandes en 10 minutes** pour un même visiteur, **3 en 6 heures** pour une même adresse e-mail, et **3 en 6 heures** pour un même téléphone. Au-delà, le site affiche « Trop de commandes en peu de temps… » et **la commande n'est pas enregistrée**.
  - Le visiteur est reconnu grâce à une empreinte de son adresse IP, calculée par la fonction Netlify : l'IP elle-même n'est jamais transmise au script ni enregistrée. Les compteurs sont effacés automatiquement au bout de 6 heures au plus.
  - Pour l'e-mail, les variantes `+étiquette` et, chez Gmail, les points sont ignorés (`ca.mille+1@gmail.com` compte comme `camille@gmail.com`).
- **Saisies filtrées** : le prénom et le nom n'acceptent que des lettres, des espaces, des apostrophes et des traits d'union. L'adresse et la ville refusent les liens et les adresses web (`http`, `www.`, `quelquechose.com`, `@`).
- **Plafond d'e-mails** : au-delà de **40 récapitulatifs dans la journée**, la commande est enregistrée normalement, mais sans e-mail au client. Telegram l'indique (« ⚠️ Récapitulatif NON envoyé au client : plafond… »). C'est sûrement une attaque : regarde les dernières lignes du Sheet.
- **Réserve de quota** : quand il reste **10 envois ou moins** dans le quota Google du jour, le script n'envoie plus de récapitulatif, pour que l'e-mail de secours puisse toujours partir.
- **Réglages** : constantes `LIMITES` et `EMAILS_CLIENTS`, en haut de `Code.gs` (puis nouvelle version du déploiement).
- **Tests depuis l'éditeur** : `testerCommande` n'a pas d'empreinte d'IP et compte donc comme un seul visiteur. Au 4ᵉ essai en 10 minutes, il est refusé : attends 10 minutes. Comme il utilise ton adresse, il est aussi limité à 3 essais en 6 heures.

## Le bouton « Confirmer sur WhatsApp »

Dans chaque message Telegram, le bouton **Confirmer sur WhatsApp** ouvre une conversation avec le client et ce message prérempli : « Salut Camille, c'est Jo de Dedjo ! Ta commande D-0007 (1× La Lune, 1× La Montagne, 25 €) est confirmée pour le samedi 17 octobre (livraison Marseille). À bientôt ! ». Tu peux le modifier avant de l'envoyer.

Les numéros français sont convertis au format international : `06 12 34 56 78` devient `33612345678`. Si le numéro saisi est inutilisable (trop court), le bouton n'apparaît pas.

## 7. Déployer en application web

1. **Déployer > Nouveau déploiement**, puis l'engrenage **⚙️ > Application Web**.
2. Réglages :
   - **Description** : `Commandes v1`
   - **Exécuter en tant que** : **Moi**
   - **Qui a accès** : **Tout le monde**. C'est nécessaire pour que Netlify puisse l'appeler ; le `SHARED_SECRET` empêche quiconque d'autre de s'en servir.
3. **Déployer**, puis copie l'**URL de l'application Web** (elle se termine par `/exec`).
4. Vérification : ouvre cette URL dans ton navigateur. Elle doit afficher `{"ok":true,"service":"Dedjo — commandes"}`.

## 8. Brancher l'URL sur Netlify

1. Netlify : **Site configuration > Environment variables > Add a variable**. Ajoute :

   | Variable | Valeur |
   |---|---|
   | `GSHEET_ORDER_WEBHOOK_URL` | l'URL `/exec` de l'étape 7 |
   | `ORDER_SHARED_SECRET` | **la même valeur** que `SHARED_SECRET` (étape 4) |

2. **Deploys > Trigger deploy > Deploy site** : les fonctions ne lisent les variables qu'au déploiement.

### En local (facultatif)

Ajoute les deux mêmes variables dans ton fichier `.env` (modèle : `.env.example`), puis lance :

```bash
npx netlify dev
```

Ouvre ensuite `http://localhost:8888/commande`. `npm run dev` seul ne fait pas tourner les fonctions : `/api/commande` y renvoie une erreur.

> Une commande passée en local est une **vraie** commande (ligne dans le Sheet et message Telegram) : pense à la supprimer.

## 9. Test de bout en bout, sur le site en ligne

1. Sur `dedjo.com/commande` : ajoute 1 sachet, choisis **Marseille**, sélectionne une adresse dans les suggestions, une date et tes coordonnées, puis coche la case des CGV.
2. **Commander avec obligation de paiement** doit afficher « C'est reçu ! » avec un numéro de commande.
3. Vérifie la ligne dans le Sheet (5 € de livraison, total correct, version des CGV dans la dernière colonne), puis le message Telegram. Touche le numéro de téléphone pour vérifier qu'il lance l'appel.
4. Supprime la ligne de test, et ajuste `DERNIER_NUMERO` si tu veux repartir de `D-0001`.

---

## Au quotidien

- **Suivi** : les colonnes **Confirmée / Livrée / Payée** sont à toi. Pour en faire des cases à cocher, sélectionne-les puis **Insertion > Case à cocher**.
- **Modifier le script** : il tient en deux fichiers, `Code.gs` (commandes) et `Stock.gs` (Atelier) ; recolle **tout** le fichier qui a changé. Après chaque modification, **Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer**. L'URL ne change pas, mais sans nouvelle version, l'ancien code continue de tourner.
- **Changer un prix, le nombre de pièces, les frais ou le seuil de livraison** : modifie **à la fois** `src/lib/catalog.ts` (le site) **et** les constantes `CATALOGUE` / `LIVRAISON` / `SECTEURS` en haut de `Code.gs` (le script, qui recalcule le total), puis redéploie les deux.
- **Changer les moyens de paiement ou la durée de cuisson** : même chose, `MOYENS_PAIEMENT` et `CUISSON` dans `src/lib/catalog.ts`, `PAIEMENT` et `CUISSON` dans `Code.gs`.
- **Modifier les CGV** : donne une nouvelle date à `CGV_VERSION` dans `src/lib/legal.ts`, et **ajoute** cette date à `CGV_VERSIONS` en haut de `Code.gs` (garde l'ancienne quelques jours, pour les visiteurs qui ont encore l'ancienne page ouverte). Publie **d'abord le script** (nouvelle version), **puis** le site : sinon le script refuserait la nouvelle version.
- **Ajouter un produit** : même chose. Ajoute-le aux deux endroits, **à la fin** de `CATALOGUE` dans `Code.gs` : sa colonne « … (sachets) » s'ajoute toute seule en fin de ligne de l'onglet « Commandes », après « Version CGV », à la première commande (les colonnes et les commandes déjà enregistrées ne bougent pas, rien à archiver). Publie le script **avant** le site. Relance ensuite `initialiserStock` : il ajoute le produit au classeur Stock, avec le même id (voir « Bouchées apéritives » plus bas).

## Dépannage

Les erreurs du script se lisent dans Apps Script, menu de gauche **Exécutions**.

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Le service de commande n'est pas encore configuré. » | Variables absentes sur Netlify | Étape 8, puis redéployer le site |
| « Accès refusé. » | `ORDER_SHARED_SECRET` (Netlify) ≠ `SHARED_SECRET` (script) | Recopier exactement la même valeur, redéployer le site |
| « Coche la case pour accepter les CGV. » alors que la case est cochée | Le site publié est plus ancien que le script (il n'envoie pas l'acceptation des CGV) | Publier le site, ou attendre la fin du déploiement Netlify |
| « Les conditions générales de vente ont changé… » | `CGV_VERSION` (site) absente de `CGV_VERSIONS` (script), ou page ouverte avant une mise à jour des CGV | Ajouter la date à `CGV_VERSIONS`, nouvelle version du script ; sinon, recharger la page |
| « …a répondu de façon inattendue. » | Mauvaise URL (pas celle en `/exec`), ou accès qui n'est pas « Tout le monde » | Étape 7 |
| Pas de message Telegram, mais un e-mail « notification Telegram en échec » | Telegram a refusé l'envoi : la raison est à la fin de l'e-mail | Voir les lignes ci-dessous |
| Raison : « TELEGRAM_TOKEN ou TELEGRAM_CHAT_ID non défini » | Propriété manquante ou mal nommée | Étape 4 |
| Raison : « HTTP 401 : Unauthorized » | Jeton du bot faux ou révoqué | Recopier le jeton de BotFather dans `TELEGRAM_TOKEN` |
| Raison : « HTTP 400 : Bad Request: chat not found » | Chat ID faux, ou tu n'as jamais écrit au bot | Écrire au bot, puis refaire `getUpdates` (étape 5) |
| Raison : « HTTP 403 : Forbidden: bot was blocked by the user » | Tu as bloqué ou supprimé la conversation avec le bot | Rouvrir le bot dans Telegram et appuyer sur **Démarrer** |
| « Trop de commandes en peu de temps… » | Limite anti-abus atteinte : même visiteur, même e-mail ou même téléphone | Attendre (10 min pour un visiteur, 6 h pour un e-mail ou un téléphone). Pour un vrai client, prendre la commande sur WhatsApp |
| « Prénom : utilise uniquement des lettres… » ou « Adresse : pas de lien… » | Saisie refusée par les filtres anti-abus | Corriger la saisie (pour une abréviation, une espace après le point : « Av. du Prado ») |
| Colonne **E-mail envoyé** à `non` | Envoi au client refusé : la raison est dans le message Telegram (plafond anti-abus du jour, quota quotidien de Google, ou adresse inexistante) | Contacter le client par téléphone ou WhatsApp ; vérifier l'adresse dans le Sheet. Si la raison est le plafond, vérifier les dernières lignes du Sheet (robot ?) |
| L'e-mail au client n'arrive pas, mais la colonne indique `oui` | L'e-mail est dans ses indésirables, ou l'adresse contient une faute de frappe | Lui demander de vérifier ses spams ; corriger l'adresse et le recontacter |
| Ni message Telegram, ni e-mail | Autorisation d'envoi d'e-mails pas accordée, ou quota d'e-mails Google atteint | Relancer `testNotification` depuis l'éditeur et accepter les autorisations ; consulter **Exécutions** |
| Une modification du script n'a aucun effet | Pas de nouvelle version déployée | « Gérer les déploiements » > Nouvelle version |
| En local, `/api/commande` ne répond pas | Site lancé avec `npm run dev` | Utiliser `npx netlify dev` |

Quand seuls Telegram ou l'e-mail échouent, **la commande est quand même enregistrée dans le Sheet**.

## Sécurité et données personnelles

- L'URL du script et le secret partagé ne sont **jamais** envoyés au navigateur : seule la fonction Netlify les connaît.
- Le jeton du bot Telegram et ton chat ID ne sont que dans les propriétés du script. Personne d'autre ne reçoit les messages du bot : il n'écrit qu'à la conversation dont tu lui as donné l'identifiant.
- L'e-mail de récapitulatif part de ton compte Gmail : le client voit ton adresse comme expéditeur, sous le nom « Dedjo ».
- Les messages Telegram contiennent le prénom, le téléphone, le code postal et le commentaire du client, mais pas son adresse e-mail (elle n'est que dans le Sheet). Les journaux d'exécution du script ne contiennent pas non plus l'adresse. Les messages restent dans ta conversation Telegram : supprime-les quand tu n'en as plus besoin.
- Le Sheet contient des données personnelles : limite son partage, et supprime les commandes anciennes quand tu n'en as plus besoin.

---

## Atelier (stock)

L'Atelier gère le stock par lot à Marseille et à la Ferme de la Goëttaz : produits finis, matières premières et emballages. Il relève aussi le congélateur de la ferme à chaque passage, et en déduit les ventes à comparer à l'argent encaissé.

```
Atelier (page privée, lot 3) ──▶ Fonction Netlify (lot 2) ──▶ Google Apps Script (Stock.gs) ──▶ Google Sheet « Dedjo — Stock »
                                  STOCK_SHARED_SECRET          vérifie STOCK_SECRET              privé, jamais partagé
```

### Mise en service de l'Atelier, tout en une fois

Les lots 1 à 5 partent ensemble : la branche `atelier/mise-en-service` contient tout (et la mise en ligne de La Forêt déjà faite sur `main`). Les sections des lots, plus bas, donnent le détail de chaque geste ; cette liste en donne l'**ordre**. Compte environ une heure, à faire d'une traite de préférence.

À chaque étape, le site reste utilisable par les clients. Jusqu'à l'étape 13, les commandes et la disponibilité affichée sont **exactement celles d'aujourd'hui**.

**Avant de commencer**

- Exporte le fichier « Stock par lot » à jour depuis l'ancienne app (il servira à l'étape 9).
- Si tu as modifié `Code.gs` directement dans l'éditeur Apps Script depuis le dernier dépôt, garde-en une copie : il sera remplacé en entier.

**A. Le script (environ 15 minutes ; rien ne change pour les clients)**

1. Éditeur Apps Script : crée le fichier `Stock`, colle **tout** `apps-script/Stock.gs`, remplace **tout** `Code.gs` par `apps-script/Code.gs`, puis 💾 Enregistrer (lot 1, point 1).
2. Ajoute la propriété `STOCK_SECRET` (`openssl rand -hex 24`) et garde la valeur pour l'étape 6 (lot 1, point 2).
3. Lance **`initialiserStock`**, puis **`testerStock`** : le classeur « Dedjo — Stock » apparaît dans ton Drive avec ses onglets, et les 10 produits (bouchées comprises) sont « bientot » (lot 1, point 3).
4. **Nouvelle version** du déploiement (lot 1, point 4). L'URL ne change pas.
5. Contrôle : note la valeur de la propriété `DERNIER_NUMERO`, puis lance **`testerCommande`** : la commande de test arrive comme avant. Supprime sa ligne dans l'onglet « Commandes » et **remets `DERNIER_NUMERO` à la valeur notée** (pas à `0` : de vraies commandes existent déjà, leurs numéros ne doivent pas resservir).

Ne crée **pas** `STOCK_ACTIF` à ce stade.

**B. Netlify (environ 10 minutes)**

6. *Site configuration > Environment variables* : ajoute `STOCK_SHARED_SECRET` (la valeur de `STOCK_SECRET`), `STOCK_ACCESS_CODE` (ta phrase de passe, 16 caractères au moins) et `STOCK_SESSION_SECRET` (`openssl rand -hex 32`) (lot 2, points 1 à 3). Pas besoin de redéployer : la mise en ligne de l'étape 7 lira ces variables.

**C. La mise en ligne du site**

7. Fusionne `atelier/mise-en-service` dans `main`, ou demande-le-moi (« fusionne ») :

   ```bash
   git switch main
   git merge --ff-only atelier/mise-en-service
   git push origin main
   ```

   Netlify publie en une à deux minutes. Comme `STOCK_ACTIF` est absent, le site garde la disponibilité de `DISPONIBILITE_SECOURS`, comme aujourd'hui.
8. Contrôles :
   - `https://dedjo.com/api/dispo` affiche `{"actif":false}` ;
   - `https://dedjo.com/cgv`, ouvert directement, s'affiche (fini la page 404) ;
   - la commande `curl` du lot 2 (« Vérifier le lot 2 », point 2) répond `HTTP/2 401`.

**D. L'Atelier, sur ton téléphone (environ 20 minutes)**

9. Ouvre `https://dedjo.com/atelier`, entre ta phrase de passe et ajoute la page à l'écran d'accueil. **Réglages › Reprise du stock** : importe le fichier « Stock par lot », puis vérifie les quantités emplacement par emplacement (lot 3).
10. **Réglages › Articles** :
    - confirme les codes lot des produits 2 à 8 ;
    - règle la réserve hors site (par exemple les Lune gardées pour la ferme) ;
    - si tu veux, crée tes préparations et saisis tes recettes (lot 3 bis). Elles peuvent aussi venir plus tard.
11. Essai d'écriture : une réception de test (1 kg de sel), puis son annulation dans le **Journal**.

**E. Brancher le site sur le stock**

12. Onglet **Commandes › Sur le site** (bandeau orange) : vérifie le statut et le nombre de sachets commandables de chaque produit. **Tout produit en stock à Marseille deviendra commandable** : La Noix et La Goët ne doivent pas avoir de stock à Marseille tant que leur étiquette n'est pas complète.
13. Ajoute la propriété du script **`STOCK_ACTIF`** = `oui`, puis Enregistrer. Pas de nouvelle version à déployer : la propriété est lue à chaque commande.
14. Contrôles (lot 5, « Vérifier le lot 5 ») :
    - le bandeau de l'onglet Commandes passe au vert ;
    - `https://dedjo.com/api/dispo` affiche `"actif":true` ;
    - une vraie commande d'un sachet apparaît dans **Réservations ouvertes** ; **Commande annulée** la libère.

**En cas de souci**

- Après l'étape 13 : supprime `STOCK_ACTIF`. Les commandes et le site repartent comme avant, en une minute au plus.
- Après l'étape 7 : Netlify › **Deploys**, choisis le déploiement précédent puis **Publish deploy**. Le nouveau script fonctionne aussi avec l'ancien site.
- Après l'étape 4 : le nouveau `Code.gs` traite les commandes comme avant tant que `STOCK_ACTIF` est absent. Au besoin, recolle l'ancien `Code.gs` et publie une nouvelle version.

Le **lot 1** installe le script seul : rien n'est encore visible sur le site, et les commandes ne changent pas. Compte environ 10 minutes.

### 1. Créer le fichier `Stock.gs`

1. Dans l'éditeur Apps Script, à côté de `Code.gs` : **➕ (Ajouter un fichier) > Script**. Nomme-le `Stock` : l'éditeur ajoute `.gs` tout seul.
2. Colle **tout** le contenu de `apps-script/Stock.gs` dans ce nouveau fichier.
3. Ouvre `Code.gs`, supprime son contenu et colle **tout** le nouveau `apps-script/Code.gs` : il aiguille désormais les actions du stock vers `Stock.gs`.
4. **💾 Enregistrer.**

### 2. Ajouter la propriété `STOCK_SECRET`

1. Dans le Terminal, génère une **nouvelle** valeur :

   ```bash
   openssl rand -hex 24
   ```

2. **⚙️ Paramètres du projet > Propriétés du script > Ajouter une propriété du script** : `STOCK_SECRET`, avec cette valeur.
3. Garde-la : au lot 2, elle ira sur Netlify sous le nom `STOCK_SHARED_SECRET`.

> Ce secret est **distinct** de `SHARED_SECRET` : une fuite de l'un ne donne pas l'autre. Le script refuse toute action du stock (« Accès refusé. ») si `STOCK_SECRET` manque, fait moins de 24 caractères, ou a la même valeur que `SHARED_SECRET`.

### 3. Lancer `initialiserStock`

1. Choisis **`initialiserStock`** dans la liste en haut de l'éditeur, puis **▶ Exécuter**.
2. Si Google demande une nouvelle autorisation (créer et modifier des classeurs dans ton Drive), accepte-la : même procédure qu'à l'étape 6.
3. Le journal d'exécution affiche « Classeur « Dedjo — Stock » créé dans ton Drive. Ne le partage pas. ».
4. Vérifie :
   - ton Drive contient le classeur « Dedjo — Stock », avec 9 onglets : `Articles`, `Emplacements`, `Lots`, `Mouvements`, `Reservations`, `Passages`, `PassagesDetail`, `Recettes`, `Blocages` (les deux derniers depuis le lot 3 bis) ;
   - `Articles` compte 29 lignes : les 8 produits du site, 19 matières premières et 2 emballages ;
   - `Emplacements` compte 3 lignes : `marseille` (compte pour le site), `ferme` et `route` ;
   - la propriété `STOCK_SPREADSHEET_ID` est apparue dans les propriétés du script.
5. Lance **`testerStock`**. Le journal doit afficher `{"ok":true,"actif":false,…,"produits":{"lune":"bientot",…}}` : les 8 produits sont « bientot », puisque rien n'est encore en stock.

> **Ne partage jamais ce classeur**, et ne recopie son identifiant nulle part : il n'est que dans `STOCK_SPREADSHEET_ID`. Le classeur des commandes peut être partagé sans exposer le stock.
>
> Relancer `initialiserStock` est sans risque : il n'ajoute que les onglets, articles et emplacements manquants.

**Codes lot** : `1` pour La Lune, repris de l'étiquette réelle. Les codes `2` à `8` des autres produits sont proposés par défaut et **restent à confirmer** : la colonne « Code lot confirmé » vaut `non`. Tu les confirmeras dans les Réglages de l'Atelier (lot 3).

**Conservation** : 4 mois pour La Lune, La Cabosse, La Grappe et La Rose ; 2 mois pour les feuilletés salés. La DDM proposée à la production en découle, et se règle par produit dans la colonne « Conservation (mois) ».

### 4. Déployer une nouvelle version

**Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer.** L'URL ne change pas.

### 5. Ne pas mettre `STOCK_ACTIF` avant le lot 5

Tant que la propriété `STOCK_ACTIF` est absente, les commandes du site fonctionnent **exactement comme avant** : le script n'ouvre même pas le classeur Stock. Au lot 5, `STOCK_ACTIF` à `oui` fera réserver les sachets de chaque commande sur le stock de Marseille (ordre de mise en service : « Lot 5 » plus bas).

### Vérifier

1. Note la valeur de `DERNIER_NUMERO`, puis lance **`testerCommande`** (étape 6) : le journal affiche `{"ok":true,"id":"D-000X"}`, la ligne de test arrive dans l'onglet « Commandes », comme avant. Supprime ensuite la ligne et remets `DERNIER_NUMERO` à la valeur notée (pas à `0` si de vraies commandes existent déjà).
2. Sur ton ordinateur, à la racine du dépôt, lance les tests du stock (aucune installation nécessaire) :

   ```bash
   node --test apps-script/tests/stock.test.mjs
   ```

   La fin doit afficher `# pass 24` et `# fail 0`. Les tests utilisent un faux classeur en mémoire et des données inventées : ils ne touchent ni Google ni ton stock.

### Lot 2 : brancher Netlify

Le lot 2 ajoute quatre fonctions Netlify (logique commune dans `netlify/lib/atelier.ts`) :

| Route | Rôle |
|---|---|
| `POST /api/atelier-connexion` | vérifie le code d'accès, puis pose un cookie de session de 30 jours sur l'appareil |
| `POST /api/atelier-deconnexion` | efface le cookie de cet appareil |
| `POST /api/atelier` | relaie les actions « stock.* » vers le script, seulement avec une session valide |
| `GET /api/dispo` | public : le statut de chaque produit, mis en cache une minute, et rien d'autre |

Le lot 1 doit être en place (points 1 à 4 ci-dessus). Compte environ 10 minutes.

1. **Génère le secret de session**, dans le Terminal :

   ```bash
   openssl rand -hex 32
   ```

2. **Choisis le code d'accès** : une phrase de passe de **16 caractères au moins**, par exemple quatre ou cinq mots que toi seul associes, facile à taper sur ton téléphone. Ne la réutilise nulle part ailleurs.
3. **Netlify : Site configuration > Environment variables > Add a variable.** Ajoute :

   | Variable | Valeur |
   |---|---|
   | `STOCK_SHARED_SECRET` | **la même valeur** que la propriété `STOCK_SECRET` du script (lot 1, point 2) |
   | `STOCK_ACCESS_CODE` | ta phrase de passe (point 2) |
   | `STOCK_SESSION_SECRET` | la valeur générée au point 1 |

   `GSHEET_ORDER_WEBHOOK_URL` est déjà là : l'Atelier utilise le même script que les commandes. Si Netlify te propose de marquer une valeur comme secrète (« Contains secret values »), coche-le pour les trois.
4. **Publie le site** avec ce code (fusion de la branche dans `main`). Les fonctions ne lisent les variables qu'au déploiement : si tu ajoutes ou changes une variable après coup, relance **Deploys > Trigger deploy > Deploy site**.

Rien à activer pour Netlify Blobs : le compteur des tentatives de connexion (magasin « atelier-tentatives ») se crée tout seul au premier code faux.

#### Vérifier le lot 2

1. Statuts publics : ouvre `https://dedjo.com/api/dispo` dans ton navigateur. Il doit afficher `{"actif":false}` : le stock n'est pas encore actif (`STOCK_ACTIF` absent). Au lot 5, la réponse deviendra `{"actif":true,"maj":"…","produits":{"lune":"disponible",…}}`, sans aucun nombre.
2. Atelier fermé sans session, dans le Terminal :

   ```bash
   curl -i -X POST https://dedjo.com/api/atelier -H "X-Atelier: 1" -d '{"action":"stock.etat"}'
   ```

   La réponse commence par `HTTP/2 401`, contient `x-robots-tag: noindex, nofollow` et se termine par `{"ok":false}`.
3. *(Facultatif)* Limite des tentatives : lance six fois la commande ci-dessous. Les cinq premières répondent « Code incorrect. », la sixième « Trop d'essais, réessaie dans quelques minutes. ». Ta connexion est alors bloquée 15 minutes, même avec le bon code.

   ```bash
   curl -X POST https://dedjo.com/api/atelier-connexion -H "X-Atelier: 1" -d '{"code":"essai-faux-0000000"}'
   ```

4. Tests sur ton ordinateur, sans Netlify :

   ```bash
   node --test netlify/tests/atelier.test.mjs
   ```

   La fin doit afficher `# pass 11` et `# fail 0`.

La connexion avec le bon code se vérifiera depuis la page de l'Atelier, au lot 3.

#### Sessions et code d'accès

- **Déconnecter tous les appareils** (téléphone perdu, code divulgué) : remplace `STOCK_SESSION_SECRET` sur Netlify par une nouvelle valeur (`openssl rand -hex 32`), puis **Deploys > Trigger deploy > Deploy site**. Tous les cookies existants deviennent invalides.
- **Changer le code d'accès** : modifie `STOCK_ACCESS_CODE`, puis redéploie. Les appareils déjà connectés le restent : change aussi `STOCK_SESSION_SECRET` pour les déconnecter.
- Une session dure **30 jours** sur chaque appareil, puis le code est redemandé.

### Lot 3 : la page de l'Atelier

La page **dedjo.com/atelier** est l'outil du quotidien, pensé pour le téléphone :

- **barre du bas** : Stock · Saisir (+) · Ferme · Commandes · Journal ; **Réglages** par la roue dentée, en haut à droite. Ferme et Commandes arrivent aux lots 4 et 5 ;
- **Stock** : filtre Tout / Marseille / Ferme / En route, alertes (sous le seuil, DDM à moins de 30 jours ou dépassée), puis fiche produit et fiche lot (historique, matières utilisées, « utilisé dans ») ;
- **Saisir** : production, réception, sortie, envoi vers la ferme, transfert, inventaire ; depuis une fiche lot, sortie ou transfert de ce lot précis ;
- **Journal** : recherche par n° de lot, article ou note, filtre par type, et annulation en deux temps (« Annuler », puis « Confirmer l'annulation » dans les 5 secondes) ;
- **Réglages** : articles et emplacements, réserve hors site et codes lot, reprise du fichier « Stock par lot » de l'ancienne app, exports CSV du stock par lot et du journal, déconnexion.

La page n'est citée nulle part sur le site : ni menu, ni pied de page, ni `robots.txt`. Elle est marquée `noindex` dans la page et dans l'en-tête `X-Robots-Tag`, et son code est chargé à part : un visiteur du site ne le télécharge jamais.

**Réseau fragile** (la ferme en partage de connexion) : si l'envoi échoue, le formulaire garde ce que tu as saisi et propose **Réessayer**, et un bandeau « Hors ligne » s'affiche. Une saisie partie mais dont la réponse s'est perdue n'est jamais comptée deux fois : au nouvel essai, l'Atelier affiche « (saisie déjà reçue) ».

#### Mettre en service le lot 3

1. Le script change un peu (ordre du journal, qui suit désormais la date des opérations) : recolle **tout** `apps-script/Stock.gs` dans l'éditeur, 💾 Enregistrer, puis **nouvelle version** du déploiement.
2. Publie le site : fusion de la branche dans `main` (les lots 1 et 2 doivent être en place).

#### Vérifier le lot 3

1. Ouvre `https://dedjo.com/atelier` sur ton téléphone : l'écran du code s'affiche. Entre ta phrase de passe : la vue Stock apparaît, avec le catalogue initial (tout à 0 avant la reprise).
2. Ajoute la page à l'écran d'accueil : Safari, **Partager > Sur l'écran d'accueil** (Chrome : menu **⋮ > Ajouter à l'écran d'accueil**).
3. Reprends ton stock : **Réglages > Reprise du stock**, choisis le fichier « Stock par lot » exporté par l'ancienne app, puis **Importer**. Vérifie les quantités dans Stock, emplacement par emplacement.
4. Essai d'écriture : une réception de test (par exemple 1 kg de sel), puis annule-la dans le Journal. Elle reste visible, barrée, avec « Annulé ».
5. Ouvre directement `https://dedjo.com/cgv` : la page s'affiche. Avant ce lot, ouvrir directement une page autre que l'accueil donnait une erreur 404 (règles par page dans `netlify.toml`).

#### Essayer l'Atelier sur ton ordinateur, sans toucher au vrai stock

```bash
npm run atelier:local
```

Le vrai script tourne alors sur un faux classeur en mémoire, avec un stock de démonstration inventé, derrière `netlify dev`. Ouvre `http://localhost:8888/atelier`, code `atelier-local-0000`. **Ctrl+C** arrête tout ; rien n'est écrit, ni sur le disque ni chez Google. Le faux script charge `Stock.gs` au démarrage : après une mise à jour du script, relance la commande. Pour une seconde copie en même temps : `ATELIER_PORT=8889 npm run atelier:local`. Pour partir d'un congélateur vide, sans aucun passage (12 Lune et 10 Montagne à Marseille, rien d'autre) : `npm run atelier:local -- --sans-demo`. Pour l'acceptation du lot 6 (stock de test, sans réglages de production) : `npm run atelier:local -- --production`. Pour essayer le site relié au stock (lot 5 : `STOCK_ACTIF` à « oui », une commande de démonstration réservée, La Forêt épuisée) : `npm run atelier:local -- --stock-actif`, puis `http://localhost:8888/` et `http://localhost:8888/commande`.

### Lot 3 bis : traçabilité complète des ingrédients

La traçabilité devient systématique, rapide et exploitable en cas de rappel fournisseur ou de contrôle de la DDPP :

- **Préparations** : une nouvelle catégorie d'article, pour les semi-finis (pâte levée feuilletée, pâte feuilletée…). Une préparation se **produit** au labo avec ses matières, puis entre dans la production des produits finis ; une préparation peut en contenir une autre, sur 3 niveaux au plus. Son n° de lot : code lot + date de fabrication `JJMMAA` + rang du jour (`PL211026-1`, puis `-2`…) ; sa date limite : fabrication + « Conservation (jours) ». Elle reste au labo : ni vente, ni envoi, ni transfert (seulement « Perte », « Autre » ou l'inventaire), et n'entre jamais dans la disponibilité du site.
- **Recettes** : dans Réglages, la fiche d'un produit ou d'une préparation a une section **Recette** (« pour N {unité} », composants et quantités). À la production, les matières sont **pré-remplies** : quantités recalculées selon la quantité produite (kg à 3 décimales, g à l'unité, pièces à l'unité supérieure), lot proposé dans l'ordre des DDM avec son disponible, autre lot au choix. Une ligne modifiée à la main n'est plus recalculée. Les recettes restent **uniquement** dans ton classeur Stock (onglet `Recettes`) : elles ne sont jamais dans le dépôt.
- **Réception depuis la production** : s'il manque une matière, la ligne affiche « Il manque … » et le bouton **Enregistrer une réception**, qui ouvre la réception par-dessus, pré-remplie. Après l'enregistrement, la production revient intacte.
- **Production sans matières** : possible, après confirmation (« Enregistrer sans matières », puis « Confirmer ») ; le lot porte ensuite le badge « Matières non renseignées ».
- **Fiche lot** : « Matières utilisées » devient un arbre (chaque préparation se déplie sur ses propres lots), « Utilisé dans » suit toute la chaîne (« via Pâte levée feuilletée PL211026-1 »), et trois boutons : **Bloquer ce lot**, **Rappel et traçabilité**, **Fiche de traçabilité (CSV)**.
- **Blocage** (motif : Rappel fournisseur, Doute qualité, Date dépassée, Autre) : un lot bloqué n'est plus pris par l'ordre de sortie, est refusé en vente, envoi, transfert, ajout au congélateur de la ferme, remise de commande et production, et ne compte plus dans la disponibilité du site (un produit peut donc passer à « victime »). Il reste possible de le sortir en « Perte » ou « Retour fournisseur » (nouveau motif), ou de l'inventorier. Au blocage d'une matière ou d'une préparation, les lots en aval qui ont encore du stock sont proposés, cochés. Lever le blocage demande une note et une confirmation.
- **Écran Rappel** : amont, aval avec le stock restant par emplacement et les sorties par motif, clients livrés (commandes du site remises avec un lot concerné : prénom, nom, téléphone et e-mail, lus à la demande dans l'onglet « Commandes », jamais gardés), ventes constatées à la ferme par période, résumé en sachets, puis **Bloquer tous les lots concernés** et l'export CSV.
- **Registre de traçabilité** (Réglages › Exporter, du… au…, le mois en cours par défaut) : une ligne par lot fabriqué et par lot consommé, préparations comprises (colonne « Via »). Pour une ligne « via » une préparation, la quantité est celle que la préparation a consommée.

Le script crée seul, au premier appel après sa mise à jour, les onglets `Recettes` et `Blocages` et la colonne « Conservation (jours) » d'`Articles` (en dernière position) : rien à faire à la main dans le classeur.

#### Mettre en service le lot 3 bis

1. **Le script d'abord** : recolle **tout** `apps-script/Stock.gs` dans l'éditeur (`Code.gs` ne change pas), 💾 Enregistrer, puis **nouvelle version** du déploiement.
2. **Puis le site** : fusion de la branche dans `main`. Dans l'autre ordre, la nouvelle page appellerait des actions encore inconnues du script.
3. **Dans l'Atelier** :
   - crée tes préparations (Réglages › Articles › Ajouter › Préparation : unité, code lot, conservation en jours) ;
   - saisis tes recettes, produit par produit et préparation par préparation : rien n'est pré-rempli ;
   - vérifie une production complète sur un petit lot : matières pré-remplies, puis la fiche du lot (arbre « Matières utilisées »).

#### Vérifier le lot 3 bis

1. Ouvre l'Atelier : le classeur Stock a maintenant les onglets `Recettes` et `Blocages`.
2. Sur un lot de farine utilisé dans une production, **Rappel et traçabilité** affiche les lots fabriqués avec lui, leur stock et leurs sorties.
3. Bloque un lot de test, vérifie qu'il n'est plus proposé en sortie « Vente », puis lève le blocage.
4. Réglages › Exporter › **Exporter le registre** : le fichier contient les couples de la période.
5. Tests sur ton ordinateur : `npm run test:atelier`, la fin doit afficher `# fail 0`.

### Lot 4 : ferme et caisse

L'onglet **Ferme** de l'Atelier remplace l'écran « Bientôt » :

- **Congélateur de la ferme** : le stock actuel, produit par produit (dernier compte, plus les ajouts), la date et l'heure du dernier passage, ce qui est « en route », et le bouton **Nouveau passage**.
- **Nouveau passage**, en cinq étapes :
  1. **Compter** : la date et l'heure sont celles du moment, modifiables si tu saisis après coup (jamais avant le dernier passage). Les champs sont vides et le stock attendu n'est **pas** affiché. Chaque produit encore présent au congélateur doit être compté : mets 0 s'il n'en reste plus.
  2. **Retirer** : les sachets abîmés ou à date dépassée, au plus ce que tu as compté. Ils deviennent une sortie « Perte ».
  3. **Ajouter** : les sachets mis dans le congélateur, au plus ce qui est disponible en route et à Marseille. Ils sont pris d'abord sur « En route », puis sur Marseille, lots à la DDM la plus proche ; les lots bloqués ne partent pas.
  4. **Encaissé** : l'argent remis par la caisse de la ferme pour la période, en €. Il peut rester vide.
  5. **Récapitulatif**, calculé par le script sans rien écrire : par produit, attendu, compté, vendu, retiré, ajouté ; puis sachets vendus, chiffre d'affaires attendu, encaissé et écart. Un compte supérieur au stock attendu est signalé (« vérifie le passage précédent ») sans bloquer. **Valider le passage** enregistre le tout en une seule opération.
- **Rapprochement caisse** : les passages, du plus récent au plus ancien, avec la période (« depuis le passage du… »), les sachets vendus, l'attendu, l'encaissé, l'écart du passage et l'écart cumulé. Écart nul en vert (« Juste »), manque en rouge, surplus en orange, « À compléter » si l'encaissé est vide. **Exporter les passages (CSV)** : le rapprochement, puis le détail par produit.
- **Fiche d'un passage** (touche une carte) : détail par produit, **encaissé modifiable** (pour le compléter ou le corriger), et **Annuler ce passage**, en deux temps. L'annulation marque annulées toutes les lignes du passage (ventes, pertes, ajouts) sans rien effacer ; elle est refusée si les sachets ajoutés ont déjà été vendus à un passage suivant.

Les calculs sont ceux du script depuis le lot 1 : **attendu** = stock « ferme » juste avant le passage, **vendu** = attendu − compté, **chiffre d'affaires attendu** = vendus × prix du sachet (figé dans le passage), **écart** = encaissé − attendu.

#### Mettre en service le lot 4

1. Rien à faire dans le script : `Stock.gs` et `Code.gs` ne changent pas (les lots 1 à 3 bis doivent être en place).
2. Publie le site : fusion de la branche dans `main`.

#### Vérifier le lot 4

1. Ouvre l'Atelier, onglet **Ferme** : le congélateur affiche le stock « ferme » actuel et le rapprochement est vide (ou liste les passages déjà saisis).
2. Sur ton ordinateur, l'exemple du brief, sur un congélateur vide : `npm run atelier:local -- --sans-demo`, puis `http://localhost:8888/atelier`, code `atelier-local-0000`.
   - **Passage 1** : rien à compter, ajoute 10 Lune et 8 Montagne, laisse l'encaissé vide, valide. Le congélateur affiche 10 Lune et 8 Montagne.
   - **Passage 2** : compte 4 Lune et 3 Montagne, retire 1 Montagne, encaissé 100. Le récapitulatif affiche 11 sachets vendus, **110 €** attendus, **100 €** encaissés et un écart de **−10 €** (en rouge). Après validation, il reste 4 Lune et 2 Montagne.
   - Ouvre le passage 2, mets 110 dans l'encaissé : l'écart passe à « Juste », en vert, et l'écart cumulé à 0 €.
   - **Annuler ce passage**, puis **Confirmer l'annulation** : le congélateur revient à 10 Lune et 8 Montagne, et le Journal garde le passage, marqué « Annulé ».
3. Tests sur ton ordinateur : `npm run test:atelier`, la fin doit afficher `# fail 0`.

Les montants de caisse ne vivent que dans ton classeur Stock (onglet `Passages`) et dans l'Atelier. Le fichier exporté se télécharge sur ton appareil : garde-le pour toi.

### Lot 5 : le site suit le stock

Le site public prend sa disponibilité dans le stock de Marseille, et l'Atelier gère les commandes réservées :

- **Disponibilité** : le site lit `/api/dispo` (statuts seulement, jamais de quantité), garde la réponse 60 secondes et la relit quand on revient sur l'onglet. Chaque produit affiche :
  - **+ Panier** s'il est `disponible` ;
  - « **Victime de son succès ! Reviens bientôt…** » s'il est épuisé à Marseille (`victime`) ;
  - « **Bientôt disponible** » s'il n'a jamais été en stock (`bientot`).
- **Secours** : si `/api/dispo` ne répond pas, ou tant que `STOCK_ACTIF` n'est pas à `oui`, le site garde la disponibilité écrite dans `src/lib/catalog.ts` (`DISPONIBILITE_SECOURS`), comme avant.
- **Panier** : un produit qui devient « victime » pendant la visite est retiré du panier, avec le message « {Nom} est victime de son succès, on l'a retiré de ton panier. »
- **Commande refusée** : si le panier dépasse ce qui reste à Marseille, le script refuse la commande et le message s'affiche tel quel sur `/commande` (« La Lune est victime de son succès : retire-le de ton panier pour valider ta commande. »). Le site relit alors les statuts.
- **Onglet Commandes de l'Atelier** :
  - **Réservations ouvertes**, regroupées par commande : n°, prénom, créneau, secteur, produits ;
  - fiche d'une commande : produits réservés avec le stock de l'emplacement choisi, **Remise au client** (sortie depuis Marseille par défaut, modifiable ; motif « Commande D-xxxx » ; « Livrée » cochée dans le classeur des commandes) et **Commande annulée**, en deux temps (les sachets redeviennent commandables, rien ne sort du stock) ;
  - **Sur le site** : le statut que le site affiche (ou afficherait) pour chaque produit, et le nombre de sachets commandables (stock de Marseille − réservations ouvertes − réserve hors site, sans les lots bloqués). Ces nombres restent dans l'Atelier.

⚠️ Une fois `STOCK_ACTIF` à `oui`, **tout produit en stock à Marseille devient commandable**, même s'il est à `false` dans `DISPONIBILITE_SECOURS`. N'entre en stock un produit qu'avec son étiquette complète (dénomination, ingrédients, allergènes, poids net).

#### Mettre en service le lot 5

Le script ne change pas : les réservations sont prêtes depuis le lot 1. Dans l'ordre :

1. **Importe le stock** (lot 3, « Reprise du stock »), puis saisis les productions faites depuis : le stock de Marseille doit être juste.
2. **Vérifie les statuts dans l'Atelier** : onglet **Commandes**, section **Sur le site**. Le bandeau orange rappelle que le site n'applique pas encore ces statuts. Chaque produit doit avoir le statut et le nombre de sachets attendus ; règle la **réserve hors site** (Réglages › Articles) si tu gardes des sachets pour la ferme.
3. **Mets `STOCK_ACTIF` à `oui`** : éditeur Apps Script › ⚙️ **Paramètres du projet** › **Propriétés du script** › **Ajouter une propriété** : `STOCK_ACTIF`, valeur `oui`, puis **Enregistrer**. Pas besoin de nouvelle version du déploiement : la propriété est lue à chaque commande. Dès cet instant, chaque commande réserve ses sachets.
4. **Publie le site** : fusion de la branche dans `main`.

Pour revenir en arrière : supprime `STOCK_ACTIF`. Les commandes repartent comme avant et le site reprend `DISPONIBILITE_SECOURS` (en une minute au plus, le temps du cache).

#### Vérifier le lot 5

1. Onglet **Commandes** de l'Atelier : le bandeau est vert (« Le site suit le stock de Marseille »).
2. Sur `https://dedjo.com/commande` : les produits épuisés à Marseille affichent « Victime de son succès ! Reviens bientôt… », ceux jamais entrés en stock « Bientôt disponible ». Un changement de stock met jusqu'à deux minutes à apparaître (cache d'une minute sur Netlify, plus une minute dans le navigateur).
3. Passe une vraie commande d'un sachet : elle apparaît dans **Réservations ouvertes**, et le nombre de sachets commandables du produit baisse d'un. **Commande annulée** la libère ; ou **Remise au client** sort le sachet du stock et coche « Livrée » dans le classeur des commandes.
4. Sur ton ordinateur, les trois cas du brief : `npm run atelier:local -- --stock-actif` (site relié au stock : La Forêt affiche « Victime… », une commande de 9 Cabosse est refusée proprement), puis `npm run atelier:local` (sans `STOCK_ACTIF` : le site se comporte comme aujourd'hui).
5. Tests : `npm run test:atelier`, la fin doit afficher `# fail 0`.

### Lot 6 : planification de production

Quand un produit atteint sa limite à Marseille, l'Atelier prépare la production du week-end :

- **Onglet Production** (bouton calendrier de l'en-tête, à côté de Réglages ; la barre du bas ne change pas). Dans la vue Stock, un produit à renflouer porte le lien **Planifier une production**.
- **Productions** : les produits des deux familles du catalogue (viennoiseries, feuilletés), d'abord ceux **à renflouer** (disponible à Marseille inférieur ou égal à la limite : le seuil Marseille du produit, sinon la limite des réglages), du plus urgent au moins urgent, avec les badges « Rupture » (0) et « À renflouer ». Pour chacun : « 1 production → N sachets » et un pas à pas de 0 à 9. Une production, c'est une pâtée d'un seul produit.
- **Quand** : premier jour (le prochain samedi), **d'une traite** (1 à 4 jours) ou **en deux temps** (2 à 5 jours : la veille, puis le jour J), avec un début et une fin au plus tard par jour.
- **Organigramme**, calculé dans le navigateur : résumé par jour (horaires, temps sur place, temps de travail), avertissements (plage dépassée, congélateur plein, pâte levée plus de 18 h au froid), valeurs « À confirmer », puis un **diagramme de Gantt** par jour (poste, une ligne par production, garnitures comprises, et « Toi » occupé ou libre ; touche un bloc pour ses horaires). Jamais deux tâches à la fois sur toi, le pétrin, le laminoir ou le feu ; jamais plus de productions au congélateur que de places, jusqu'à leur mise en sachet.
- **Feuille de route** à cocher, jour par jour, avec une note utile par étape et les créneaux libres. Le plan (productions, jours, coches) est enregistré dans ton classeur au plus une fois par seconde : tu le retrouves sur tous tes appareils. Un plan d'un week-end passé repart au prochain samedi, coches vidées.
- **Enregistrer la production** : un lot par produit et par jour de congélation. Chaque ligne ouvre le formulaire de production habituel, pré-rempli (produit, sachets, fabrication = jour de congélation, Marseille, note « Production planifiée », matières par la recette). Une fois enregistrée, la ligne affiche « Enregistré · lot … ».
- **Réglages › Production** : limite, places au congélateur, heures avant mise en sachet, pâtées de viennoiseries (pièces, pâte par pièce, poids de pâte par produit, mains libres) et de feuilletés, durées des étapes, poste, garnitures. On les saisit, ou on les **colle depuis la maquette** (« Copier les réglages ») : ils sont vérifiés avec un aperçu, puis enregistrés. Badge « à confirmer » sur les valeurs encore incertaines ; une valeur modifiée à la main ne l'est plus.

**Les réglages de production sont du savoir-faire** : ils vivent seulement dans l'onglet `Production` de ton classeur Stock, comme les recettes. Le code n'en contient aucun : sans réglages, l'onglet Production te demande de les renseigner.

Le script crée seul, au premier appel après sa mise à jour, l'onglet `Production` (Clé, Valeur, Modifiée le, Remplacée le) : une ligne `reglages` par enregistrement (la précédente est close, jamais effacée), et une seule ligne `plan`, mise à jour sur place. Ces écritures ne touchent ni le stock ni son cache.

#### Mettre en service le lot 6

1. **Le script d'abord** : recolle **tout** `apps-script/Stock.gs` dans l'éditeur (`Code.gs` ne change pas), 💾 Enregistrer, puis **nouvelle version** du déploiement.
2. **Puis le site** : fusion de la branche dans `main`. Dans l'autre ordre, l'onglet Production afficherait « Action inconnue. ».
3. **Mise en route** :
   - dans la maquette « Stock Dedjo » : Production › Réglages de production › **Copier les réglages** ;
   - dans l'Atelier : Réglages › Production › **Coller les réglages de la maquette**, vérifie l'aperçu, puis **Enregistrer ces réglages** ;
   - si tu le souhaites, règle un seuil Marseille par produit (Réglages › Articles) ; sinon la limite des réglages de production s'applique.

#### Vérifier le lot 6

1. Ouvre l'Atelier : le classeur Stock a maintenant l'onglet `Production`, vide.
2. Onglet Production (bouton calendrier) : « Renseigne d'abord tes réglages de production ». Colle tes réglages : la ligne `reglages` apparaît dans l'onglet `Production`.
3. Choisis une production : l'organigramme et la feuille de route s'affichent. Coche une étape, recharge la page : la coche est gardée (ligne `plan` du classeur).
4. Sur ton ordinateur, l'acceptation complète avec des données inventées : `npm run atelier:local -- --production` (Lune 3, Rose 0, Montagne 2, Cabosse 10 à Marseille, sans réglages), puis colle les réglages inventés du § 6 de `LOT-6-planification.md` dans Réglages › Production et déroule le § 8.
5. Tests : `npm run test:atelier` et `npm run test:planification`, chacun doit finir par `# fail 0`.

### Arrivée à la ferme, et deux beurres

- **Arrivée à la ferme** (remplacée au lot 7 par la case Ferme et la carte « À ranger » ; site seulement, le script ne change pas) : un envoi fait baisser Marseille tout de suite et met les sachets « En route ». Quand ils sont arrivés, onglet Ferme › **Valider l'arrivée à la ferme** : les quantités en route sont pré-remplies (corrige-les si tout n'est pas arrivé, le reste reste en route), puis elles passent dans le congélateur de la ferme, n° de lot conservés. C'est un transfert « En route » → « Ferme » noté « Arrivée à la ferme » dans le journal. Au passage suivant, ces sachets font partie du stock attendu : compte-les avec le reste et ne les ajoute pas une seconde fois.
- **Beurre de tourage et beurre plaquette** : le catalogue initial de `Stock.gs` a maintenant deux beurres, `mp-beurre` « Beurre de tourage » et `mp-beurre-plaquette` « Beurre plaquette ». Cela ne sert qu'à un classeur neuf : **rien à redéployer** pour ton classeur actuel, fais-le dans l'Atelier.
  1. Réglages › Articles › **Beurre** › Modifier : renomme-le « Beurre de tourage » (ses lots et les recettes qui l'utilisent suivent).
  2. Réglages › Articles › **Nouvel article** : matière première « Beurre plaquette », en kg (son identifiant sera `mp-beurre-plaquette`, le même que le catalogue initial : pas de doublon si tu relances un jour `initialiserStock`).
  3. Si un lot reçu comme « Beurre » était en fait de la plaquette : sors-le de « Beurre de tourage » (Sortie › Autre, note « reclassé en plaquette ») et refais sa réception en « Beurre plaquette » avec le même n° de lot et la même DDM.
  4. Dans tes recettes (Réglages › Articles › le produit › Recette), remplace le beurre par le bon des deux là où c'est de la plaquette.

### Bouchées apéritives (décembre 2026)

Deux nouveaux produits, `foret-bouchees` « Bouchées La Forêt » et `montagne-bouchees` « Bouchées La Montagne » : sachets de 15 à 20 bouchées à 10 €, famille « feuilletés » (DDM de 2 mois), comptés comme des sachets pour la livraison offerte. Dans cet ordre :

1. **Script d'abord** : recolle `Code.gs` **et** `Stock.gs`, puis **Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer**. Si le site part avant, une commande de bouchées est refusée (« Produit inconnu dans le panier »).
2. **Classeur Stock** : lance **`initialiserStock`**. Sur ton classeur déjà rempli, c'est sans risque : il n'ajoute que les articles absents (comparés par id), en fin d'onglet « Articles », et ne touche ni aux lignes existantes, ni aux lots, ni aux mouvements (vérifié par les tests : `npm run test:atelier`). Les bouchées prennent les codes lot 9 et 10 ; si un de ces codes sert déjà (code changé dans Réglages), le premier nombre libre. ⚠️ Il ajoute aussi les autres articles du catalogue initial qui manqueraient : « Beurre plaquette » (`mp-beurre-plaquette`) si tu ne l'as pas encore créé (voir « Arrivée à la ferme, et deux beurres » : il ne reste alors qu'à renommer « Beurre » en « Beurre de tourage »).
3. **Atelier › Réglages › Articles** : pour chaque bouchée, confirme le **code lot** (celui imprimé sur l'étiquette), et règle les seuils de Marseille et de la ferme. « Pièces par sachet » vaut 15 (le bas de la fourchette) : c'est ce chiffre que l'Atelier affiche.
4. **Site** : publie-le. Les bouchées apparaissent sur l'accueil, la page `/bouchees-aperitives`, la page Commande, et dans les onglets Stock (Marseille et ferme) de l'Atelier.
5. **Onglet « Commandes »** : les colonnes « Bouchées La Forêt (sachets) » et « Bouchées La Montagne (sachets) » apparaissent en fin de ligne à la première commande. Rien à archiver.

Avec `STOCK_ACTIF` à `oui`, une bouchée reste « Bientôt disponible » sur le site tant qu'aucune production n'est saisie à Marseille. Sans `STOCK_ACTIF`, le site suit `DISPONIBILITE_SECOURS` (les bouchées y sont commandables).

La planification de production (onglet Production) ne propose pas encore les bouchées : elles n'ont ni famille ni rendement dans `src/atelier/production.ts` et les réglages de production.

### Lot 7 : stock en saisie directe

Le stock se tient comme on le dit à voix haute : « à Marseille il y a 16 Lune », « à la ferme il en reste 4 ». L'Atelier calcule les mouvements, avec leurs n° de lot, et rien ne s'efface.

- **Onglet Stock** : une carte « Produits » avec deux cases chiffrées par produit, **Marseille** et **Ferme**, leurs totaux en en-tête, le bouton **Passage à la ferme**, puis la ligne **Caisse de la ferme** et son solde. Les matières et les emballages n'y sont plus : on ne tient plus leurs quantités. La barre du bas n'a plus que Stock, Commandes et Journal.
- **Case Marseille** : « Nouveau stock », pré-rempli. Une **hausse** est une nouvelle production (fabrication, DDM, n° proposé, et les **n° de lot des matières** tapés à la main, liste tirée de la recette) ou une correction de compte. Une **baisse** est une vente directe, une dégustation, une perte ou une correction ; elle sort la DDM la plus proche d'abord. Les commandes du site se retirent toutes seules.
- **Case Ferme** : « Il en reste » et « Livrés ». Une livraison passe de Marseille à la ferme, n° de lot conservés. La baisse est vendue, sauf les sachets « perdus » ou une **erreur de compte**. **Passage à la ferme** fait tous les produits d'un coup, avec l'encaissé facultatif et un récapitulatif avant de valider.
- **Caisse de la ferme** : solde = ventes constatées − encaissements, **depuis le début** (anciens passages compris) : « Reste à percevoir », « À jour » ou « Trop perçu ». **Saisir un encaissement** l'ajuste sans toucher au stock. L'export CSV donne la caisse et le détail par produit.
- **Commandes du site** (avec `STOCK_ACTIF`) : les sachets sortent de Marseille **dès la commande**, sous l'opération `cmd-D-xxxx`, statut `sortie` dans l'onglet `Reservations`. Onglet Commandes › **À livrer** : **Livrée** coche « Livrée » sans toucher au stock ; **Annulée** remet les sachets sur leurs lots. Les commandes passées avant le lot 7 (« Ancienne : rien n'est encore sorti ») se livrent ou s'annulent comme avant.
- **À ranger** : s'il reste des sachets « En route », une carte les fait arriver à la ferme ou revenir à Marseille.
- **Journal** : filtres Tout, Productions, Livraisons, Ventes (commandes, ferme, ventes directes), Pertes et corrections, Caisse ; chaque entrée montre ses n° de lot, les matières d'une production, l'état d'une commande.
- **Planification** (lot 6) : « Enregistrer la production » ouvre la case Marseille du produit en production, pré-remplie avec le stock actuel plus les sachets prévus.

Les n° de lot des matières tapés à la production deviennent des lots à quantité 0, liés au lot produit : le rappel les retrouve. Ils ne vont jamais dans les journaux d'exécution, et les montants de la caisse n'apparaissent que dans l'Atelier, jamais dans `stock.dispo`.

#### Mettre en service le lot 7

1. **Le script d'abord** : recolle **tout** `apps-script/Stock.gs` dans l'éditeur, 💾 Enregistrer, puis **Déployer > Gérer les déploiements > ✏️ > Version : Nouvelle version > Déployer**. `Code.gs` ne change pas. La colonne `corrige` de l'onglet `PassagesDetail` se crée seule au premier appel.
2. **Puis le site, tout de suite après** : fusion de la branche dans `main` et déploiement Netlify. Entre les deux, l'ancien onglet Commandes ne montrerait pas les nouvelles commandes `sortie`, et les cases du stock répondraient « Action inconnue. ».
3. **Mise en route dans l'Atelier** :
   - s'il reste des sachets « En route », range-les avec la carte **À ranger** ;
   - livre ou annule les anciennes réservations ouvertes, comme avant ;
   - vérifie le solde de la **Caisse de la ferme** : il reprend tous les passages déjà saisis ; un encaissement oublié se saisit avec **Saisir un encaissement**, une saisie fausse s'annule dans le journal ;
   - vérifie une production avec deux matières tapées, puis le rappel sur l'une d'elles.

#### Vérifier le lot 7

1. Onglet Stock : les deux colonnes Marseille et Ferme, leurs totaux, la ligne Caisse de la ferme. Touche une case Marseille, monte la valeur de 1 en « Correction de compte », enregistre : le journal affiche « Correction de compte », et l'annuler remet la valeur.
2. Sur ton ordinateur, l'acceptation complète avec des données inventées : `npm run atelier:local -- --saisie-directe` (congélateurs vides, `STOCK_ACTIF` à « oui », une recette de Lune inventée), puis déroule le § 9 de `docs/atelier/LOT-7-saisie-directe.md` sur `http://localhost:8888/atelier` (commande du site : `http://localhost:8888/commande`).
3. Tests : `npm run test:atelier` et `npm run test:planification`, chacun doit finir par `# fail 0`.

### Les propriétés du stock

| Propriété | Valeur |
|---|---|
| `STOCK_SECRET` | la valeur générée au point 2 ; même valeur que `STOCK_SHARED_SECRET` sur Netlify (lot 2) |
| `STOCK_SPREADSHEET_ID` | remplie par `initialiserStock` : l'identifiant du classeur Stock |
| `STOCK_ACTIF` | `oui` au lot 5 seulement : les commandes réservent leurs sachets |
| `STOCK_VERSION` | gérée automatiquement : change à chaque écriture, pour rafraîchir le cache |

### Comment le stock est tenu

- **Aucune quantité n'est écrite dans le classeur** : le stock d'un lot à un emplacement est la somme de ses mouvements non annulés. Ne modifie pas l'onglet `Mouvements` à la main : passe par l'Atelier.
- **Rien ne s'efface** : une saisie erronée s'annule (colonne « Annulé »). L'annulation est refusée si le stock a déjà servi, par exemple un transfert déjà vendu : il faut alors corriger par une nouvelle saisie.
- **N° de lot d'un produit fini** : code lot + date de fabrication `JJMMAA` + mois et année de DDM `MMAA`. La Lune fabriquée le 12/09/2026, DDM le 12/01/2027 : `11209260127`. Une production au même n° s'ajoute au lot existant.
- **N° de lot d'une réception** : celui du fournisseur, sinon `R` + `JJMMAA` + `-` + 3 lettres de l'article (`R150926-FAR`).
- **Ordre de sortie** : toujours le lot dont la DDM est la plus proche, puis la fabrication la plus ancienne.
- **Saisie directe** (lot 7) : la nouvelle valeur d'une case devient des mouvements datés, par lot. Si le stock a changé pendant que la feuille était ouverte (commande du site, autre appareil), la saisie est refusée plutôt que mal calculée.
- **Commandes du site** (lot 7, avec `STOCK_ACTIF`) : les sachets sortent de Marseille dès la commande ; « Livrée » ne touche plus au stock, « Annulée » les remet sur leurs lots.
- **Écritures sûres** : sous le même verrou que les commandes. Une saisie qui rendrait un lot négatif est refusée en entier. Une saisie envoyée deux fois (réseau coupé à la ferme, double appui) n'est enregistrée qu'une fois.
- **Statuts du site**, calculés sur Marseille seulement : `disponible` (au moins 1 sachet hors réservations et réserve hors site), `victime` (plus rien, mais déjà entré en stock à Marseille), `bientot` (jamais en stock). La réponse publique ne contient que ces statuts.

### Actions du script (pour la fonction Netlify du lot 2)

Toutes passent par `doPost` avec `{ action, secret, … }` ; les écritures portent un `idOperation` généré par le navigateur.

| Action | Rôle |
|---|---|
| `stock.dispo` | statuts du site par produit, et `actif` (valeur de `STOCK_ACTIF`) |
| `stock.etat` | catalogue, emplacements, lots et quantités, commandes à livrer (`sortie` avec leurs lots, ou `ouverte`), 300 derniers mouvements groupés par opération, passages et solde progressif, `caisse`, n° de lot connus des matières |
| `stock.operation` | `type` : `production`, `reception`, `sortie`, `envoi` (Marseille vers « En route »), `transfert` (livraison d'un lot, « À ranger »), `inventaire` |
| `stock.valeur` | lot 7 : `{ article, attendu, valeur, nature }` à Marseille ; hausse `production` (fabrication, DDM, n° de lot, `matieres` : n° tapés) ou `correction` ; baisse avec pour `nature` un motif de sortie (vente directe, dégustation, perte) ou `correction` |
| `stock.ferme` | lot 7 : `{ produits: { id: { attendu, reste, livres, perdus, erreurCompte } }, encaisse }` ; livraisons, ventes, pertes et corrections en une opération ; avec `apercu: true`, le récapitulatif sans rien écrire |
| `stock.passage` | passage à la ferme d'avant le lot 7 (toujours accepté, plus utilisé par l'Atelier) |
| `stock.encaissement` | compléter l'encaissé d'une mise à jour ; sans `passage`, encaissement seul (lot 7) |
| `stock.commande` | `decision` : `remise` (« Livrée » cochée ; ancienne commande : sortie du stock) ou `annulee` (sachets remis sur leurs lots, ou libérés) |
| `stock.annuler` | annuler une opération du journal |
| `stock.catalogue` | articles (dont la réserve hors site) et emplacements |
| `stock.lot` | fiche d'un lot : historique, arbre amont, aval transitif, blocage, lots à proposer au blocage |
| `stock.journal` | journal par page, avec `recherche`, et `filtre` (lot 7 : `productions`, `livraisons`, `ventes`, `pertes`, `caisse`) ou `genre` |
| `stock.import` | reprise du CSV « Stock par lot » exporté par la maquette |
| `stock.recette` | lot 3 bis : `{ article, rendement, composants: [{ article, quantite }] }` ; l'ancienne recette est close, jamais effacée |
| `stock.blocage` | lot 3 bis : `{ lots, decision: "bloque" \| "leve", motif, note }` (bloquer : motif obligatoire ; lever : note obligatoire) |
| `stock.rappel` | lot 3 bis : `{ lot }` ; amont, aval, clients livrés (coordonnées lues à la demande, jamais en cache), ventes à la ferme, résumé |
| `stock.registre` | lot 3 bis : `{ du, au }` ; une ligne par couple (lot fabriqué, lot consommé), niveaux compris |
| `stock.production` | lot 6 : `{ reglages, plan }` en vigueur dans l'onglet Production (`null` si absents), lus sans cache |
| `stock.production.reglages` | lot 6 : `{ reglages }` validés ; nouvelle ligne, la précédente close (rien si identiques) |
| `stock.production.plan` | lot 6 : `{ plan }` validé ; une seule ligne, mise à jour sur place |

### Dépannage du stock

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Accès refusé. » sur une action du stock | `STOCK_SECRET` absent, trop court, identique à `SHARED_SECRET`, ou différent de `STOCK_SHARED_SECRET` (Netlify) | Point 2, puis nouvelle version du déploiement |
| « Le classeur Stock n'est pas encore créé… » | `initialiserStock` jamais lancé | Point 3 |
| « Onglet … introuvable » ou « en-têtes inattendus » | Onglet renommé, ou en-têtes modifiés à la main | Rétablir le nom ou les en-têtes, puis relancer `initialiserStock` |
| « STOCK_SPREADSHEET_ID ne correspond à aucun classeur… » | Classeur supprimé, ou propriété mal recopiée | Restaurer le classeur depuis la corbeille du Drive, ou corriger la propriété |
| « Erreur interne (STK-…) » | Erreur inattendue du script | Menu **Exécutions** : cherche ce code. Le journal ne contient jamais de quantité ni de lot |
| « Le stock est occupé, réessaie dans un instant. » | Une autre écriture ou une commande est en cours | Réessayer : la saisie ne sera pas enregistrée deux fois |
| Avec `STOCK_ACTIF` à `oui`, toutes les commandes échouent en « Erreur interne » | Classeur Stock inaccessible | Supprimer `STOCK_ACTIF` le temps de corriger : les commandes repartent comme avant |
| `/api/dispo` répond `{"actif":false}` avec une erreur 503 | Variable manquante sur Netlify, `STOCK_SHARED_SECRET` ≠ `STOCK_SECRET`, ou lot 1 pas encore déployé | Netlify : **Logs > Functions > dispo**, la ligne « Atelier DSP-… » donne la raison |
| « L'Atelier n'est pas encore configuré (ATL-CONF-…) » | `STOCK_ACCESS_CODE` (moins de 16 caractères) ou `STOCK_SESSION_SECRET` (moins de 32) manquant ou trop court | Lot 2, point 3, puis redéployer |
| « Le script refuse l'accès au stock : vérifie STOCK_SHARED_SECRET » | `STOCK_SHARED_SECRET` (Netlify) ≠ `STOCK_SECRET` (script) | Recopier exactement la même valeur, puis redéployer |
| « Trop d'essais, réessaie dans quelques minutes. » | 5 codes faux en 15 minutes depuis cette connexion | Attendre 15 minutes |
| « Connexion impossible pour le moment (ATL-BLOBS-…) » | Netlify Blobs indisponible : la connexion est refusée plutôt que laissée sans limite | Réessayer plus tard ; consulter **Logs > Functions > atelier-connexion** |
| « Action inconnue. » sur une recette, un blocage, un rappel ou le registre | Site publié avant le script du lot 3 bis | Recoller `Stock.gs` et publier une nouvelle version du script |
| « Stock insuffisant … Les lots bloqués ne sont pas utilisés. » | Le stock restant est bloqué | Lever le blocage si le lot est sûr, sinon le sortir en « Perte » ou « Retour fournisseur » |
| « Une préparation reste au labo. » | Envoi, transfert ou vente d'une préparation | Une préparation se consomme dans une production ; seule une sortie « Perte » ou « Autre » est possible |
| « Trop de niveaux de préparations : 3 au plus… » | Une préparation faite d'une préparation, elle-même faite de deux autres niveaux | Saisir la préparation intermédiaire à partir de matières |
| « Compte aussi … : mets 0 s'il n'en reste plus. » | Un produit présent au congélateur n'a pas été compté | Saisir son compte, 0 compris |
| « Le passage doit être daté après le dernier… » | Date d'un passage antérieure au dernier passage : l'attendu est le stock actuel, le rapprochement serait faux | Dater après le dernier passage ; si c'est le dernier qui est faux, l'annuler et le ressaisir |
| « Date et heure invalides. » | Date du passage à plus de 10 minutes dans le futur, ou à plus de 400 jours | Corriger la date et l'heure (heure du téléphone comprise) |
| « compte supérieur au stock attendu, vérifie le passage précédent » | Un ajout oublié au passage précédent, ou une erreur de compte | Vérifier le passage précédent ; le passage s'enregistre quand même |
| « Le stock de … à … a changé entre-temps (… → …) : vérifie et recommence. » | Une commande du site ou un autre appareil a changé le stock pendant que la feuille était ouverte | Ferme la feuille et rouvre-la : elle repart du stock actuel |
| « … : compte supérieur au stock attendu, vérifie la dernière livraison. » | Une livraison oubliée, ou une erreur de compte | La mise à jour s'enregistre avec une correction ; si c'est une livraison oubliée, annule-la dans le journal, saisis la livraison, puis le compte |
| « Indique le montant encaissé. » | Encaissement seul vide ou à 0 | Saisir le montant remis par la caisse de la ferme |
| Solde de la caisse inattendu | Il court depuis le début et reprend les passages d'avant le lot 7 | Caisse de la ferme : la liste des ventes et encaissements, avec le solde après chacun ; encaissement oublié → **Saisir un encaissement** ; saisie fausse → l'annuler dans le journal |
| « Action inconnue. » en touchant une case du stock ou au passage à la ferme | Site publié avant le script du lot 7 | Recoller `Stock.gs` et publier une nouvelle version du script |
| Le site garde l'ancienne disponibilité alors que `STOCK_ACTIF` est à `oui` | `/api/dispo` ne répond pas (le site se rabat sur `DISPONIBILITE_SECOURS`), ou cache encore valable | Attendre deux minutes ; sinon Netlify : **Logs > Functions > dispo**, ligne « Atelier DSP-… » |
| Un produit en stock affiche « Victime de son succès » | Tout le stock de Marseille est réservé, gardé en réserve hors site ou dans des lots bloqués | Atelier › Commandes › **Sur le site** : le nombre commandable ; remettre ou annuler les commandes, baisser la réserve, lever le blocage |
| Commande refusée « … est victime de son succès » alors que le produit est affiché disponible | Le panier dépasse le nombre commandable (le site ne connaît pas les quantités) | Normal : le client retire le produit ou en prend moins |
| « Stock insuffisant … » à la remise d'une ancienne commande (d'avant le lot 7) | Les sachets réservés ne sont plus à l'emplacement choisi (vendus, transférés) | Choisir un autre emplacement dans la fiche, ou saisir d'abord la production ou le transfert |
| « Coche « Livrée » à la main dans le classeur des commandes. » | La commande n'a pas été trouvée dans l'onglet « Commandes » (ligne déplacée ou renommée) | Cocher « Livrée » à la main ; la sortie du stock, elle, est faite |
| « Action inconnue. » dans l'onglet Production | Site publié avant le script du lot 6 | Recoller `Stock.gs` et publier une nouvelle version du script |
| « Renseigne d'abord tes réglages de production » | Aucun réglage dans l'onglet `Production` | Réglages › Production › Coller les réglages de la maquette |
| « Réglages : « … » doit être … » au collage | Une valeur manque ou est hors bornes (nombre négatif, places au congélateur hors de 1 à 6, plus de 50 ko…) | Corriger dans la maquette, recopier, recoller |
| « Les réglages enregistrés ne sont pas lisibles » | La ligne `reglages` de l'onglet `Production` a été modifiée à la main | Recoller les réglages depuis la maquette (une nouvelle ligne remplace l'ancienne) |
| « Plan pas encore enregistré. » sous l'organigramme | Réseau coupé ou stock occupé | « Réessayer » ; le plan reste affiché tel quel |
| « Ça dépasse ta plage horaire… » ou « Congélateur plein… » | Trop de productions pour les jours choisis | Ajouter un jour, élargir les horaires, ou étaler sur deux week-ends |

### Sécurité du stock

- Le classeur Stock n'est jamais partagé, et son identifiant n'est que dans les propriétés du script. Les recettes et les réglages de production (savoir-faire) n'existent que là : jamais dans le dépôt, les tests, les exemples ou les journaux. Les messages de refus des réglages citent le nom d'une valeur, jamais la valeur elle-même.
- Les coordonnées des clients d'un rappel sont lues à la demande dans l'onglet « Commandes », seulement pour les commandes remises avec un lot concerné, et ne sont ni mises en cache ni journalisées.
- Le secret du stock est distinct de celui des commandes, et comparé en temps constant.
- Les journaux d'exécution ne contiennent ni quantité, ni lot, ni montant : une erreur inattendue n'y laisse qu'un code.
- Le site public ne reçoit que les statuts `disponible`, `victime` et `bientot` : jamais de quantité, de lot, de date, ni rien sur la ferme ou la caisse. La fonction `dispo` refiltre la réponse du script : seuls ces trois mots peuvent passer.
- L'Atelier s'ouvre avec un code d'accès, comparé en temps constant. Après 5 codes faux en 15 minutes, la connexion est bloquée ; le compteur, dans Netlify Blobs, ne garde qu'une empreinte de l'adresse IP, jamais l'adresse elle-même ni le code saisi.
- Le cookie de session est signé, illisible par le JavaScript de la page (`HttpOnly`), envoyé seulement en HTTPS (`Secure`) et seulement depuis dedjo.com (`SameSite=Strict`). Chaque écriture exige en plus l'en-tête `X-Atelier: 1`.
- Les routes `/api/atelier*` ne sont jamais mises en cache ni indexées, et n'acceptent qu'une liste fermée d'actions du script.
