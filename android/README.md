# Application Android de Hearthold

Elle ouvre l'écran du foyer servi par la box, sans certificat à installer : le QR code de `box devices add` porte l'empreinte de la box. Android 10 au minimum. Pas de service Google, pas de compte, pas de relais.

## Compiler

Il faut un JDK 21 et le SDK Android (`platforms;android-37.0`, `build-tools;37.0.0`), avec `ANDROID_HOME` réglé.

```sh
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```

L'application est dans `app/build/outputs/apk/debug/`. Gradle vérifie la somme SHA-256 de chaque bibliothèque (`gradle/verification-metadata.xml`). Les outils de compilation (`aapt2`) y sont pour Windows et Linux ; sur un Mac, il faut d'abord ajouter la leur.

La CI donne aussi un fichier `hearthold-essai-….apk`. Il est signé avec une clé jetable, différente à chaque fois : il faut désinstaller l'essai précédent avant d'installer le suivant.

## Clé de signature

**Elle n'existe pas encore.** Android n'accepte une mise à jour que si elle est signée avec la même clé que la version installée :

- **perdue**, plus aucune mise à jour : chacun devrait désinstaller l'application, puis relier de nouveau son téléphone ;
- **volée**, quelqu'un d'autre peut signer une fausse mise à jour.

Elle est donc créée une seule fois, par la personne responsable du projet, sur sa machine. Jamais dans ce dépôt, ni dans la CI, ni dans une conversation : `.gitignore` écarte ces fichiers, et la CI refuse un commit qui en ajoute un.

### La créer

Hors du dépôt. Les mots de passe sont demandés, ils ne vont jamais dans la commande. Choisissez-en un long, tiré au hasard par un gestionnaire de mots de passe.

```sh
keytool -genkeypair -keystore hearthold-release.p12 -storetype PKCS12 -alias hearthold \
  -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 18250 -dname "CN=Hearthold"
keytool -list -v -keystore hearthold-release.p12 -alias hearthold
```

La seconde commande affiche l'empreinte SHA-256 du certificat. Elle est publique : notez-la ici, pour que chacun puisse vérifier l'application.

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

`apksigner` demande le mot de passe. L'empreinte affichée à la fin doit être celle notée plus haut. Avant chaque version, augmentez `versionCode` dans `app/build.gradle.kts` : Android refuse un numéro plus petit.
