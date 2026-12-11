import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { languageNames } from '@/constants/questions';
import { Palette, Shape } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';

/** Two joined squares: ET | EN. The active language is filled black. */
export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();

  return (
    <View style={styles.container}>
      {(['et', 'en'] as const).map((lang) => (
        <TouchableOpacity
          key={lang}
          style={[styles.button, language === lang && styles.buttonActive]}
          onPress={() => setLanguage(lang)}>
          <Text style={[styles.text, language === lang && styles.textActive]}>
            {languageNames[lang]}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignSelf: 'flex-end',
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    marginBottom: 20,
  },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Palette.white,
    borderRadius: Shape.radius,
  },
  buttonActive: {
    backgroundColor: Palette.black,
  },
  text: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: Palette.black,
  },
  textActive: {
    color: Palette.white,
  },
});
