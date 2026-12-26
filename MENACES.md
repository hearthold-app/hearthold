# Accès sans VPN : modèle de menace (26/12/2026)

Essai, pas une fonction. Rien ne sort avant que la dernière section soit vide.

**Ce qu'on protège** : les papiers, photos et mots de passe du foyer ; le réseau de la maison ; la clé de chaque téléphone.

**Ce qui change pour la box** : un port UDP ouvert sur Internet. WireGuard ne répond qu'à une clé connue : un balayage ne voit rien. La page de Hearthold n'est pas exposée.

| Qui | Ce qu'il tente | Ce qui l'arrête | Ce qui reste |
|---|---|---|---|
| Un inconnu sur Internet | trouver la box, essayer des clés | aucune réponse sans clé connue | une faille de WireGuard ; saturer la ligne |
| Un téléphone volé, déverrouillé | ouvrir Hearthold | `box devices remove` doit retirer l'appareil **et** sa clé du tunnel | tout ce que Hearthold montre, jusqu'au retrait |
| Un téléphone modifié, ou une clé copiée | atteindre Paperless, Immich, la box en SSH, la maison | `limit.nft`, avant les redirections de Docker | Hearthold seul, avec le code de l'appareil en plus |
| Une autre application du téléphone | passer par le relais local | mot de passe tiré à chaque ouverture ; une seule destination | une application qui a tous les droits du téléphone |
| Un téléphone du foyer | en atteindre un autre | `limit.nft` ; une adresse par clé | rien de connu |
| La box compromise | remonter vers les téléphones | `to_phones` tant que son noyau est sain | une box compromise lit déjà tout : hors de portée du tunnel |
| L'opérateur, le Wi-Fi d'un café | lire, modifier | WireGuard, puis le HTTPS de la box vérifié par l'application | l'heure, la quantité et l'adresse de la maison se voient |

**Une entrée pour les téléphones seulement** (8460) : `/home/` et rien d'autre. Le port 8444, qui sert aussi l'accès des IA (MCP), n'est pas joignable par le tunnel, même avec un jeton valide. `try-phone-door.sh`, avec le vrai Caddy et le vrai Hearthold : 19 façons d'écrire `/mcp`, le calendrier ou l'état, avec et sans jeton, aucune ne passe.

**Règles à tenir**
1. Le tunnel ajoute une porte, il n'en remplace aucune : le cookie de l'appareil et les règles de confidentialité restent exigés.
2. La limite est chargée **avant** que `wg0` soit ouvert. Si elle ne se charge pas, le tunnel ne s'ouvre pas.
3. Elle vit dans le même espace réseau que `wg0`. Si WireGuard tourne dans un conteneur, elle y va aussi.
4. Une clé par appareil, créée sur le téléphone, jamais envoyée ni sauvegardée. Désactivé au départ, activé par une commande sur la box.

**Pas réglé**
- L'entrée des téléphones (`box/phones.caddy`) est à brancher dans la box, avec son certificat habituel : l'essai en crée un à la demande.
- Règles 2 et 4, et le retrait de la clé avec l'appareil : à écrire dans la box, puis à essayer.
- La limite avec le vrai Docker, après un redémarrage et après `box update`.
- Limiter le nombre de connexions par téléphone.
- Tout ce qui est propre à Android et à l'iPhone ; une box sans adresse publique (CGNAT).
