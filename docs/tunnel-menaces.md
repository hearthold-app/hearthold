# Accès sans VPN : modèle de menace (26/12/2026)

Essai, pas une fonction. Rien ne sort avant que la dernière section soit vide.

**Ce qu'on protège** : les papiers, photos et mots de passe du foyer ; le réseau de la maison ; la clé de chaque téléphone.

**Ce qui change pour la box** : un port UDP ouvert sur Internet. WireGuard ne répond qu'à une clé connue : un balayage ne voit rien. La page de Hearthold n'est pas exposée.

| Qui | Ce qu'il tente | Ce qui l'arrête | Ce qui reste |
|---|---|---|---|
| Un inconnu sur Internet | trouver la box, essayer des clés | aucune réponse sans clé connue | une faille de WireGuard ; saturer la ligne |
| Un téléphone volé, déverrouillé | ouvrir Hearthold | `box devices remove`, qui doit aussi retirer la clé du tunnel (pas écrit) | tout ce que Hearthold montre, jusqu'au retrait ; aucun verrou propre à l'application |
| Un téléphone modifié, ou une clé copiée | atteindre Paperless, Immich, la box en SSH, la maison | `limit.nft`, avant les redirections de Docker | Hearthold seul, avec le code de l'appareil en plus |
| Une autre application du téléphone | passer par le relais local | mot de passe tiré à chaque ouverture ; une seule destination | une application qui a tous les droits du téléphone |
| Un téléphone du foyer | en atteindre un autre | `limit.nft` ; une adresse par clé | rien de connu |
| La box compromise | remonter vers les téléphones | `to_phones` tant que son noyau est sain | une box compromise lit déjà tout : hors de portée du tunnel |
| L'opérateur, le Wi-Fi d'un café | lire, modifier | WireGuard, puis le HTTPS de la box vérifié par l'application | l'heure, la quantité et l'adresse de la maison se voient |

**Une entrée pour les téléphones seulement** (8460) : `/home/` et rien d'autre. Le port 8444, qui sert aussi l'accès des IA (MCP), n'est pas joignable par le tunnel, même avec un jeton valide. **Contourné le 27/12/2026** par W2 : `//home/calendar.ics` passait, avec la clé de l'agenda. Hearthold refuse maintenant ces chemins, et l'entrée aussi (`box/test/e2e-tunnel.sh`).

**Règles à tenir**
1. Le tunnel ajoute une porte, il n'en remplace aucune : le cookie de l'appareil et les règles de confidentialité restent exigés.
2. La limite est chargée **avant** que `wg0` soit ouvert. Si elle ne se charge pas, le tunnel ne s'ouvre pas.
   **Pas suffisant** : recharger le pare-feu de la machine l'efface, et le tunnel reste ouvert (essayé avec le vrai Docker). À retenir : `wg0` dans l'espace réseau du conteneur de l'entrée, sans transfert de paquets. Il n'y a alors rien d'autre à atteindre, et aucune règle à perdre (essayé) ; `limit.nft` devient le second verrou.
3. Elle vit dans le même espace réseau que `wg0`. Si WireGuard tourne dans un conteneur, elle y va aussi.
4. Une clé par appareil, créée sur le téléphone, jamais envoyée ni sauvegardée. Désactivé au départ, activé par une commande sur la box.

## Relu face à ce qui est écrit (26/12/2026)

**Téléphone volé**
- Écrit : la box oublie un appareil (`box devices remove`), et rien ne lui répond plus à l'écran du foyer. Le tunnel retiré à la main coupe tout (essayé).
- **Pas écrit** : le retrait de l'appareil n'enlève pas sa clé du tunnel. Il garderait donc l'entrée, sans les données : la page vide et l'écran du code.
- **À savoir** : ni l'application Android ni celle de l'iPhone ne demande de code ou d'empreinte à l'ouverture. Le verrou du téléphone est la seule barrière, et l'accès dure 180 jours après le dernier usage. Aujourd'hui il faut en plus être à la maison ou avoir le VPN ; avec le tunnel, non. Le tunnel aggrave donc ce cas : proposer le verrou de l'application avant de le livrer.
- Le retrait se fait sur la box seulement. Loin de chez soi, on ne peut pas couper un téléphone volé.

**Relais malveillant**
- Il n'y a aucun relais sur Internet : le téléphone parle à la box. Si une box sans adresse publique en demandait un, il verrait qui parle, quand et combien, et pourrait couper ; pas lire, ni se faire passer pour la box, dont la clé est donnée à la maison par le code à scanner.
- Le relais local du téléphone (127.0.0.1) : une autre application peut le trouver, mais pas le traverser sans le mot de passe (essayé). Si elle prend le port une fois le relais fermé, la page peut lui donner ce mot de passe, déjà périmé ; elle n'obtient rien de plus, car le certificat de la box est vérifié.
- **Pas écrit** : une limite du nombre de connexions au relais. Une application peut l'encombrer, sans rien lire.

