import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Palette, Shape } from '@/constants/theme';

const QUESTION_IDS = [1, 2, 3, 4, 5];

export default function Question() {
  const router = useRouter();

  // Hardcoded question IDs for development/testing. In production, the questions are accessed via QR code scanning.
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header block */}
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Kunstimuuseum</Text>
          <Text style={styles.title}>Museum{'\n'}Quiz</Text>
          <View style={styles.headerRule} />
          <Text style={styles.subtitle}>Scan QR codes or tap a square below to test questions</Text>
        </View>

        {/* Square question tiles */}
        <Text style={styles.sectionLabel}>Questions</Text>
        <View style={styles.grid}>
          {QUESTION_IDS.map((num) => (
            <TouchableOpacity
              key={num}
              activeOpacity={0.7}
              style={styles.tile}
              onPress={() => router.push(`/question/${num}`)}>
              <Text style={styles.tileLabel}>Q</Text>
              <Text style={styles.tileNumber}>{String(num).padStart(2, '0')}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* QR format info */}
        <View style={styles.infoContainer}>
          <Text style={styles.sectionLabel}>QR Code Format</Text>
          <Text style={styles.infoText}>kunstimuuseumqr://question/1</Text>
          <Text style={styles.infoText}>kunstimuuseumqr://question/2</Text>
          <Text style={styles.infoSubtext}>Replace number with question ID</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const GAP = 12;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.white,
  },
  container: {
    padding: 20,
    backgroundColor: Palette.white,
  },
  header: {
    backgroundColor: Palette.black,
    padding: 24,
    marginBottom: 32,
    borderRadius: Shape.radius,
  },
  eyebrow: {
    color: Palette.gray,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  title: {
    color: Palette.white,
    fontSize: 44,
    lineHeight: 46,
    fontWeight: '900',
    letterSpacing: -1,
    textTransform: 'uppercase',
  },
  headerRule: {
    width: 48,
    height: 6,
    backgroundColor: Palette.white,
    marginVertical: 20,
  },
  subtitle: {
    color: Palette.gray,
    fontSize: 15,
    lineHeight: 22,
  },
  sectionLabel: {
    color: Palette.black,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: GAP,
    marginBottom: 32,
  },
  tile: {
    // Two squares per row
    width: '48%',
    aspectRatio: 1,
    backgroundColor: Palette.white,
    borderWidth: Shape.borderThick,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    padding: 14,
    justifyContent: 'space-between',
  },
  tileLabel: {
    color: Palette.black,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
  },
  tileNumber: {
    color: Palette.black,
    fontSize: 56,
    lineHeight: 60,
    fontWeight: '900',
    alignSelf: 'flex-end',
  },
  infoContainer: {
    backgroundColor: Palette.gray,
    padding: 20,
    borderRadius: Shape.radius,
  },
  infoText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    color: Palette.black,
    padding: 10,
    backgroundColor: Palette.white,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    marginBottom: 8,
  },
  infoSubtext: {
    fontSize: 12,
    color: Palette.black,
    marginTop: 4,
  },
});
