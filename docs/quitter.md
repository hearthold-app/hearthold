# Quitter Google ou Apple

[English version](quitter.en.md)

Pour l'instant : **les agendas et les contacts**. Hearthold ne se connecte pas à votre compte : vous téléchargez l'export officiel, la box le range.

## 1. Demander l'export

| D'où | Comment |
|---|---|
| Google, agendas et contacts | [Google Takeout](https://takeout.google.com) : décochez tout, puis cochez seulement **Agenda** et **Contacts** (format vCard). Choisissez **.zip**, pas .tgz. Le lien expire au bout d'environ 7 jours ([aide de Google](https://support.google.com/accounts/answer/3024190)) |
| Google, agendas seulement | Sur un ordinateur, Google Agenda → Paramètres → Importer et exporter → **Exporter** : un .zip ([aide de Google](https://support.google.com/calendar/answer/37111)) |
| Apple, contacts | Sur [iCloud.com](https://www.icloud.com/contacts), Contacts → tout sélectionner → **Exporter la vCard** : un .vcf ([aide d'Apple](https://support.apple.com/108306)) |
| Apple, agendas, avec un Mac | Calendrier → choisir l'agenda → Fichier → Exporter → **Exporter** : un .ics par agenda |
| Apple, sans Mac | [privacy.apple.com](https://privacy.apple.com) → obtenir une copie de vos données : contacts et agendas en .vcf et .ics ([aide d'Apple](https://support.apple.com/102208)) |

Apple décrit aussi une façon qui rend l'agenda **public** le temps de le copier : nous la déconseillons.

## 2. L'ajouter à la box

Copiez le fichier sur la machine de la box (clé USB, ou `scp`), puis :

```sh
sudo box import takeout.zip
```

Plusieurs fichiers à la fois : `sudo box import agendas.zip contacts.vcf`.

La commande **montre d'abord** ce qu'elle a trouvé, par agenda, avec les dates et ce qu'elle laisse de côté. Elle demande, ajoute, puis **recompte sur la box** et nomme ce qui n'est pas arrivé.

**Depuis un téléphone ou un ordinateur du foyer**, sans copier de fichier sur la box : `sudo box import on`, puis, dans l'écran du foyer, onglet Maison → **Emménager**. La page dit quoi demander et où. Vous choisissez le fichier, la box range tout toute seule, puis dit ce qui n'est pas arrivé. Pendant un mois, « Annuler » retire d'un coup ce qu'un fichier a apporté, sauf ce que quelqu'un a modifié depuis. Quand c'est fini : `sudo box import off`.

- Éteint par défaut. Seuls les appareils reliés pour tout le foyer le voient, pas ceux d'un membre.
- 60 Mo au plus, un seul emménagement à la fois. Le fichier reste en mémoire le temps de l'ajout (30 minutes au plus sans rien faire), jamais sur le disque.
- Vous pouvez fermer la page pendant l'ajout. C'est lent : à l'essai, 500 événements ont pris un peu plus d'une minute. Si la box redémarre, donnez le même fichier : elle continue où elle en était.
- La box utilise un compte d'agenda à part, qui n'écrit que dans les agendas et contacts apportés ainsi, jamais dans les vôtres.
- Sur une box ouverte à Internet (`--public`), c'est refusé : utilisez la commande.

Dans les deux cas :

- Chaque agenda arrive dans un agenda à part, du même nom, et les contacts dans un carnet « Contacts ». Vos agendas déjà sur la box ne sont pas touchés.
- **Relancer ne crée pas de doublon** : ce qui est déjà là est laissé tel quel, même si vous l'avez modifié depuis.
- Rien de ce que vous aviez n'est supprimé, ni sur la box ni chez Google ou Apple. Le fichier n'est envoyé nulle part hors de la box.

À savoir :

- un événement effacé de la box revient si vous relancez avec un export qui le contient ;
- un contact sans identifiant, modifié là-bas entre deux exports, arrive une seconde fois à côté du premier ;
- une photo de contact donnée en lien reste chez Google : elle peut disparaître avec le compte, et un téléphone qui l'affiche peut la demander à Google ;
- une invitation à une seule date d'une série devient un événement simple ;
- tout le foyer voit ces agendas et ces contacts : ils arrivent dans le compte du foyer.

## 3. Avant de fermer l'ancien compte

1. Reliez un téléphone (`sudo box pair`) et regardez : la semaine prochaine, un anniversaire, un contact.
2. Coupez la synchronisation de l'ancien compte sur les téléphones. Sinon, chaque rendez-vous s'affiche deux fois.
3. Faites une sauvegarde (`sudo box backup`), et gardez le fichier d'export à l'abri.
4. Attendez quelques semaines. Supprimer chez Google ou Apple est votre décision : la box ne le fait jamais.

## Ce qui n'a pas été vérifié

Les formats viennent des pages d'aide de Google et d'Apple, lues le 25/12/2026. Les essais ont été faits avec des exports **inventés**, pas avec un vrai compte. Nous n'avons pas trouvé de description officielle du rangement exact des archives : si la box dit qu'elle laisse des fichiers de côté, lisez la ligne. Une archive dans l'archive n'est pas ouverte : sortez-la, puis donnez-la à son tour.