**Clé copiée**
- La clé seule ouvre l'entrée des téléphones et rien d'autre : pas de papier sans le cookie de l'appareil. Clé **et** cookie copiés : tout ce que voit ce téléphone. WireGuard ne le signale pas, l'adresse de l'appareil change simplement d'un endroit à l'autre.
- **Pas écrit** : dans l'essai, la clé est en clair dans les réglages privés de l'application (hors sauvegarde Android). À chiffrer avec le coffre du téléphone (Keystore, Trousseau « cet appareil seulement »).
- **Pas écrit** : montrer dans `box devices` la dernière adresse et la dernière heure de chaque appareil dans le tunnel.

**Box éteinte, ou adresse changée**
- Rien ne s'ouvre et rien ne fuit. La page échoue après environ 10 s (essayé avec un téléphone retiré), avec le message du navigateur : il faudra dire « la box ne répond pas ».
- **Pas écrit** : l'adresse de la box est fixe dans l'essai. Si celle de la maison change, le téléphone frappe chez un inconnu. Celui-ci reçoit une demande chiffrée, sans nom ni donnée, et ne peut pas y répondre à la place de la box ; mais l'accès est perdu jusqu'au retour à la maison. Il faut un nom qui suit l'adresse, ou apprendre la nouvelle à chaque passage.

## Obligatoire avant de livrer (0.15)

Le tunnel arrive dans le conteneur de l'entrée, sans transfert de paquets ; `limit.nft` en second verrou. **Une panne ferme l'accès, elle ne l'ouvre jamais.**

1. **Retirer un téléphone retire sa clé, tout de suite, connexion ouverte comprise.** Écrit et essayé en local (branche `try/tunnel-retrait`), pas encore branché dans la box. La clé fait partie de l'appareil : elle part avec lui, qu'il soit retiré sur la box, délié sur le téléphone, sorti du foyer ou oublié faute d'usage. Un téléchargement en cours s'arrête avant que la commande réponde. Liste absente, abîmée ou vieille de plus d'une minute : personne ne passe.
2. **Verrou dans les deux applications** (empreinte, visage ou code du téléphone) avant d'afficher quoi que ce soit.
3. **Clé du tunnel chiffrée par le coffre du téléphone** (Keystore, Trousseau), jamais dans une sauvegarde du téléphone.
4. **Durée plus courte hors de la maison.** Décidé le 26/12/2026 : 30 jours sans repasser par la maison, comptés depuis la dernière ouverture sur le réseau de la maison. Compter depuis le dernier usage ne suffirait pas : un voleur qui s'en sert le prolongerait. À la maison, les 180 jours ne changent pas.
   - 5 jours avant : « Ouvrez Hearthold une fois à la maison avant le 12 mars pour continuer à y accéder dehors. »
   - Ensuite, dehors : « Pour votre sécurité, l'accès hors de la maison s'est arrêté. Il reprendra dès que vous ouvrirez Hearthold à la maison. » Rien à scanner de nouveau.
   - La box retire la clé ; elle la remet quand le téléphone revient par l'entrée de la maison.
   - **Écrit côté box le 27/12/2026**, voir la dernière section. Reste à l'application : dire elle-même le second texte, puisque la page ne s'ouvre plus dehors.
5. **Le tunnel revient seul**, chaque cas essayé : redémarrage du conteneur, de Docker, de la machine, et `box update`.
6. **Éteint par défaut, activé téléphone par téléphone.**
7. **Un seul tunnel dans l'application Android**, partagé par la page et la vérification en arrière-plan. Deux tunnels ouverts avec la même clé se prennent la place l'un de l'autre : la page se coupe pendant une vérification.

Souhaitable : retirer un téléphone depuis un autre téléphone de tout le foyer ; un message clair quand la box ne répond pas.

**Pas réglé**
- `limit.nft`, le second verrou, n'est pas dans la box : il n'existe que dans l'essai du 26/12. Aujourd'hui, seuls l'espace réseau de l'entrée et l'absence de transfert de paquets limitent un téléphone.
- L'entrée joint encore la machine par l'adresse de son réseau Docker. Docker récent sait l'enlever : version minimale à vérifier.
- Limiter le nombre de connexions, par téléphone et au relais local.
- Tout ce qui est marqué « pas écrit » plus haut, et le verrou de l'application.
- Tout ce qui est propre à Android et à l'iPhone ; une box sans adresse publique (CGNAT).

## Écrit dans la box le 27/12/2026, essayé sur une box dans une machine d'essai, réseau fermé

