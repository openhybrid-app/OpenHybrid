import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

// package.json is the single public version source: `version` is versionName
// and `androidVersionCode` is the explicit, deterministic Android versionCode
// (never derived from git commit count). The release workflow overrides both
// with verified guard values; local builds use package.json by default.
val packageJsonText = rootProject.file("../package.json").readText()
val packageVersion = Regex("\"version\"\\s*:\\s*\"([0-9]+\\.[0-9]+\\.[0-9]+(?:-rc\\.[1-9][0-9]*)?)\"")
    .find(packageJsonText)
    ?.groupValues?.get(1)
    ?: error("package.json must declare a MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-rc.N public version")
val packageVersionCode = Regex("\"androidVersionCode\"\\s*:\\s*([0-9]+)")
    .find(packageJsonText)
    ?.groupValues?.get(1)?.toIntOrNull()
    ?: error("package.json must declare a positive integer androidVersionCode")

// Garmin Connect Personal API integration is isolated behind an explicit
// opt-in build flag and defaults off. A release build opts in with
// -Popenhybrid.garminPersonal=true (or OPENHYBRID_GARMIN_PERSONAL=true).
// The new public applicationId and signing identity coexist with legacy builds.
val garminPersonalEnabled = (
    project.findProperty("openhybrid.garminPersonal") as String?
        ?: System.getenv("OPENHYBRID_GARMIN_PERSONAL")
        ?: "false"
    ).equals("true", ignoreCase = true)

android {
    namespace = "app.openhybrid.android"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.openhybrid.android"
        minSdk = 26
        targetSdk = 36
        // package.json androidVersionCode is the single source; release guard overrides.
        versionCode = System.getenv("VERSION_CODE")?.toIntOrNull() ?: packageVersionCode
        versionName = System.getenv("VERSION_NAME") ?: packageVersion
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "APP_URL", "\"https://appassets.androidplatform.net/assets/www/index.html\"")
        buildConfigField("boolean", "GARMIN_PERSONAL_API", garminPersonalEnabled.toString())
    }

    signingConfigs {
        // Release key supplied via CI environment variables or local.properties.
        // Keys: KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD
        // For local overrides add them to android/local.properties (never commit that file).
        create("release") {
            val propFile = rootProject.file("local.properties")
            val props = Properties()
            if (propFile.exists()) props.load(propFile.inputStream())
            fun env(key: String): String? = System.getenv(key) ?: props.getProperty(key)
            storeFile   = env("KEYSTORE_PATH")?.let { file(it) }
            storePassword = env("KEYSTORE_PASSWORD").orEmpty()
            keyAlias    = env("KEY_ALIAS").orEmpty()
            keyPassword = env("KEY_PASSWORD").orEmpty()
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isDebuggable = true
            // Uncomment to use a local dev server instead of bundled assets:
            // buildConfigField("String", "APP_URL", "\"http://10.0.2.2:8080/index.html\"")
        }
        release {
            isMinifyEnabled = true
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

// Mirror the web app into the bundled assets folder before each build. A Sync
// task also removes stale files (e.g. the retired dev-only js/types.d.ts).
tasks.register<Sync>("copyWebAssets") {
    from(rootProject.projectDir.parentFile) {
        include("index.html", "sw.js", "manifest.json", "icon-192.png", "icon-512.png", "icon-maskable-512.png")
        // Tab icons declared by index.html. The WebView renders no browser chrome,
        // so they are only here to keep the packaged web root identical to the
        // staged one (scripts/stage-web-root.mjs) — a difference between the two
        // is how a 404 reaches production while a local run looks fine.
        include("favicon.ico", "favicon.svg", "favicon-32.png", "apple-touch-icon.png", "robots.txt")
        include("css/**")
        include("js/**")
        // Development-only ambient TypeScript declarations never ship in the APK.
        exclude("js/types.d.ts")
        // The exercise stills and brand assets are precached REQUIRED_ASSETS; a
        // local assembleDebug without them rejects the whole service-worker
        // install (cache.addAll) and ships 404 demos.
        include("assets/**")
        // Settings → About → Licences reads these from the bundled assets.
        include("NOTICE.md")
        include("LICENSES/**")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild") {
    dependsOn("copyWebAssets")
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.health.connect)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}
