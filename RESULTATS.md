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

La limite « seulement Hearthold » est tenue ici par le téléphone. Côté box, elle reste à faire par le pare-feu : un téléphone modifié atteindrait les autres services.

Pas encore lancé : `try-emulator.sh` (branche `try/tunnel`, jamais poussée) : WebView, autre VPN actif, vérification en arrière-plan, taille ajoutée. Rien n'est prouvé sur Android ni sur iPhone.
Reste à étudier : iPhone (proxy de WKWebView), box sans adresse publique (CGNAT), licences, batterie d'un vrai téléphone.
