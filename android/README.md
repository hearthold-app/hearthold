# Application Android de Hearthold

Elle ouvre l'écran du foyer servi par la box, sans certificat à installer : le QR code de `box devices add` porte l'empreinte de la box. Android 10 au minimum. Pas de service Google, pas de compte, pas de relais.

## Réseau de la maison

Depuis Android 17, une application ne joint les appareils de la maison qu'avec l'accord de la personne (`ACCESS_LOCAL_NETWORK`, « Appareils à proximité »). **Sans lui, Android ne dit rien : la box ne répond pas**, au bout de dix secondes.

- L'application l'explique, puis le demande au moment de relier. Refusé deux fois, il ne se donne plus que dans les paramètres : un bouton y mène, et la liaison reprend au retour.
- Retiré plus tard : l'écran principal et « Partager » le redemandent. Le message du jour ne peut plus arriver : le téléphone le dit une seule fois.
- Un nom de domaine qui mène à une adresse de la maison est concerné aussi. Un VPN, non.

La police Nunito est celle de la page (licence OFL, `res/raw/nunito_ofl.txt`), et la maison celle de `src/home/house.mjs`.

## Verrou

- **Verrou** : si le téléphone a un code, un schéma ou une empreinte, l'application le demande avant de montrer l'écran du foyer ou un papier, puis de nouveau après une minute hors de l'application. Le travail en cours n'est pas perdu : une page déjà photographiée ou un fichier choisi attendent sous le verrou. L'aperçu dans la liste des applications récentes est vide. Sans code sur le téléphone, elle s'ouvre directement.
- **Pas verrouillé** : « Partager » vers Paperless, qui n'affiche que le nom des fichiers partagés, et l'écran pour relier le téléphone : relier à une autre box coupe le lien d'avant, sans rien montrer.
- **Le message du jour** s'affiche dans les notifications sans le code de l'application. Sur l'écran verrouillé, il n'est caché que si le téléphone cache le contenu privé des notifications.

## Compiler

Il faut un JDK 21 et le SDK Android (`platforms;android-37.0`, `build-tools;37.0.0`), avec `ANDROID_HOME` réglé.

```sh
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```

L'application est dans `app/build/outputs/apk/debug/`. Gradle vérifie la somme SHA-256 de chaque bibliothèque (`gradle/verification-metadata.xml`). Les outils de compilation (`aapt2`) y sont pour Windows et Linux ; sur un Mac, il faut d'abord ajouter la leur.

La CI donne aussi un fichier `hearthold-essai-….apk`. Il est signé avec une clé jetable, différente à chaque fois : il faut désinstaller l'essai précédent avant d'installer le suivant.

## Clé de signature

Elle existe depuis le 25 décembre 2026 (RSA 4096). Empreinte SHA-256 de son certificat, publique, pour vérifier que l'application vient bien du projet :

```
BD:1E:AD:06:A2:B6:28:DA:3A:D9:BB:87:E8:D6:70:48:A7:3A:06:86:39:62:7A:68:7B:A1:F4:98:3B:B2:2B:96
```

Android n'accepte une mise à jour que si elle est signée avec la même clé que la version installée :

- **perdue**, plus aucune mise à jour : chacun devrait désinstaller l'application, puis relier de nouveau son téléphone ;
- **volée**, quelqu'un d'autre peut signer une fausse mise à jour.

Elle a donc été créée une seule fois, par la personne responsable du projet, sur sa machine. Jamais dans ce dépôt, ni dans la CI, ni dans une conversation : `.gitignore` écarte ces fichiers, et la CI refuse un commit qui en ajoute un.

### Comment elle a été créée

**À ne pas refaire** : une autre clé couperait tout le monde des mises à jour. Hors du dépôt. Les mots de passe sont demandés, ils ne vont jamais dans la commande. Choisissez-en un long, tiré au hasard par un gestionnaire de mots de passe.

```sh
keytool -genkeypair -keystore hearthold-release.p12 -storetype PKCS12 -alias hearthold \
  -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 18250 -dname "CN=Hearthold"
keytool -list -v -keystore hearthold-release.p12 -alias hearthold
```

La seconde commande affiche l'empreinte SHA-256 du certificat. C'est celle écrite plus haut.

### La garder

- Le fichier `.p12` en deux copies, sur deux supports différents, dont un hors de la maison.
- Le mot de passe dans un gestionnaire de mots de passe, **pas à côté du fichier**. Sans lui, le fichier ne sert à rien.
- Ouvrez chaque copie une fois avec `keytool -list` : une copie jamais relue n'est pas une copie.

### Signer une version

```sh
./gradlew assembleRelease
"$ANDROID_HOME/build-tools/37.0.0/apksigner" sign --ks /chemin/hearthold-release.p12 --ks-key-alias hearthold \
  --out hearthold.apk app/build/outputs/apk/release/app-release-unsigned.apk
"$ANDROID_HOME/build-tools/37.0.0/apksigner" verify --print-certs hearthold.apk
```

`apksigner` demande le mot de passe. L'empreinte affichée à la fin (en minuscules, sans les deux-points) doit être celle écrite plus haut. Avant chaque version, augmentez `versionCode` dans `app/build.gradle.kts` : Android refuse un numéro plus petit.
