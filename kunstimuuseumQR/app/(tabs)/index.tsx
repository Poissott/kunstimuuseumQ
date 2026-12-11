import { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Palette, Shape } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';
import { API_URL, DevLinks, getDevLinks } from '@/lib/api';
import { resetInstallId } from '@/lib/install-id';
import { forgetPackSessions, getPackSession } from '@/lib/pack-progress';
import { LanguageToggle } from '@/components/language-toggle';

export default function Home() {
  const { language } = useLanguage();
  const et = language === 'et';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <LanguageToggle />
        {/* Header block */}
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Kunstimuuseum</Text>
          <Text style={styles.title}>{et ? 'Muuseumi\nviktoriin' : 'Museum\nQuiz'}</Text>
          <View style={styles.headerRule} />
          <Text style={styles.subtitle}>
            {et
              ? 'Leia näitusel QR-koodid ja skänni need oma telefoni kaameraga.'
              : 'Find QR codes in the exhibition and scan them with your phone camera.'}
          </Text>
        </View>

        <View style={styles.steps}>
          {(et
            ? ['Skänni QR-kood', `Vasta küsimustele — igaühele 20 sekundit`, 'Kõik õiged? Osaled nädala auhinnaloosis']
            : ['Scan a QR code', 'Answer the questions — 20 seconds each', "All correct? You're in this week's prize draw"]
          ).map((step, i) => (
            <View key={i} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>

        {__DEV__ && <DevPanel />}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Development only: opens this week's packs without scanning (links come from the local server). */
function DevPanel() {
  const router = useRouter();
  const [links, setLinks] = useState<DevLinks | null>(null);
  const [error, setError] = useState(false);
  const [started, setStarted] = useState<Record<string, boolean>>({});

  const load = useCallback(() => {
    setError(false);
    getDevLinks()
      .then(async (data) => {
        setLinks(data);
        const entries = await Promise.all(data.packs.map(async (p) => [p.id, Boolean(await getPackSession(p.id))] as const));
        setStarted(Object.fromEntries(entries));
      })
      .catch(() => setError(true));
  }, []);

  useFocusEffect(load);

  const reset = async () => {
    await forgetPackSessions(links?.packs.map((p) => p.id) ?? []);
    await resetInstallId();
    load();
  };

  return (
    <View style={styles.devPanel}>
      <Text style={styles.sectionLabel}>Dev · {links?.period ?? 'packs'}</Text>
      {error && (
        <View style={styles.infoContainer}>
          <Text style={styles.infoSubtext}>Server not reachable at</Text>
          <Text style={styles.infoText}>{API_URL}</Text>
          <TouchableOpacity style={styles.devButton} onPress={load}>
            <Text style={styles.devButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}
      {links && (
        <>
          <View style={styles.grid}>
            {links.packs.map((pack) => (
              <TouchableOpacity
                key={pack.id}
                activeOpacity={0.7}
                style={[styles.tile, started[pack.id] && styles.tilePlayed]}
                onPress={() => router.push({ pathname: '/pack/[id]', params: { id: pack.id, t: pack.token } })}>
                <View style={styles.tileTop}>
                  <Text style={styles.tileLabel}>{pack.title.en}</Text>
                  <Text style={[styles.tileStatus, started[pack.id] && styles.tileStatusPlayed]}>
                    {started[pack.id] ? 'Played' : 'New'}
                  </Text>
                </View>
                <Text style={styles.tileNumber}>{pack.id}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.infoContainer}>
            <Text style={styles.sectionLabel}>This week&apos;s QR links</Text>
            {links.packs.map((p) => (
              <Text key={p.id} style={styles.infoText}>
                {p.link}
              </Text>
            ))}
          </View>
          <TouchableOpacity style={styles.devButton} onPress={reset}>
            <Text style={styles.devButtonText}>Reset: act as a new device</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const GAP = 12;

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.white },
  container: { padding: 20, backgroundColor: Palette.white },
  header: { backgroundColor: Palette.black, padding: 24, marginBottom: 24, borderRadius: Shape.radius },
  eyebrow: { color: Palette.gray, fontSize: 12, fontWeight: '800', letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12 },
  title: { color: Palette.white, fontSize: 44, lineHeight: 46, fontWeight: '900', letterSpacing: -1, textTransform: 'uppercase' },
  headerRule: { width: 48, height: 6, backgroundColor: Palette.white, marginVertical: 20 },
  subtitle: { color: Palette.gray, fontSize: 15, lineHeight: 22 },
  steps: { gap: 10, marginBottom: 32 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: Shape.border, borderColor: Palette.black, padding: 10 },
  stepNumber: { width: 40, height: 40, backgroundColor: Palette.black, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { color: Palette.white, fontSize: 18, fontWeight: '900' },
  stepText: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: Palette.black },
  sectionLabel: { color: Palette.black, fontSize: 12, fontWeight: '800', letterSpacing: 3, textTransform: 'uppercase', marginBottom: 12 },
  devPanel: { borderTopWidth: Shape.borderThick, borderTopColor: Palette.black, borderStyle: 'dashed', paddingTop: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: GAP, marginBottom: 20 },
  tile: {
    width: '48%',
    aspectRatio: 1,
    backgroundColor: Palette.white,
    borderWidth: Shape.borderThick,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    padding: 14,
    justifyContent: 'space-between',
  },
  tilePlayed: { backgroundColor: Palette.gray },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 },
  tileLabel: { color: Palette.black, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  tileStatus: {
    color: Palette.white,
    backgroundColor: Palette.black,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  tileStatusPlayed: { color: Palette.black, backgroundColor: Palette.white },
  tileNumber: { color: Palette.black, fontSize: 72, lineHeight: 76, fontWeight: '900', alignSelf: 'flex-end' },
  infoContainer: { backgroundColor: Palette.gray, padding: 20, borderRadius: Shape.radius },
  infoText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    color: Palette.black,
    padding: 10,
    backgroundColor: Palette.white,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    marginBottom: 8,
  },
  infoSubtext: { fontSize: 12, color: Palette.black, marginBottom: 8 },
  devButton: {
    marginTop: 20,
    paddingVertical: 14,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderStyle: 'dashed',
    alignItems: 'center',
  },
  devButtonText: { color: Palette.black, fontSize: 12, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase' },
});
