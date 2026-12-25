plugins { id("com.android.application") }
android {
    namespace = "org.hearthold.trial"
    compileSdk = 37
    buildToolsVersion = "37.0.0"
    defaultConfig { applicationId = "org.hearthold.trial"; minSdk = 29; targetSdk = 37; versionCode = 1; versionName = "0" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
dependencies {
    implementation(files("libs/tunnel.aar"))
    implementation("androidx.webkit:webkit:1.14.0")
}
