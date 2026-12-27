# Écran d'accueil du foyer

[English version](accueil.en.md)

Une page pour le téléphone, à l'adresse `/home/` de Hearthold : les rendez-vous des 7 prochains jours, les tâches, les échéances des 30 jours et des liens vers vos applications. Aucune IA n'intervient, sauf si vous allumez l'assistant, et rien ne peut y être modifié. Éteint par défaut.

```json
"home": {
  "enabled": true,
  "public_url": "https://hearthold.example.org",
  "state_dir": "/data/home",
  "links": [{ "name": "Papiers", "url": "https://paperless.example.org" }]
}
```

`public_url` est l'adresse HTTPS de Hearthold vue du téléphone. **HTTPS est obligatoire** : sans lui, le navigateur refuse de garder la clé.

`"budget": true` ajoute la page Budget : dépensé et reçu, les six derniers mois, où va l'argent, et ce qui dépasse le budget prévu ou l'habitude (25 % et 20 € de plus que la moyenne, à partir de trois mois complets). Des totaux par catégorie, jamais une opération. Seuls les téléphones reliés avec `--household` le voient. C'est éteint par défaut, car un écran de téléphone se montre facilement. Les catégories masquées comptent dans le total, sans être nommées.

**Au début, la maison est vide** : l'accueil propose de commencer de zéro (un premier papier, un rendez-vous, un abonnement) ou d'emmener vos données de Google, d'Apple ou d'ailleurs. Rien n'oblige à importer, et vous pouvez le faire plus tard, dans Maison. Ces deux choix disparaissent au premier papier rangé ou au premier rendez-vous proche.

## Ajouter un papier depuis le téléphone

`"deposit": true` permet à **certains** téléphones d'envoyer des papiers dans Paperless : photo d'une ou plusieurs pages (réunies en un PDF sur le téléphone), fichier déjà présent ou, sur Android, menu « Partager » une fois l'écran installé. C'est éteint par défaut.

1. Dans Paperless, créez un utilisateur à part qui a **seulement** le droit d'ajouter des documents et de voir ses tâches, puis son jeton d'API.
2. Donnez ce jeton dans `HEARTHOLD_PAPERLESS_DEPOSIT_TOKEN` (ou `HEARTHOLD_PAPERLESS_DEPOSIT_TOKEN_FILE`). Hearthold refuse de démarrer si c'est le même que le jeton de lecture ou celui du tri.
3. Reliez le téléphone avec `--deposit` : `hearthold home pair --household --deposit --config …`. Un téléphone déjà relié ne gagne pas ce droit : reliez-le de nouveau.

- **L'IA reste en lecture seule** : aucun outil MCP ne reçoit ce jeton, ni ne peut ajouter un papier.
- **Un scan propre** : la feuille photographiée est trouvée, redressée, mise au format A4 et blanchie, ombres comprises. Vous voyez la page avant de la garder, en couleur, en noir et blanc ou en photo, et vous pouvez déplacer les quatre coins au doigt. Tout se fait sur le téléphone. Une feuille blanche sur une table claire n'est pas trouvée : placez alors les coins, ou posez-la sur un fond foncé.
- PDF, JPEG, PNG, WebP et TIFF, 30 Mo au plus, 60 envois par heure et par téléphone. Le type est vérifié sur le contenu.
- Hearthold ne garde pas le fichier sur son disque. Le journal d'audit note le téléphone, le type et la taille, pas le nom.
- Rien ne part d'un « Partager » sans un appui sur « Envoyer » : un site malveillant pourrait imiter ce menu.
- Le téléphone n'apprend que l'état de ses propres envois. Un membre ne sait pas si quelqu'un d'autre avait déjà ajouté le même papier.
- Avec des membres, un papier qui vient d'arriver n'est attribué à personne : il leur reste caché tant que vous ne l'avez pas classé ([membres.md](membres.md)).
- Dans Paperless, un papier ajouté par l'API appartient au compte qui l'envoie : le compte de lecture ne le voit pas. Créez un workflow Paperless (déclencheur « début de la consommation ») qui retire ce propriétaire. **Un papier sans propriétaire est visible de tous les comptes Paperless qui ont le droit de voir les documents**, jusqu'à ce que vous lui en donniez un.

## Poser une question à la maison (assistant)

`"assistant": true` ajoute un champ « Posez une question à la maison ». C'est éteint par défaut, et Hearthold n'impose aucun modèle :

```json
"llm": { "url": "http://ollama:11434/v1", "model": "le-modèle-choisi", "at_home": true },
"home": { "enabled": true, "assistant": true, "assistant_tokens_per_day": 150000 }
```

La clé éventuelle va dans `HEARTHOLD_LLM_KEY`. Le modèle doit savoir appeler des outils.

