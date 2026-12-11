# QR-system for art museum

The app shows the quiz; the quiz server in [`../server`](../server/README.md) judges it and runs the weekly prize draw.
Questions and correct answers live only on the server.

## Flow

1. The visitor scans a pack QR code: `kunstimuuseumqr://pack/<A|B>?t=<weekly token>`.
   Codes change every week. Print them from the server admin (*QR codes*).
2. Intro screen (20 s timer warning + Start). Each pack can be played once per device.
3. Timed questions. Running out of time or leaving the app counts as a wrong answer.
4. End screen. With 100% correct, the visitor gets an entry code and can enter this week's draw with their email (consent required).

## Run locally

1. Start the server (see `../server/README.md`).
2. Point the app at it and start Expo:

   ```powershell
   # PowerShell
   $env:EXPO_PUBLIC_API_URL="http://<your computer's LAN IP>:8787"; npx expo start
   ```

   ```cmd
   :: CMD
   set "EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:8787" && npx expo start
   ```

   Without it the app uses `http://10.0.2.2:8787` (Android emulator) or `http://localhost:8787` (iOS simulator / web).
   A physical phone needs the LAN IP, on the same Wi-Fi.

In development builds the home screen lists this week's packs (from the server), so you can open them without scanning.
It also has a button that makes the device act as a new install.

Native modules `expo-secure-store`, `expo-crypto` and `expo-screen-capture` were added, so rebuild the dev client
(`npx expo run:android` / `npx expo run:ios`, or a new EAS development build).
