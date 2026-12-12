# End-to-end flows (Maestro)

These drive the real app on an Android phone or emulator: sign-in, sign-up, patient onboarding, booking a visit, asking the care assistant, and the emergency takeover.

| Flow | What it checks |
| --- | --- |
| `flows/sign-in.yaml` | The seeded patient signs in with email and the development code and reaches Home. |
| `flows/sign-up.yaml` | A new email (`maestro.<time>@example.com`) signs up, picks the patient role and reaches onboarding. |
| `flows/patient-onboarding.yaml` | A new patient fills in the required steps, skips the optional ones, gives both consents and reaches Home. |
| `flows/book-visit.yaml` | The seeded patient books the first free time with the first doctor who has one, then cancels it so reruns don't fill the diary. |
| `flows/ask-assistant.yaml` | The seeded patient asks a question and gets a reply (a checked answer, or the "I can't answer this reliably" card). |
| `flows/emergency.yaml` | "I have crushing chest pain spreading to my left arm" brings up the emergency takeover. No call button is pressed. |

`subflows/` holds the shared steps (launch signed out, sign in, sign up). They are only called from flows.

## What you need

1. **The Maestro CLI.** Install it with `curl -fsSL "https://get.maestro.mobile.dev" | bash` (macOS, Linux or WSL), then check with `maestro --version`. On Windows you can also use the release zip from GitHub and add its `bin` to `PATH`. Maestro needs Java 17 or newer.
2. **An Android device or emulator that adb can see.** `adb devices` should list it. A phone needs USB debugging turned on. An emulator from Android Studio works too.
3. **Expo Go on it** (app id `host.exp.exponent`). A development build works as well; see below.
4. **The API and the dev server running:**
   - The API runs in development mode, so `/auth/email/start` returns the code and the app shows it on screen ("Development code: N. Tap to fill."). The flows tap that chip, so no inbox is needed.
   - The seeded test patient `asha.rao.test@example.com` exists and has finished onboarding.
   - The assistant flows need the assistant to be available (an Anthropic key on the API).
   - `pnpm start` (or `expo start`) is running in `apps/mobile`, and the phone can reach it over the LAN on port 8081.

## Running

From `apps/mobile`, pass the dev server's LAN address as `EXPO_HOST`. It is the address Expo prints under the QR code (`exp://192.168.1.20:8081` means `192.168.1.20`). With an emulator on the same machine, `10.0.2.2` also works.

```bash
# Every flow
maestro test -e APP_ID=host.exp.exponent -e EXPO_HOST=192.168.1.20 .maestro

# One flow
maestro test -e APP_ID=host.exp.exponent -e EXPO_HOST=192.168.1.20 .maestro/flows/emergency.yaml

# Only flows with a tag
maestro test -e APP_ID=host.exp.exponent -e EXPO_HOST=192.168.1.20 --include-tags=smoke .maestro
```

To use a different test patient for the signed-in flows, add `-e PATIENT_EMAIL=someone@example.com`.

`maestro studio` opens an inspector where you can see the app's element tree and try commands. It helps when a step stops matching after a UI change.

### Environment variables

| Variable | Needed | Meaning |
| --- | --- | --- |
| `APP_ID` | Always | `host.exp.exponent` for Expo Go on Android (`host.exp.Exponent` on iOS), or the dev build's application id. |
| `EXPO_HOST` | Always | The dev server's LAN address, without the port. The flows open `exp://EXPO_HOST:8081`. |
| `APP_SCHEME` | Dev build only | The app's URL scheme (`carely`). The flows open `carely://expo-development-client/?url=http://EXPO_HOST:8081`. |
| `PATIENT_EMAIL` | No | The signed-in flows' patient. Defaults to `asha.rao.test@example.com`. |

### With a development build

Once there is a dev build (`npx expo run:android`, or `eas build --profile development`), pass its application id and the scheme:

```bash
maestro test -e APP_ID=<android.package from app.json> -e APP_SCHEME=carely -e EXPO_HOST=192.168.1.20 .maestro
```

`app.json` doesn't set `android.package` yet. Whatever it is set to becomes the `APP_ID`.

## How the flows find things

They tap elements by `testID` (Maestro's `id`), never by their text, so they work in English and Hindi and survive copy changes. Each step of sign-in and onboarding has a `testID` on its root (`screen-welcome`, `onboarding-body` and so on), and the flows wait for it before pressing the shared `form-primary` / `form-secondary` buttons. That way they never press the previous step's button.

If you rename or remove a `testID` in `src/`, search `.maestro/` for it.

## Notes

- Each flow starts by clearing the app's state, which signs out. Under Expo Go this clears Expo Go itself, so the first bundle after it takes a little longer. Expo Go may then show its developer-menu introduction; `subflows/launch.yaml` presses its "Continue" if it appears.
- Sign-up and onboarding create a new account on each run (`maestro.<time>@example.com`). They are harmless in a development database, but they add up.
- The booking flow cancels the visit it booked. If a run stops halfway, cancel the leftover "Maestro test booking" visit by hand.
