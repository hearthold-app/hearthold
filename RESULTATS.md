# Tunnel dans l'application : ce qui est prouvé, ce qui ne l'est pas (25/12/2026)

`try-local.sh`, dans un conteneur jetable : un programme sans aucun droit particulier et sans interface réseau ajoutée ouvre un tunnel WireGuard vers une box qui n'écoute que dans le tunnel.

| Essai | Résultat |
|---|---|
| Sans le tunnel | la box ne répond pas |
| Page en HTTPS | 200 en 33 ms |
| Envoi de 300 Ko | reçu en entier |
| Autre programme, sans le mot de passe du relais local | refusé (407) |
| Autre service de la box, ou Internet, par le tunnel | refusé par le relais du téléphone (403) |
| Tunnel ouvert, au repos | 0 octet en 60 s |
| Mémoire | 42 Mo |
| Téléphone retiré de la box | plus rien ne passe |

La limite « seulement Hearthold » est tenue par le téléphone, et depuis le 26/12 aussi par la box (`box/limit.nft`). `try-box-limit.sh`, dans un conteneur jetable, avec un téléphone modifié qui a ses vraies clés et contourne le relais :

| Vers | Sans la limite | Filtre « input » seul | Avec `limit.nft` |
|---|---|---|---|
| Hearthold | oui | oui | oui |
| Autre service de la box | oui | non | non |
| Porte des IA (8444) | oui | pas essayé | non |
| Service publié par Docker | oui | **oui** | non |
| Conteneur, par son adresse | oui | pas essayé | non |
| Autre téléphone relié | oui | pas essayé | non |

Docker redirige ses ports avant « input » : ce filtre-là ne suffit pas. Ici, la publication par Docker est imitée. Le modèle de menace : [MENACES.md](MENACES.md).

`try-box-docker.sh`, sur GitHub, avec le vrai Docker (29.4.2), le vrai Caddy et le vrai Hearthold, essai 51949450877 du 26/12 :

- Sans la limite, le téléphone modifié atteint la porte des IA et Paperless. Avec elle, l'entrée des téléphones seulement ; Paperless reste ouvert à la maison.
- Toujours vrai après un redémarrage de Docker, une application remplacée, le tunnel fermé puis rouvert.
- **Trou trouvé** : `systemctl restart nftables` efface la limite sans fermer le tunnel. Tout redevient joignable.
- **Parade essayée** (51949848755) : `wg0` placé dans le conteneur de l'entrée, sans aucune règle de pare-feu. Le téléphone modifié n'atteint que l'entrée. Pare-feu et Docker redémarrés : le tunnel se ferme, au lieu de tout ouvrir, jusqu'à ce qu'on le remette.
- Ne prouvent rien ici, faute de témoin : le SSH de la machine (pas vérifié sans la limite) et l'adresse directe d'un conteneur (Docker la refuse déjà tout seul). Les deux sont prouvés dans l'essai imité.
- Pas essayé : un redémarrage de la machine, `box update`.

`try-emulator.sh`, sur GitHub, Android 15 dans un émulateur, essai 51947992026 du 26/12 :

| Essai | Résultat |
|---|---|
| Autorisations demandées | Internet et état du réseau ; pas celle des VPN |
| Sans le tunnel | la box ne répond pas |
| Page dans la WebView, envoi de 300 Ko compris | environ 1 s |
| La même, pendant qu'un autre VPN tient le téléphone | environ 1 s, l'autre VPN reste actif |
| Tunnel ouvert, au repos | 480 octets en 120 s |
| Téléphone retiré de la box | plus rien ne passe |
| Requête de l'application elle-même, et vérification en arrière-plan | **échec** : Android n'envoie pas le mot de passe au relais ; corrigé, 200 en 70 à 370 ms (51949168117) |
| Vérification, application fermée | 200, environ 4 Ko |
| Vérification, téléphone en veille profonde | rien en 25 s : Android la remet à plus tard |
| Page **et** vérification au même moment, chacune son tunnel | **échec** : la page se tait. Probable : une clé ne sert qu'un tunnel à la fois. Un seul tunnel partagé, à confirmer |

Pas prouvé : l'arrière-plan et la veille, tout vrai téléphone, l'iPhone.
Reste à étudier : iPhone (proxy de WKWebView), box sans adresse publique (CGNAT), licences, batterie d'un vrai téléphone.
