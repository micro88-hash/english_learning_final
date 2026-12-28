# English Learning Final (LolaSpeak) – offline Android app

LolaSpeak is an English speaking app. It runs **without any internet connection**. The content database, speech
recognition, text-to-speech, pronunciation scoring and the AI conversation tutor all run on the device.

This repository holds:

- `app_image_data/`: every picture the app shows. People in photos are drawn as simple flat avatars. The folder layout
  is in [app_image_data/README.md](app_image_data/README.md). The same pictures are in the release as one download,
  `app_image_data.zip`.
- The source code: `app/` (Android app), `shared/` and `web/` (web and PC version), `videocache/`, `tools/` (content
  pipelines), `db/` (content databases without translations: `backend.db`, and `backend_no_tran.db`, the one the app
  ships), and the Gradle build files. The project overview is in [docs/PROJECT_README.md](docs/PROJECT_README.md).
- `docs/AI_CHAT_CONTENT.md`: how to add or change the AI chat templates and questions.
- **Releases**: the complete project (it adds the content pack `obb/`, the offline Maven mirror and the signed APKs) as one ZIP split into parts of 50 MB or less. It contains the source code, every
  Gradle plugin and library, the Gradle distribution, the content pack (OBB) and signed APKs.

**➡ Download:** [Releases](../../releases/latest)

## What's in this version

- English-only database `backend_no_tran.db`: the translations were removed. Grammar lessons keep their English
  examples and tables.
- The Journey section pictures (and all other photos of people) use simple avatars.
- Episodes play as audio, with the episode picture on screen.
- Everything works offline: Journey, AI Speaking, Reading Chats, Words, Grammar, Pronunciation.

## Get it

1. Download all `english_learning_final.zip.NNN` parts, plus `join.bat` / `join.sh` and `SHA256SUMS.txt`, into one
   folder.
2. Join the parts:
   - Windows: double-click `join.bat`.
   - Linux/macOS: run `sh join.sh`, or `cat english_learning_final.zip.0* > english_learning_final.zip`.
3. Optional: check `english_learning_final.zip` against the last line of `SHA256SUMS.txt`.
4. Unzip it. This gives the `en_final/` folder.

## Install the app

The APKs and the OBB are in `en_final/released_version/`. The steps are in `en_final/released_version/README.txt`:

```
adb install -r LolaSpeak-12.12.1-arm64-v8a.apk          # or -x86_64 for emulators, -armeabi-v7a for old phones
adb shell mkdir -p /sdcard/Android/obb/com.lolaspeak.lolaspeak
adb push main.607.com.lolaspeak.lolaspeak.obb /sdcard/Android/obb/com.lolaspeak.lolaspeak/
```

## Build it offline

You need JDK 21 and the Android SDK (compileSdk 36). In `en_final/`, run:

```
gradlew --offline assembleRelease     # APKs
gradlew --offline packageObb          # content pack
```

- Gradle is unpacked from `gradle/wrapper/gradle-9.4.1-bin.zip`.
- All dependencies come from `offline/maven-repo`.
- No network is used.

More details are in `en_final/README.md`.

## Add AI chat templates and questions

The tutor's lines and questions are JSON files that you can add or change at any time, with no new APK.
See [docs/AI_CHAT_CONTENT.md](docs/AI_CHAT_CONTENT.md).
