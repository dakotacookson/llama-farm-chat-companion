plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val companionVersionName =
    (findProperty("companionVersionName") as String?) ?: "1.0.0"
val companionVersionCode =
    (findProperty("companionVersionCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "com.dakotacookson.llamafarmchat"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.dakotacookson.llamafarmchat"
        minSdk = 24
        targetSdk = 34
        versionCode = companionVersionCode
        versionName = companionVersionName
    }

    signingConfigs {
        create("companion") {
            storeFile = file("../keystore/companion.keystore")
            storePassword = "android"
            keyAlias = "companion"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("companion")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("androidx.webkit:webkit:1.11.0")
    testImplementation("junit:junit:4.13.2")
}