- `wg0` arrive dans le conteneur de l'entrée, seul sur son réseau avec Hearthold, sans transfert de paquets. Un service le remet après chaque redémarrage et le ferme s'il est arrêté, tué ou bloqué.
- `box tunnel on --at …` l'allume, `box tunnel off` retire l'interface, le service, le conteneur, la clé de la box et celles des téléphones. Éteint au départ.
- **L'autorité de l'entrée n'est pas limitée à son adresse** : Caddy ne sait pas poser cette limite sur l'autorité qu'il crée (vu dans son code, `modules/caddypki`). Une entrée prise par un attaquant pourrait donc signer un certificat pour n'importe quel nom, mais seule l'application lui fait confiance, et seulement pour l'adresse de l'entrée : à tenir dans l'application, et à essayer. Cette autorité n'est jamais installée sur un téléphone. Sa clé reste dans le dossier de l'entrée, sur la box ; celle de la box n'y est pas.
- **Service tué : fermé en 0,14 s. Service figé : fermé en 28 s** (mesuré ; le délai réglé est de 30 s). Pendant ce temps, `box devices remove` coupe quand même le téléphone : la commande retire sa clé elle-même. Un téléphone qui se retire lui-même (« Ne plus relier ») perd tout de suite son droit sur l'écran du foyer, mais sa clé reste jusqu'à la fermeture : il peut finir de recevoir un fichier déjà commencé, et revoir la page qui demande un code, rien d'autre. Même chose pour un téléphone oublié trop longtemps.
- **Pendant une mise à jour, personne n'entre** tant que la nouvelle version n'est pas vérifiée, comme pour le reste de la box. Trouvé en essayant : le tunnel rouvrait avant la fin des contrôles. L'essai échoue avec l'ancien code.
- **Attaqué par W2 le 27/12/2026, corrigé** : chemins `//home/…` ; 3 000 certificats créés à la demande, 48 Mo en 17 s (un seul maintenant, pour 10.77.0.1) ; liste remplacée par un tube, un lien ou un fichier sans fin, lue par root (lecture bornée, liens refusés) ; retrait annoncé alors que `wg` avait échoué, et de même Docker ou `ip` (un échec dit non, et ferme). L'entrée n'a plus de route vers Internet.

## Les 30 jours hors de la maison, écrits le 27/12/2026

Essayé avec une horloge simulée, puis avec les deux vrais Caddy sur de vrais réseaux Docker. **Pas essayé** : le vrai tunnel, une vraie box, un téléphone.

- **Ce qui compte** : une ouverture de l'écran du foyer par l'entrée de la maison, ou le code scanné à la maison. La vérification en arrière-plan ne compte pas : l'application la fait seule, sans que personne n'ouvre le téléphone, et le message promet que c'est l'ouverture qui prolonge. À 30 jours, la clé sort de la liste en 15 s au plus ; à la prochaine ouverture à la maison, elle y revient tout de suite, avec la même adresse. Le téléphone reste relié à la maison.
- **Comment la box reconnaît l'entrée de la maison** : l'adresse de la connexion doit être celle du service `caddy`, et l'adresse du téléphone, écrite par ce Caddy, celle d'un réseau privé. L'entrée du tunnel est sur un autre réseau : elle ne peut pas se faire passer pour l'autre, même avec de faux en-têtes (essayé). Dans le doute, ce n'est pas la maison.
- **Horloge fausse** : reculée, l'accès se ferme jusqu'à ce qu'elle soit juste ; partie loin dans le futur puis corrigée, il se ferme jusqu'à une ouverture à la maison. Un recul de moins d'une heure environ peut passer inaperçu. Date absente ou abîmée, disque plein : fermé.
- **Prévenir** : cinq jours avant, sur l'écran du foyer et, si les notifications sont activées, une fois par l'application.
- **Ce qui compte aussi comme la maison** : le VPN (`box remote`), et un autre proxy de la maison placé devant la box. Raison : un téléphone qui a le VPN a déjà l'accès sans le tunnel, le refuser ici n'empêcherait rien. Un téléphone volé qui a aussi le VPN prolonge donc ses 30 jours : il faut retirer les deux.
- **Un port ouvert vers 8444 sur la box Internet**, à la main : certains routeurs remplacent alors l'adresse de celui qui se connecte par la leur. Un téléphone loin de la maison paraît y être, et ses 30 jours repartent. Un inconnu n'y gagne rien : il lui faut toujours la clé d'un téléphone relié. N'ouvrez que le port du tunnel.
- **Reste** : un voleur entré dans le réseau de la maison (Wi-Fi) prolonge aussi. Retirer le téléphone avec `box devices remove` reste la vraie réponse.
