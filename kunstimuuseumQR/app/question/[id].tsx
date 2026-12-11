import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { questions, languageNames } from '@/constants/questions';
import { useLanguage } from '@/contexts/LanguageContext';
import { Palette, Shape } from '@/constants/theme';

const imageMap: Record<string, any> = {
  'Chateau_Montsoreau_Loire.jpg': require('@/assets/images/Chateau_Montsoreau_Loire.jpg'),
};

type AnswerState = 'idle' | 'correct' | 'wrong' | 'inactive';

export default function QuestionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const scrollIndicatorAnim = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  const question = questions[id as string];

  // Scroll indicator animation effect after answering
  useEffect(() => {
    if (isAnswered) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(scrollIndicatorAnim, {
            toValue: 10,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(scrollIndicatorAnim, {
            toValue: 0,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [isAnswered]);

  // Error handling for invalid question ID
  if (!question) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.notFound}>
          <View style={styles.questionHeader}>
            <Text style={styles.questionNumber}>Error</Text>
            <Text style={styles.questionText}>Question Not Found</Text>
          </View>
          <Text style={styles.notFoundText}>Question ID: {id}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => router.back()}>
            <Text style={styles.primaryButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const handleAnswerPress = (index: number) => {
    if (isAnswered) return;
    setSelectedAnswer(index);
    setIsAnswered(true);
  };

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: false }
  );

  const scrollIndicatorOpacity = scrollY.interpolate({
    inputRange: [0, 200],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  // Without colors, answer states are shown by fill: black = correct, gray = wrong pick.
  const getAnswerState = (index: number): AnswerState => {
    if (!isAnswered) return 'idle';
    if (index === question.correctAnswer) return 'correct';
    if (index === selectedAnswer) return 'wrong';
    return 'inactive';
  };

  const isCorrect = selectedAnswer === question.correctAnswer;
  const correctLetter = String.fromCharCode(65 + question.correctAnswer);
  const continueLabel = language === 'et' ? 'Jätka' : 'Continue';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        onScroll={handleScroll}
        scrollEventThrottle={16}>
        {/* Language Selector */}
        <View style={styles.languageSelector}>
          {(['et', 'en'] as const).map((lang) => (
            <TouchableOpacity
              key={lang}
              style={[styles.languageButton, language === lang && styles.languageButtonActive]}
              onPress={() => setLanguage(lang)}>
              <Text
                style={[
                  styles.languageButtonText,
                  language === lang && styles.languageButtonTextActive,
                ]}>
                {languageNames[lang]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Question and image section */}
        <View style={styles.questionHeader}>
          <Text style={styles.questionNumber}>
            {language === 'et' ? 'Küsimus' : 'Question'} {String(id).padStart(2, '0')}
          </Text>
          <Text style={styles.questionText}>{question.question[language]}</Text>
        </View>
        {question.image && imageMap[question.image] && (
          <View style={styles.imageFrame}>
            <Image
              source={imageMap[question.image]}
              style={styles.questionImage}
              resizeMode="cover"
            />
          </View>
        )}

        {/* Answer selection section */}
        <View style={styles.answersContainer}>
          {question.answers[language].map((answer, index) => {
            const state = getAnswerState(index);
            return (
              <TouchableOpacity
                key={index}
                activeOpacity={0.7}
                style={[styles.answerButton, answerStyles[state].button]}
                onPress={() => handleAnswerPress(index)}
                disabled={isAnswered}>
                <View style={[styles.letterBox, answerStyles[state].letterBox]}>
                  <Text style={[styles.letterText, answerStyles[state].letterText]}>
                    {String.fromCharCode(65 + index)}
                  </Text>
                </View>
                <Text style={[styles.answerText, answerStyles[state].text]}>{answer}</Text>
                {state === 'correct' && <Text style={[styles.mark, styles.markLight]}>✓</Text>}
                {state === 'wrong' && <Text style={styles.mark}>✗</Text>}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Result feedback section */}
        {isAnswered && (
          <View style={[styles.resultContainer, isCorrect ? styles.resultCorrect : styles.resultWrong]}>
            <Text style={[styles.resultLabel, isCorrect && styles.resultLabelLight]}>
              {isCorrect
                ? language === 'et' ? 'Õige' : 'Correct'
                : language === 'et' ? 'Vale' : 'Incorrect'}
            </Text>
            <Text style={[styles.resultText, isCorrect && styles.resultTextLight]}>
              {isCorrect
                ? language === 'et' ? 'Õige vastus!' : 'Well done!'
                : language === 'et'
                  ? `Õige vastus oli ${correctLetter}.`
                  : `The correct answer was ${correctLetter}.`}
            </Text>
            <TouchableOpacity
              style={isCorrect ? styles.invertedButton : styles.primaryButton}
              onPress={() => router.back()}>
              <Text style={isCorrect ? styles.invertedButtonText : styles.primaryButtonText}>
                {continueLabel} →
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Scroll indicator after answering */}
      {isAnswered && (
        <Animated.View
          style={[
            styles.scrollIndicatorFixed,
            {
              opacity: scrollIndicatorOpacity,
              transform: [{ translateY: scrollIndicatorAnim }],
            },
          ]}
          pointerEvents="none">
          <View style={styles.scrollIndicatorBox}>
            <Text style={styles.scrollIndicatorText}>↓</Text>
          </View>
          <Text style={styles.scrollHintText}>{continueLabel}</Text>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

const LETTER_BOX = 44;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.white,
  },
  container: {
    flex: 1,
    backgroundColor: Palette.white,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 40,
  },

  // Language selector: two joined squares
  languageSelector: {
    flexDirection: 'row',
    alignSelf: 'flex-end',
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    marginBottom: 20,
  },
  languageButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Palette.white,
    borderRadius: Shape.radius,
  },
  languageButtonActive: {
    backgroundColor: Palette.black,
  },
  languageButtonText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: Palette.black,
  },
  languageButtonTextActive: {
    color: Palette.white,
  },

  // Question block
  questionHeader: {
    backgroundColor: Palette.black,
    padding: 24,
    borderRadius: Shape.radius,
  },
  questionNumber: {
    color: Palette.gray,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  questionText: {
    color: Palette.white,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
  },
  imageFrame: {
    borderWidth: Shape.borderThick,
    borderTopWidth: 0,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    backgroundColor: Palette.gray,
  },
  questionImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: Shape.radius,
  },

  // Answers
  answersContainer: {
    gap: 12,
    marginTop: 24,
  },
  answerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    paddingRight: 16,
    backgroundColor: Palette.white,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
  },
  letterBox: {
    width: LETTER_BOX,
    height: LETTER_BOX,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.black,
    borderRadius: Shape.radius,
  },
  letterText: {
    fontSize: 18,
    fontWeight: '900',
    color: Palette.white,
  },
  answerText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: Palette.black,
  },
  mark: {
    fontSize: 22,
    fontWeight: '900',
    color: Palette.black,
  },
  markLight: {
    color: Palette.white,
  },

  // Result
  resultContainer: {
    marginTop: 24,
    padding: 24,
    borderRadius: Shape.radius,
    borderWidth: Shape.borderThick,
    borderColor: Palette.black,
  },
  resultCorrect: {
    backgroundColor: Palette.black,
  },
  resultWrong: {
    backgroundColor: Palette.gray,
  },
  resultLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 3,
    textTransform: 'uppercase',
    color: Palette.black,
    marginBottom: 8,
  },
  resultLabelLight: {
    color: Palette.gray,
  },
  resultText: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '900',
    color: Palette.black,
    marginBottom: 20,
  },
  resultTextLight: {
    color: Palette.white,
  },

  // Buttons
  primaryButton: {
    backgroundColor: Palette.black,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: Shape.radius,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: Palette.white,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  invertedButton: {
    backgroundColor: Palette.white,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: Shape.radius,
    alignItems: 'center',
  },
  invertedButtonText: {
    color: Palette.black,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },

  // Not found
  notFound: {
    flex: 1,
    padding: 20,
    backgroundColor: Palette.white,
  },
  notFoundText: {
    fontSize: 16,
    color: Palette.black,
    marginVertical: 20,
  },

  // Scroll indicator
  scrollIndicatorFixed: {
    position: 'absolute',
    bottom: 90,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1000,
  },
  scrollIndicatorBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.black,
    borderWidth: Shape.border,
    borderColor: Palette.white,
    borderRadius: Shape.radius,
  },
  scrollIndicatorText: {
    fontSize: 24,
    fontWeight: '900',
    color: Palette.white,
  },
  scrollHintText: {
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: Palette.white,
    backgroundColor: Palette.black,
  },
});

// Per-state overrides for answer rows (monochrome replaces green/red feedback).
const answerStyles = {
  idle: StyleSheet.create({
    button: {},
    letterBox: {},
    letterText: {},
    text: {},
  }),
  correct: StyleSheet.create({
    button: { backgroundColor: Palette.black },
    letterBox: { backgroundColor: Palette.white },
    letterText: { color: Palette.black },
    text: { color: Palette.white },
  }),
  wrong: StyleSheet.create({
    button: { backgroundColor: Palette.gray },
    letterBox: { backgroundColor: Palette.white, borderWidth: Shape.border, borderColor: Palette.black },
    letterText: { color: Palette.black },
    text: { textDecorationLine: 'line-through' },
  }),
  inactive: StyleSheet.create({
    button: { borderColor: Palette.gray },
    letterBox: { backgroundColor: Palette.gray },
    letterText: { color: Palette.black },
    text: {},
  }),
} as const;