- **Ce qui part vers le modèle** : la question, et ce que les outils ont trouvé, après les [règles de confidentialité](confidentialite.md) et le cloisonnement par membre. Les papiers confidentiels ne partent pas ; IBAN et numéros longs sont masqués, même tapés dans la question.
- **`at_home: true`** affiche « rien ne sort de la maison ». Ne le mettez que si le modèle tourne vraiment chez vous : une passerelle locale peut tout transmettre à un service extérieur, et Hearthold ne peut pas le savoir.
- **Service extérieur** : lisez ses conditions (entraînement sur vos données, conservation, pays) avant de le choisir.
- **Lecture seule** : l'assistant n'a aucun outil qui écrit, même si les rappels sont permis à une autre IA. Le budget ne lui est ouvert qu'avec `"budget": true`, sur les téléphones du foyer. Avec `"budget": "screen"`, la page s'affiche et l'assistant n'en sait rien : c'est le réglage de la box. Dans les deux cas, seul un téléphone relié après ce réglage montre le budget (les autres sont à relier à nouveau). Ce réglage ne concerne que l'application : une IA branchée par MCP suit les règles de confidentialité des finances.
- **Pas de facture surprise** : la limite du jour vaut pour tout le foyer et tient après un redémarrage. En plus, 30 questions par heure et par téléphone.
- Sous chaque réponse : les papiers montrés à l'IA. La conversation n'est gardée ni sur le téléphone ni sur la box ; le journal d'audit note les outils appelés, avec leurs mots de recherche.
- Une IA peut se tromper : ouvrez le papier avant de payer ou de signer.

### Expliquer un courrier

Avec l'assistant et les papiers allumés (`"papers": true`), un papier ouvert sur le téléphone a un bouton « Expliquer ce courrier » : qui écrit et pourquoi, ce qu'on vous demande, avant quand. Rien n'est envoyé avant d'avoir touché ce bouton.

- **Mêmes règles que pour les questions** : un papier confidentiel n'est pas montré à l'IA, les numéros longs sont masqués, la limite du jour est commune.
- **Vérifié sur le papier** : un nombre ou une date que le courrier ne contient pas n'est pas affiché. Un lien, un numéro de téléphone, une adresse e-mail ou un compte ne l'est jamais, même s'il y est : c'est ce qu'une arnaque voudrait vous faire suivre. Quand une partie est écartée, l'écran le dit.
- **Signes d'arnaque** : un code ou un mot de passe demandé, une carte cadeau à acheter, un « compte sécurisé », un coursier qui vient chercher la carte, une adresse qui imite un service public ou La Poste, un proche au « nouveau numéro » qui veut de l'argent. L'écran alerte alors, et ne liste rien de ce que le papier réclame. Il signale à part un nouveau compte bancaire à payer. **Sans alerte, un papier peut quand même être faux** : ces signes sont peu nombreux, pour ne pas accuser un vrai courrier.
- Ce contrôle ne voit pas tout, par exemple une phrase fausse sans aucun chiffre.
- L'IA peut quand même se tromper : vérifiez sur le papier avant de payer ou de répondre. Elle ne dit jamais qu'un courrier est authentique.

## Lire ses papiers

`"papers": true` ajoute la page « Papiers » : les derniers arrivés, une recherche, la première page et le fichier. La box le règle seule. Ailleurs, c'est éteint par défaut.

- **Mêmes règles que pour l'IA** : un papier que vos [règles de confidentialité](confidentialite.md) gardent n'apparaît pas ici, la page dit seulement combien elle en cache. Pour le lire, ouvrez Paperless.
- Un scan sans texte lisible et sans type reconnu, ou un texte trop long pour être jugé en entier, garde son titre mais n'ouvre pas son fichier.
- Un membre ne voit que les papiers qui lui reviennent.
- Le fichier passe par la box sans y être copié. S'il est ouvert ou enregistré sur le téléphone, il suit les réglages du téléphone.

## Vigie : la maison est-elle bien gardée ?

Sur les téléphones de tout le foyer, la page « Vigie » dit ce qu'il y a à faire, ou que tout va bien : l'état de la box, et les appareils qui ne servent plus depuis 60 jours. « Couper l'accès » ferme la maison à un appareil perdu ou inconnu, tout de suite, en deux touches. Le téléphone d'un seul membre n'a pas cette page.

Elle compte aussi, sur 7 jours, les papiers montrés à une IA et ceux qui lui ont été cachés, dit où tourne l'IA de l'appli et liste les appareils reliés. Elle lit le journal d'audit (`audit.file`) : sans journal, elle le dit au lieu d'afficher zéro. Ni titre ni question n'y figurent.

## Les photos

`"photos": true` montre celles d'Immich : « Il y a 3 ans » sur l'accueil, puis une page par mois, avec plein écran. La box le règle seule quand Immich est installé. Ailleurs, il faut `immich` dans la configuration et une clé Immich **à part**, avec les permissions `asset.read` et `asset.view`, dans `HEARTHOLD_IMMICH_VIEW_KEY`.

