/**
 * Google sign-in.
 *
 * The API side is ready (POST /auth/google verifies the ID token against GOOGLE_CLIENT_IDS).
 * The app side needs OAuth client IDs from Google Cloud and a development build, because the
 * native Google Sign-In module isn't included in Expo Go. Until then the button explains that.
 *
 * To finish: add @react-native-google-signin/google-signin with its config plugin, set
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID, and return the ID token
 * from GoogleSignin.signIn() here.
 */
export const googleSignInAvailable = false;

export async function getGoogleIdToken(): Promise<string> {
  throw new Error(
    "Google sign-in isn't set up in this build yet. Use your email for now.",
  );
}
