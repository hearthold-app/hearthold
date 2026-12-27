plugins { id("com.android.application") }   // Kotlin comes with it

android {
    namespace = "org.hearthold.app"
    compileSdk = 37
    buildToolsVersion = "37.0.0"
    defaultConfig {
        applicationId = "org.hearthold.app"
        minSdk = 29        // Android 10: the first to give in full the certificate a page was refused for
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0-alpha.1"
        testInstrumentationRunner = "org.hearthold.app.VaultTry"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    dependenciesInfo { includeInApk = false; includeInBundle = false }   // a block only Google can read: F-Droid refuses it
}

dependencies {
    // The camera, on every phone, without writing its many exceptions here.
    val camera = "1.7.0"
    implementation("androidx.camera:camera-camera2:$camera")
    implementation("androidx.camera:camera-lifecycle:$camera")
    implementation("androidx.camera:camera-view:$camera")
    // An activity CameraX can follow.
    implementation("androidx.activity:activity:1.13.1")
    // Reads the QR code. Not AndroidX, on purpose: the reader of Google is not free software.
    implementation("com.google.zxing:core:3.6.0")
    testImplementation("junit:junit:4.13.2")
}
