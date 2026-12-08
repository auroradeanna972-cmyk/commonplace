import javax.inject.Inject

// Commonplace on the phone (8c): the web app, built by Vite into ../dist, copied into the
// app's assets at build time and shown in a WebView. Build the web app first: npm run build.
plugins {
    id("com.android.application")
}

abstract class CopyWeb : DefaultTask() {
    @get:InputFiles abstract val pages: ConfigurableFileCollection
    @get:Internal abstract val sourceDir: DirectoryProperty
    @get:OutputDirectory abstract val outputDir: DirectoryProperty

    @get:Inject abstract val fs: FileSystemOperations

    @TaskAction fun copy() {
        val dist = sourceDir.get().asFile
        if (!dist.resolve("index.html").isFile) throw GradleException("No web build in ${dist.path}: run npm run build first.")
        fs.sync {
            from(dist) { exclude("sw.js") } // the app holds its pages itself, no offline worker needed
            into(outputDir.dir("www"))
        }
    }
}

val webDist = rootProject.layout.projectDirectory.dir("../dist")
val copyWeb = tasks.register<CopyWeb>("copyWeb") {
    sourceDir.set(webDist)
    pages.from(webDist.asFileTree)
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copyWeb, CopyWeb::outputDir)
    }
}

android {
    namespace = "app.commonplace"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.commonplace"
        minSdk = 31
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.core:core:1.13.1")
}
