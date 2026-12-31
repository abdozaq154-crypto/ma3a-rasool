import java.io.File
import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
}

val keystorePropertiesFile = rootProject.file("keystore.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        FileInputStream(keystorePropertiesFile).use { load(it) }
    }
}

val testAdmobAppId = "ca-app-pub-3940256099942544~3347511713"
val testAdmobBannerUnitId = "ca-app-pub-3940256099942544/9214589741"
val prodAdmobAppId = providers.gradleProperty("ADMOB_APP_ID").orElse("").get().trim()
val prodAdmobBannerUnitId = providers.gradleProperty("ADMOB_BANNER_UNIT_ID").orElse("").get().trim()
val validProdAdmobAppId = prodAdmobAppId.matches(Regex("^ca-app-pub-\\d{16}~\\d{10}$")) &&
    !prodAdmobAppId.startsWith("ca-app-pub-3940256099942544~")
val validProdAdmobBannerUnitId = prodAdmobBannerUnitId.matches(Regex("^ca-app-pub-\\d{16}/\\d{10}$")) &&
    !prodAdmobBannerUnitId.startsWith("ca-app-pub-3940256099942544/")

android {
    namespace = "com.ma3arasool.app"
    compileSdk = 37
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.ma3arasool.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 31
        versionName = "1.4.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("release") {
                val sf = keystoreProperties.getProperty("storeFile")
                if (!sf.isNullOrBlank()) {
                    val f = File(sf)
                    storeFile = if (f.isAbsolute) f else rootProject.file(sf)
                }
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
            manifestPlaceholders["admobAppId"] = testAdmobAppId
            manifestPlaceholders["admobBannerUnitId"] = testAdmobBannerUnitId
        }
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            manifestPlaceholders["admobAppId"] = if (validProdAdmobAppId) prodAdmobAppId else testAdmobAppId
            manifestPlaceholders["admobBannerUnitId"] =
                if (validProdAdmobAppId && validProdAdmobBannerUnitId) prodAdmobBannerUnitId else ""
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    // Local QA builds always use Google's sample test AdMob IDs to avoid invalid traffic.
    buildTypes.create("internal") {
        initWith(buildTypes.getByName("release"))
        matchingFallbacks += "release"
        versionNameSuffix = "-internal"
        manifestPlaceholders["admobAppId"] = testAdmobAppId
        manifestPlaceholders["admobBannerUnitId"] = testAdmobBannerUnitId
    }

    // Install alongside the Play-signed app on a physical QA device.
    buildTypes.create("phoneQa") {
        initWith(buildTypes.getByName("internal"))
        applicationIdSuffix = ".qa"
        matchingFallbacks += "release"
    }
    sourceSets.getByName("phoneQa") {
        res.srcDir("src/internal/res")
    }

    sourceSets.getByName("internal").res.srcDir("src/internalTarget/res")
    sourceSets.getByName("phoneQa").res.srcDir("src/phoneQaTarget/res")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        noCompress += listOf("pdf", "ogg", "mp3", "m4a", "wav", "woff2", "json")
    }
}

val syncWebAssets by tasks.registering(Sync::class) {
    from("../../ma3a-rasool") {
        exclude(
            "*.cmd",
            "serve-local.js",
            "*.bat",
            ".git/**",
            ".idea/**",
            ".vscode/**",
            "node_modules/**",
            "verify*.*",
            "*.md",
            "*.jks",
            "*.keystore",
            "keystore.properties",
            "assets/adhkar/hisn.json"
        )
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild").configure {
    dependsOn(syncWebAssets)
}

androidComponents.onVariants { variant ->
    if (variant.buildType !in listOf("internal", "phoneQa")) return@onVariants
    variant.outputs.forEach {
        it.versionCode.set(if (variant.buildType == "phoneQa") 17 else 6)
        it.versionName.set(if (variant.buildType == "phoneQa") "1.3.13-iqama" else "1.3.0-internal")
    }
}

dependencies {
    implementation("com.google.android.gms:play-services-ads:25.6.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime:2.10.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("com.android.billingclient:billing:8.3.0")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
}

