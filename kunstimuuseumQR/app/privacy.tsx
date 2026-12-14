import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LanguageToggle } from '@/components/language-toggle';
import { Palette, Shape } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';

// PLACEHOLDER — privacy notice.
const sections = {
  et: [
    ['Vastutav töötleja', '[MUUSEUMI NIMI], [aadress], [e-post]. (Kohatäide — täpsustamisel.)'],
    ['Milliseid andmeid kogume', 'Ainult sinu e-posti aadressi, kui otsustad auhinnaloosis osaleda, ning anonüümse seadme-ID, mis tagab, et iga pakki mängitakse üks kord.'],
    ['Milleks', 'Nädala auhinnaloosi läbiviimiseks ja võitjaga ühenduse võtmiseks. Andmeid ei kasutata turunduseks ega anta kolmandatele isikutele.'],
    ['Õiguslik alus', 'Sinu nõusolek. Võid nõusoleku igal ajal tagasi võtta, kirjutades [e-post].'],
    ['Säilitamine', 'Loosimisest mitte võitnute e-posti aadressid kustutatakse loosimise hetkel. Võitja aadress kustutatakse pärast auhinna üleandmist.'],
    ['Sinu õigused', 'Sul on õigus oma andmetega tutvuda, neid parandada või kustutada ning esitada kaebus Andmekaitse Inspektsioonile.'],
  ],
  en: [
    ['Controller', '[MUSEUM NAME], [address], [email]. (Placeholder — to be confirmed.)'],
    ['What we collect', 'Only your email address if you choose to enter the prize draw, plus an anonymous device ID that makes sure each pack is played once.'],
    ['Why', 'To run the weekly prize draw and contact the winner. The data is not used for marketing or shared with third parties.'],
    ['Legal basis', 'Your consent. You can withdraw it at any time by writing to [email].'],
    ['Retention', "Email addresses of everyone who did not win are deleted when the draw runs. The winner's address is deleted once the prize has been handed over."],
    ['Your rights', 'You can access, correct or delete your data, and complain to the Estonian Data Protection Inspectorate.'],
  ],
} as const;

export default function PrivacyScreen() {
  const router = useRouter();
  const { language } = useLanguage();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <LanguageToggle />
        <View style={styles.header}>
          <Text style={styles.label}>{language === 'et' ? 'Kohatäide' : 'Placeholder'}</Text>
          <Text style={styles.title}>{language === 'et' ? 'Privaatsustingimused' : 'Privacy notice'}</Text>
        </View>
        {sections[language].map(([heading, body]) => (
          <View key={heading} style={styles.section}>
            <Text style={styles.heading}>{heading}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
        <TouchableOpacity style={styles.button} onPress={() => router.back()}>
          <Text style={styles.buttonText}>{language === 'et' ? 'Tagasi' : 'Back'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.white },
  content: { padding: 20, paddingBottom: 40 },
  header: { backgroundColor: Palette.black, padding: 24, marginBottom: 24, borderRadius: Shape.radius },
  label: { color: Palette.gray, fontSize: 12, fontWeight: '800', letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12 },
  title: { color: Palette.white, fontSize: 28, fontWeight: '900' },
  section: { borderLeftWidth: 6, borderLeftColor: Palette.black, paddingLeft: 14, marginBottom: 20 },
  heading: { fontSize: 12, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase', color: Palette.black, marginBottom: 6 },
  body: { fontSize: 15, lineHeight: 22, color: Palette.black },
  button: { backgroundColor: Palette.black, paddingVertical: 18, alignItems: 'center', borderRadius: Shape.radius, marginTop: 8 },
  buttonText: { color: Palette.white, fontSize: 14, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase' },
});
