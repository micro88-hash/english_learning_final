# Lola Speak for web and PC

The Android app as a web site (installable, works offline) and as a Windows program. Both use one React app; the PC
version is the same app in Electron. The tutor engine and the pronunciation scorer are the Kotlin code of `../shared`,
compiled to JavaScript, so they answer like the Android app.

```
apps/web            React app (Vite)
apps/desktop        Electron: window, lola:// file server, microphone permission, file dialogs, installer
packages/data       database: SQLite in a worker, the Room queries and repositories in TypeScript
packages/speech     recorder, player, speech recognition, voices, scoring, tutor (all in web workers)
packages/platform   content pack, files, offline download, what differs between browser and PC
packages/shared-kt  the compiled Kotlin code (dist/ is made by Gradle)
content-dist        the content pack: database, models, sounds, pictures (made by a script, 680 MB)
hosting             sample configurations for nginx and IIS
tests               data, scoring and tutor tests in Node
```

## Build

Needs Node 22, pnpm 12, Python 3 and what the Android build needs (JDK 21, `offline/maven-repo` or its copy).

```powershell
cd web
pnpm install --frozen-lockfile   # needs internet the first time on a PC (packages, and a check of the lockfile); later --offline works
pnpm vendor            # speech engine  -> packages/speech/vendor
pnpm content           # ../obb/content -> content-dist   (after every change of the content pack or the database)
pnpm kotlin            # ../shared      -> packages/shared-kt/dist   (after every change of the Kotlin code)

pnpm dev               # http://localhost:5173
pnpm build             # apps/web/dist
pnpm preview           # the built site on http://localhost:4173

pnpm dev:desktop       # the built site in Electron
pnpm build:desktop     # apps/desktop/release/Lola Speak Setup <version>.exe   (about 10 minutes; the first time it downloads its packing tools)
```

The version of the PC version is in `apps/desktop/package.json`, the one of the web version in `apps/web/package.json`.

## Put the web version on a server

Copy `apps/web/dist` to the root of the site and `content-dist` to `/content` of the **same** site. It needs:

- https (the microphone, the storage and the offline mode do not work without it; `localhost` is an exception)
- `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on every answer; without
  them the speech engines run on one thread and are several times slower
- Range requests, and the file types `.onnx .ort .db .tsv .webmanifest`

`hosting/nginx.conf` and `hosting/web.config` do this. There is no server program: progress stays in the browser of the
learner. *Settings → Save a backup* moves it to another browser, the PC version or the Android app.

## Test

```powershell
pnpm typecheck
pnpm --filter @lola/desktop compile ; pnpm test
..\gradlew --offline :shared:jvmTest       # from the folder above
```

`tests/parity` holds real recordings and scripted conversations with the results of the JVM build. `jvmTest` checks them
on the JVM, `pnpm test` checks them on the JavaScript build. After a wanted change of scores, tutor content or engine,
write them again with `LOLA_PARITY_UPDATE=1` set for `jvmTest`.

## Different from Android

- Journey tips and watch lessons are read aloud, because their videos are not in the content pack.
- Study Buddy makes its tasks from the learner's words and the phrase packs. On Android a server makes them.
- No reminders, no Watch tab and no weekly league. The first launch does not ask "How did you hear about us?".
- Words without a translation show their English description.
