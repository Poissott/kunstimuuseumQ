/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';

/**
 * Monochrome palette: the app is built from black, white and one gray.
 * Green and red are reserved for answer feedback only — flat, saturated
 * fills that sit on black borders, dark enough to carry white text.
 * All shapes are square (no border radius).
 */
export const Palette = {
  black: '#000000',
  white: '#FFFFFF',
  gray: '#D9D9D9',
  green: '#00873E',
  red: '#D7261E',
} as const;

/** Shared geometry tokens for the square design language. */
export const Shape = {
  radius: 0,
  border: 2,
  borderThick: 3,
} as const;

// Light and dark use the same monochrome scheme so the design stays consistent.
const monochrome = {
  text: Palette.black,
  background: Palette.white,
  tint: Palette.black,
  icon: Palette.black,
  tabIconDefault: Palette.gray,
  tabIconSelected: Palette.white,
};

export const Colors = {
  light: monochrome,
  dark: monochrome,
};

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
