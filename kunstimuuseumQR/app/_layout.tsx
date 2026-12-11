import { Stack } from 'expo-router';
import { DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { LanguageProvider } from '@/contexts/LanguageContext';
import { Palette } from '@/constants/theme';

export const unstable_settings = {
  anchor: '(tabs)',
};

// Single monochrome navigation theme, used regardless of system light/dark mode.
const MonochromeTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Palette.black,
    background: Palette.white,
    card: Palette.white,
    text: Palette.black,
    border: Palette.black,
    notification: Palette.black,
  },
};

export default function RootLayout() {
  return (
    <LanguageProvider>
      <ThemeProvider value={MonochromeTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          {/* No swipe-back: leaving a running pack should be a deliberate action. */}
          <Stack.Screen name="pack/[id]" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="privacy" options={{ headerShown: false }} />
          <Stack.Screen name="artwork/[id]" options={{ title: 'Artwork Details' }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <StatusBar style="dark" />
      </ThemeProvider>
    </LanguageProvider>
  );
}