- Seulement les téléphones reliés pour **tout le foyer**, jamais celui d'un seul membre. La commande qui relie un téléphone l'annonce ; un téléphone relié avant ne les voit pas tant qu'il n'est pas relié de nouveau.
- Ce sont les photos du compte Immich de la clé, sans l'archive, la corbeille ni le dossier verrouillé.
- L'IA n'y a aucun accès : elle garde sa propre clé, qui n'ouvre pas d'image.
- Images réduites par Immich, jamais l'original ; ni lieu, ni nom de personne, ni nom de fichier. Une vidéo ne montre que son image.
- Rien n'est gardé sur le téléphone : retiré, il ne voit plus rien.

## Être prévenu sur le téléphone (notifications)

`"notifications": true` ajoute « Activer sur cet appareil » dans l'onglet Maison. Chaque téléphone choisit pour lui, et peut couper à tout moment :

```json
"home": { "enabled": true, "notifications": true, "notifications_at": "08:00", "timezone": "Europe/Paris" }
```

- Un message d'échéances au plus par jour : celles qui arrivent à leur date de rappel, chacune annoncée une fois avant et une fois le jour même. Un membre ne reçoit que ce que son écran montre.
- **Le contenu est chiffré pour ce téléphone** (norme Web Push). Le service du navigateur (Google, Apple, Mozilla ou Microsoft) le transporte sans pouvoir le lire. Il connaît l'heure, la taille approximative et l'adresse Internet de la maison.
- Aucun compte et aucun serveur du projet : la box envoie directement.
- Le titre d'un papier s'affiche sur le téléphone, même verrouillé selon ses réglages. Un papier confidentiel est annoncé sans son titre.
- Il faut l'adresse HTTPS et, sur une box sans nom de domaine, son certificat installé sur le téléphone. Sur iPhone (iOS 16.4 ou plus), ajoutez d'abord la page à l'écran d'accueil. **Essayé sur Android avec Chrome ; pas encore sur un vrai iPhone.**
- Un appareil retiré ne reçoit plus rien.
- `hearthold home alert` envoie aux téléphones du foyer (jamais à ceux d'un membre) le texte lu sur son entrée : un script peut ainsi signaler une panne. Ces messages s'ajoutent à celui du jour. Si Hearthold lui-même est arrêté, rien ne part par ce chemin.

## Relier un téléphone

```
hearthold home pair --member camille --config hearthold.json   # ce que Camille a le droit de voir
hearthold home pair --household --config hearthold.json        # tout le foyer
hearthold home devices --config hearthold.json                 # téléphones reliés, ce qu'ils voient, dernière utilisation
hearthold home remove 1a2b3c4d --config hearthold.json         # couper un téléphone perdu
```

Le code affiché sert **une seule fois, pendant 5 minutes** ; cinq essais ratés l'annulent. Pour garder Hearthold comme une application, ajoutez d'abord la page à l'écran d'accueil, ouvrez-la, puis tapez le code.

**Un téléphone relié avant d'avoir configuré des membres continue de voir tout le foyer.** `home devices` l'affiche (« TOUT LE FOYER », ou « THE WHOLE HOUSEHOLD » en anglais) : retirez-le, puis reliez-le avec `--member`.

## Emménager : apporter ses agendas et ses contacts

`"moving": true` ajoute « Emménager » dans l'onglet Maison des téléphones reliés pour tout le foyer. Éteint par défaut. Sur la box : `sudo box import on` ([quitter.md](quitter.md)). Sans la box, il faut un compte CalDAV à part, `caldav.import_username` (`hearthold-import` par défaut), et son mot de passe dans `HEARTHOLD_CALDAV_IMPORT_PASSWORD` (ou `_FILE`) : il ne doit pouvoir écrire que dans les collections `import-…` du foyer. L'IA ne reçoit jamais ce compte.

## Ce qui est protégé

- Mêmes règles de confidentialité que pour l'IA (docs/confidentialite.md), même cloisonnement par membre (docs/membres.md). Un membre retiré de la configuration perd ses téléphones au redémarrage de Hearthold.
- Chaque téléphone a sa propre clé, qui n'ouvre que cette page : ni l'accès de l'IA, ni l'agenda ICS. Hearthold n'en garde qu'une empreinte. Un téléphone qui n'a pas ouvert la page pendant 180 jours est oublié, même s'il reçoit encore des notifications.
- Les données ne sont pas enregistrées sur le téléphone, sauf les notifications affichées, tant que vous ne les effacez pas. Sans connexion à la box, la page le dit et n'affiche rien d'ancien.
- **Après avoir restauré une sauvegarde**, un téléphone retiré depuis pourrait revenir : videz `state_dir`, puis reliez de nouveau les téléphones.

Sur la box, relier un téléphone est déjà réglé : `box devices add` (voir [docs/box.md](box.md)).

L'installation comme application demande un certificat reconnu par le téléphone ; sinon la page marche comme un simple raccourci.
