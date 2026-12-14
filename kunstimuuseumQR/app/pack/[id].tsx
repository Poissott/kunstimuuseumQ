import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { LanguageToggle } from '@/components/language-toggle';
import { Language } from '@/constants/questions';
import { Palette, Shape } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  AnswerResponse,
  ApiError,
  claimEntry,
  getQuestion,
  getSession,
  PackResult,
  QuestionPayload,
  startSession,
  submitAnswer,
} from '@/lib/api';
import { getInstallId } from '@/lib/install-id';
import { getPackSession, PackSession, savePackSession } from '@/lib/pack-progress';

const imageMap: Record<string, any> = {
  'Chateau_Montsoreau_Loire.jpg': require('@/assets/images/Chateau_Montsoreau_Loire.jpg'),
};

/** Shown on the intro screen before the server confirms the actual limit. */
const DEFAULT_TIME_LIMIT_S = 20;

const t = (lang: Language, et: string, en: string) => (lang === 'et' ? et : en);

type Phase =
  | { name: 'loading' }
  | { name: 'intro' }
  | { name: 'playing'; session: PackSession; resumed: boolean }
  | { name: 'finished'; session: PackSession; result: PackResult }
  | { name: 'locked' }
  | { name: 'invalid_qr' }
  | { name: 'error'; retry: () => void };

/**
 * Entry point after scanning a pack QR code: kunstimuuseumqr://pack/<id>?t=<weekly token>.
 * The server deals the questions, keeps the time and decides the result;
 * the app only displays and reports what the player does.
 */
export default function PackScreen() {
  const params = useLocalSearchParams<{ id: string; t?: string }>();
  const packId = String(params.id ?? '').toUpperCase();
  const qrToken = params.t ? String(params.t) : '';
  const router = useRouter();
  const { language } = useLanguage();
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });

  // Where to start: an existing session for this pack (result or resume), else the intro.
  const load = useCallback(async () => {
    setPhase({ name: 'loading' });
    try {
      const local = await getPackSession(packId);
      if (local) {
        try {
          const status = await getSession(local.sessionId, local.sessionToken);
          setPhase(
            status.finished
              ? { name: 'finished', session: local, result: status.result }
              : { name: 'playing', session: local, resumed: true }
          );
          return;
        } catch (err) {
          // 401: the server no longer knows this session (e.g. dev database reset) — start over.
          if (!(err instanceof ApiError && err.status === 401)) throw err;
        }
      }
      setPhase(qrToken ? { name: 'intro' } : { name: 'invalid_qr' });
    } catch {
      setPhase({ name: 'error', retry: load });
    }
  }, [packId, qrToken]);

  useEffect(() => {
    load();
  }, [load]);

  // Block Android hardware back while questions are running.
  useEffect(() => {
    if (phase.name !== 'playing') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [phase.name]);

  const goHome = () => router.replace('/');

  const handleStart = async () => {
    setPhase({ name: 'loading' });
    try {
      const started = await startSession(packId, qrToken, await getInstallId());
      const session = { sessionId: started.sessionId, sessionToken: started.sessionToken };
      await savePackSession(packId, session);
      setPhase({ name: 'playing', session, resumed: false });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'network_error';
      if (code === 'already_played') setPhase({ name: 'locked' });
      else if (code === 'invalid_qr' || code === 'unknown_pack') setPhase({ name: 'invalid_qr' });
      else setPhase({ name: 'error', retry: () => setPhase({ name: 'intro' }) });
    }
  };

  const home = t(language, 'Avalehele', 'Home');

  switch (phase.name) {
    case 'loading':
      return <LoadingScreen />;
    case 'intro':
      return <IntroView packId={packId} onStart={handleStart} onCancel={goHome} />;
    case 'playing':
      return (
        <PlayView
          session={phase.session}
          resumed={phase.resumed}
          onFinished={(result) => setPhase({ name: 'finished', session: phase.session, result })}
        />
      );
    case 'finished':
      return (
        <EndView
          packId={packId}
          session={phase.session}
          result={phase.result}
          onResult={(result) => setPhase({ name: 'finished', session: phase.session, result })}
          onHome={goHome}
        />
      );
    case 'locked':
      return (
        <MessageScreen
          label={`${t(language, 'Komplekt', 'Pack')} ${packId}`}
          title={t(language, 'Juba mängitud', 'Already played')}
          body={t(
            language,
            'Seda komplekti on sellel seadmel juba mängitud. Iga komplekti saab mängida ainult üks kord.',
            'This pack has already been played on this device. Each pack can only be played once.'
          )}
          buttonLabel={home}
          onPress={goHome}
        />
      );
    case 'invalid_qr':
      return (
        <MessageScreen
          label={`${t(language, 'Pakk', 'Pack')} ${packId}`}
          title={t(language, 'QR-kood ei kehti', 'QR code not valid')}
          body={t(
            language,
            'See QR-kood on aegunud või vigane. Skanni kood muuseumis näituse juures.',
            'This QR code has expired or is invalid. Scan the code at the exhibit in the museum.'
          )}
          buttonLabel={home}
          onPress={goHome}
        />
      );
    case 'error':
      return (
        <MessageScreen
          label={t(language, 'Viga', 'Error')}
          title={t(language, 'Ühenduse viga', 'Connection problem')}
          body={t(language, 'Serveriga ei saadud ühendust. Kontrolli internetiühendust.', 'Could not reach the server. Check your internet connection.')}
          buttonLabel={t(language, 'Proovi uuesti', 'Try again')}
          onPress={phase.retry}
        />
      );
  }
}

/* ───────────────────────────── Intro ───────────────────────────── */

function IntroView({ packId, onStart, onCancel }: { packId: string; onStart: () => void; onCancel: () => void }) {
  const { language } = useLanguage();
  const s = DEFAULT_TIME_LIMIT_S;
  const rules = [
    t(language, `Igale küsimusele vastamiseks on ${s} sekundit.`, `You have ${s} seconds to answer each question.`),
    t(language, 'Taimer käivitub kohe, kui vajutad „Alusta“.', 'The timer starts as soon as you press Start.'),
    t(language, 'Kui aeg saab otsa, loetakse vastus valeks.', 'If time runs out, the answer counts as wrong.'),
    t(language, 'Rakendusest lahkumine küsimuse ajal loetakse valeks vastuseks.', 'Leaving the app during a question counts as a wrong answer.'),
    t(language, 'Komplekti saab sellel seadmel mängida ainult üks kord.', 'This pack can be played only once on this device.'),
    t(language, 'Vasta kõigile õigesti ja osale nädala auhinnaloosis!', "Answer everything correctly to enter this week's prize draw!"),
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.contentContainer}>
        <LanguageToggle />

        <View style={styles.blackBlock}>
          <Text style={styles.label}>{t(language, 'Pakk', 'Pack')}</Text>
          <Text style={styles.packLetter}>{packId}</Text>
        </View>

        <View style={styles.timerBadgeRow}>
          <View style={styles.timerBadge}>
            <Text style={styles.timerBadgeNumber}>{s}</Text>
            <Text style={styles.timerBadgeUnit}>{t(language, 'sek', 'sec')}</Text>
          </View>
          <Text style={styles.timerBadgeCaption}>
            {t(language, 'Tähelepanu! Iga küsimus on ajapiiranguga.', 'Heads up! Every question is timed.')}
          </Text>
        </View>

        <View style={styles.rulesBox}>
          {rules.map((rule, i) => (
            <View key={i} style={styles.ruleRow}>
              <View style={styles.ruleBullet} />
              <Text style={styles.ruleText}>{rule}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity style={styles.primaryButton} onPress={onStart}>
          <Text style={styles.primaryButtonText}>{t(language, 'Alusta', 'Start')} →</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={onCancel}>
          <Text style={styles.secondaryButtonText}>{t(language, 'Mitte praegu', 'Not now')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ───────────────────────────── Play ───────────────────────────── */

type Feedback = { status: 'pending' } | { status: 'done'; response: AnswerResponse } | { status: 'failed' };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function PlayView({
  session,
  resumed,
  onFinished,
}: {
  session: PackSession;
  resumed: boolean;
  onFinished: (result: PackResult) => void;
}) {
  const { language } = useLanguage();
  const [question, setQuestion] = useState<QuestionPayload | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [scrollIndicatorAnim] = useState(() => new Animated.Value(0));
  const [scrollY] = useState(() => new Animated.Value(0));
  const answeredRef = useRef(false);
  const lastSubmit = useRef<{ choice: number | null; reason?: 'timeout' | 'left_app' } | null>(null);
  const deadline = useRef(0);
  const firstLoad = useRef(true);

  /** Sends the answer; retries survive short network drops (timers pause while the app is in the background). */
  const send = useCallback(
    async (position: number, choice: number | null, reason?: 'timeout' | 'left_app') => {
      setFeedback({ status: 'pending' });
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const response = await submitAnswer(session.sessionId, session.sessionToken, position, choice, reason);
          setFeedback({ status: 'done', response });
          return;
        } catch (err) {
          // The server already closed this question (e.g. it timed out there): reload to sync.
          if (err instanceof ApiError && err.status === 409) {
            setFeedback({ status: 'done', response: { correct: false, outcome: 'timeout', finished: false, result: null } });
            return;
          }
          await sleep(1500);
        }
      }
      setFeedback({ status: 'failed' });
    },
    [session]
  );

  const answer = useCallback(
    (choice: number | null, reason?: 'timeout' | 'left_app') => {
      if (answeredRef.current || !question) return;
      answeredRef.current = true;
      setSelected(choice);
      lastSubmit.current = { choice, reason };
      send(question.position, choice, reason);
    },
    [question, send]
  );

  // Parent passes a new callback each render; keep the latest in a ref so loading isn't re-triggered.
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  const loadQuestion = useCallback(async () => {
    try {
      const res = await getQuestion(session.sessionId, session.sessionToken);
      if (res.finished) {
        onFinishedRef.current(res.result);
        return;
      }
      answeredRef.current = false;
      deadline.current = Date.now() + res.remainingMs;
      setSelected(null);
      setFeedback(null);
      setRemainingMs(res.remainingMs);
      setQuestion(res);
      // Re-opened the app in the middle of a question: that counts as having left it.
      if (resumed && firstLoad.current && res.remainingMs < res.timeLimitS * 1000 - 1500) {
        answeredRef.current = true;
        lastSubmit.current = { choice: null, reason: 'left_app' };
        send(res.position, null, 'left_app');
      }
      firstLoad.current = false;
    } catch {
      setLoadFailed(true);
    }
  }, [session, resumed, send]);

  useEffect(() => {
    // Fetch on mount; state is only set after the network response, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadQuestion();
  }, [loadQuestion]);

  const isAnswered = feedback !== null;

  // Countdown against the server-given remaining time.
  useEffect(() => {
    if (!question || isAnswered) return;
    const interval = setInterval(() => {
      const left = Math.max(0, deadline.current - Date.now());
      setRemainingMs(left);
      if (left === 0) answer(null, 'timeout');
    }, 100);
    return () => clearInterval(interval);
  }, [question, isAnswered, answer]);

  // Leaving the app during a question counts as a wrong answer (no warning).
  useEffect(() => {
    if (!question || isAnswered) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') answer(null, 'left_app');
    });
    return () => sub.remove();
  }, [question, isAnswered, answer]);

  // Bouncing "scroll down" hint after answering
  useEffect(() => {
    if (feedback?.status !== 'done') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scrollIndicatorAnim, { toValue: 10, duration: 600, useNativeDriver: true }),
        Animated.timing(scrollIndicatorAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [feedback?.status, scrollIndicatorAnim]);

  if (loadFailed) {
    return (
      <MessageScreen
        label={t(language, 'Viga', 'Error')}
        title={t(language, 'Ühenduse viga', 'Connection problem')}
        body={t(language, 'Küsimust ei saadud laadida.', 'Could not load the question.')}
        buttonLabel={t(language, 'Proovi uuesti', 'Try again')}
        onPress={() => {
          setLoadFailed(false);
          loadQuestion();
        }}
      />
    );
  }
  if (!question) return <LoadingScreen />;

  const limitMs = question.timeLimitS * 1000;
  const total = question.total;
  const number = question.position + 1;
  const response = feedback?.status === 'done' ? feedback.response : null;
  const isLast = response?.finished ?? false;
  const nextLabel = isLast ? t(language, 'Lõpeta', 'Finish') : t(language, 'Järgmine', 'Next');
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const urgent = !isAnswered && secondsLeft <= 5;

  const handleNext = () => {
    if (!response) return;
    if (response.finished && response.result) onFinishedRef.current(response.result);
    else loadQuestion();
  };

  const handleScroll = Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false });
  const scrollIndicatorOpacity = scrollY.interpolate({ inputRange: [0, 200], outputRange: [1, 0], extrapolate: 'clamp' });

  // Only the player's own pick is coloured; the correct answer is never revealed.
  const rowState = (index: number): 'idle' | 'pending' | 'correct' | 'wrong' | 'inactive' => {
    if (!isAnswered) return 'idle';
    if (index !== selected) return 'inactive';
    if (!response) return 'pending';
    return response.correct ? 'correct' : 'wrong';
  };

  const resultLabel = !response
    ? ''
    : response.correct
      ? `✓ ${t(language, 'Õige', 'Correct')}`
      : response.outcome === 'timeout'
        ? `✗ ${t(language, 'Aeg sai otsa', "Time's up")}`
        : response.outcome === 'left_app'
          ? `✗ ${t(language, 'Lahkusid rakendusest', 'You left the app')}`
          : `✗ ${t(language, 'Vale', 'Incorrect')}`;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        onScroll={handleScroll}
        scrollEventThrottle={16}>
        {/* Progress squares + timer */}
        <View style={styles.topRow}>
          <View style={styles.progressRow}>
            {Array.from({ length: total }, (_, i) => (
              <View key={i} style={[styles.progressSquare, i < number && styles.progressSquareDone]} />
            ))}
          </View>
          <View style={[styles.timerBox, urgent && styles.timerBoxUrgent]}>
            <Text style={styles.timerText}>{secondsLeft}</Text>
          </View>
        </View>
        <View style={styles.timerTrack}>
          <View style={[styles.timerFill, urgent && styles.timerFillUrgent, { width: `${(remainingMs / limitMs) * 100}%` }]} />
        </View>

        {/* Question and image */}
        <View style={styles.blackBlock}>
          <Text style={styles.label}>
            {t(language, 'Küsimus', 'Question')} {number} / {total}
          </Text>
          <Text style={styles.questionText}>{question.question.text[language]}</Text>
        </View>
        {question.question.image && imageMap[question.question.image] && (
          // The frame owns the size (square, full width) and clips; the image just fills it.
          <View style={styles.imageFrame}>
            <Image source={imageMap[question.question.image]} style={styles.questionImage} resizeMode="contain" />
          </View>
        )}

        {/* Answers */}
        <View style={styles.answersContainer}>
          {question.question.answers[language].map((text, index) => {
            const state = rowState(index);
            return (
              <TouchableOpacity
                key={index}
                activeOpacity={0.7}
                style={[styles.answerButton, answerStyles[state].button]}
                onPress={() => answer(index)}
                disabled={isAnswered}>
                <View style={[styles.letterBox, answerStyles[state].letterBox]}>
                  <Text style={[styles.letterText, answerStyles[state].letterText]}>{String.fromCharCode(65 + index)}</Text>
                </View>
                <Text style={[styles.answerText, answerStyles[state].text]}>{text}</Text>
                {state === 'pending' && <ActivityIndicator color={Palette.black} />}
                {state === 'correct' && <Text style={styles.mark}>✓</Text>}
                {state === 'wrong' && <Text style={styles.mark}>✗</Text>}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Result feedback */}
        {feedback?.status === 'pending' && (
          <View style={styles.pendingBox}>
            <ActivityIndicator color={Palette.black} />
          </View>
        )}
        {feedback?.status === 'failed' && (
          <View style={[styles.resultContainer, styles.resultNeutral]}>
            <Text style={[styles.resultText, styles.textDark]}>{t(language, 'Ühenduse viga', 'Connection problem')}</Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => lastSubmit.current && send(question.position, lastSubmit.current.choice, lastSubmit.current.reason)}>
              <Text style={styles.primaryButtonText}>{t(language, 'Proovi uuesti', 'Try again')}</Text>
            </TouchableOpacity>
          </View>
        )}
        {response && (
          <View style={[styles.resultContainer, response.correct ? styles.resultCorrect : styles.resultWrong]}>
            <Text style={styles.resultLabel}>{resultLabel}</Text>
            <Text style={styles.resultText}>
              {response.correct ? t(language, 'Hästi tehtud!', 'Well done!') : t(language, 'Seekord mitte.', 'Not this time.')}
            </Text>
            <TouchableOpacity style={styles.invertedButton} onPress={handleNext}>
              <Text style={styles.invertedButtonText}>{nextLabel} →</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {response && (
        <Animated.View
          style={[styles.scrollIndicatorFixed, { opacity: scrollIndicatorOpacity, transform: [{ translateY: scrollIndicatorAnim }] }]}
          pointerEvents="none">
          <View style={styles.scrollIndicatorBox}>
            <Text style={styles.scrollIndicatorText}>↓</Text>
          </View>
          <Text style={styles.scrollHintText}>{nextLabel}</Text>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

/* ───────────────────────────── End ───────────────────────────── */

/** Blocks screenshots/recording (Android: blocked; iOS: recording blocked, screenshots can't be fully prevented). */
function NoScreenCapture() {
  usePreventScreenCapture('end-screen');
  return null;
}

function EndView({
  packId,
  session,
  result,
  onResult,
  onHome,
}: {
  packId: string;
  session: PackSession;
  result: PackResult;
  onResult: (result: PackResult) => void;
  onHome: () => void;
}) {
  const { language } = useLanguage();
  const router = useRouter();
  const won = Boolean(result.entryCode);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const errorText = (code: string) =>
    ({
      bad_email: t(language, 'Kontrolli e-posti aadressi.', 'Please check the email address.'),
      consent_required: t(language, 'Loosimises osalemiseks on vaja nõusolekut.', 'Consent is required to enter the draw.'),
      email_already_entered: t(language, 'Selle e-postiga on sel nädalal juba osaletud.', 'This email has already been entered this week.'),
      draw_closed: t(language, 'Selle nädala loosimine on juba toimunud.', "This week's draw has already taken place."),
      already_claimed: t(language, 'Oled juba loosimises.', 'You are already in the draw.'),
    })[code] ?? t(language, 'Midagi läks valesti. Proovi uuesti.', 'Something went wrong. Please try again.');

  const handleSubmit = async () => {
    setFormError(null);
    if (!consent) return setFormError(errorText('consent_required'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setFormError(errorText('bad_email'));
    setSubmitting(true);
    try {
      const res = await claimEntry(session.sessionId, session.sessionToken, email.trim(), consent);
      onResult(res.result);
    } catch (err) {
      setFormError(errorText(err instanceof ApiError ? err.code : 'network_error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {Platform.OS !== 'web' && <NoScreenCapture />}
      <ScrollView contentContainerStyle={styles.contentContainer} keyboardShouldPersistTaps="handled">
        <LanguageToggle />

        <View style={[styles.blackBlock, won && styles.greenBlock]}>
          <Text style={[styles.label, won && styles.labelOnColor]}>
            {t(language, 'Pakk', 'Pack')} {packId}
          </Text>
          <Text style={styles.scoreText}>
            {result.correct}/{result.total}
          </Text>
          <Text style={styles.blockTitle}>
            {won ? t(language, 'Kõik vastused õiged!', 'All answers correct!') : t(language, 'Aitäh mängimast!', 'Thanks for playing!')}
          </Text>
        </View>

        {!won && (
          <View style={[styles.rulesBox, styles.spaced]}>
            <Text style={styles.ruleText}>
              {t(
                language,
                'Loosimises osalemiseks peavad kõik paki vastused olema õiged. Proovi teist pakki!',
                'To enter the draw, every answer in a pack must be correct. Try the other pack!'
              )}
            </Text>
          </View>
        )}

        {won && (
          <View style={styles.drawBox}>
            <Text style={styles.sectionLabel}>
              {t(language, 'Nädala auhinnaloos', 'Weekly prize draw')} · {result.period}
            </Text>

            {result.claimed ? (
              <>
                <View style={styles.claimedBadge}>
                  <Text style={styles.claimedBadgeText}>✓ {t(language, 'Oled loosimises', "You're in the draw")}</Text>
                </View>
                <Text style={styles.drawText}>
                  {t(
                    language,
                    `Loosimine toimub alates ${result.drawFrom}. Võitjaga võetakse ühendust e-posti teel. Sinu e-posti aadress kustutatakse pärast loosimist.`,
                    `The draw takes place from ${result.drawFrom}. The winner is contacted by email. Your email address is deleted after the draw.`
                  )}
                </Text>
              </>
            ) : result.drawClosed ? (
              <Text style={styles.drawText}>{errorText('draw_closed')}</Text>
            ) : (
              <>
                <Text style={styles.drawText}>
                  {t(
                    language,
                    'Iga nädal loositakse kõigi täiuslikult vastanute vahel välja üks auhind. Osalemiseks sisesta oma e-posti aadress.',
                    'Every week one prize is drawn among everyone who answered every question correctly. Enter your email to take part.'
                  )}
                </Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t(language, 'sinu@email.ee', 'you@email.com')}
                  placeholderTextColor={Palette.black + '80'}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  maxLength={254}
                />
                <Pressable style={styles.consentRow} onPress={() => setConsent(!consent)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }}>
                  <View style={[styles.checkbox, consent && styles.checkboxChecked]}>{consent && <Text style={styles.checkboxMark}>✓</Text>}</View>
                  <Text style={styles.consentText}>
                    {t(
                      language,
                      'Nõustun, et muuseum säilitab minu e-posti aadressi loosimise ja võitjaga ühenduse võtmise eesmärgil. Aadress kustutatakse pärast loosimist. ',
                      'I agree that the museum stores my email address to run the draw and contact the winner. The address is deleted after the draw. '
                    )}
                    <Text style={styles.link} onPress={() => router.push('/privacy')}>
                      {t(language, 'Privaatsusteade', 'Privacy notice')}
                    </Text>
                  </Text>
                </Pressable>
                {formError && <Text style={styles.formError}>{formError}</Text>}
                <TouchableOpacity style={[styles.primaryButton, submitting && styles.disabled]} onPress={handleSubmit} disabled={submitting}>
                  {submitting ? (
                    <ActivityIndicator color={Palette.white} />
                  ) : (
                    <Text style={styles.primaryButtonText}>{t(language, 'Osalen loosimises', 'Enter the draw')}</Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            <Text style={[styles.sectionLabel, styles.codeLabel]}>{t(language, 'Osalemiskood', 'Entry code')}</Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{result.entryCode}</Text>
            </View>
            <Text style={styles.drawHint}>
              {t(
                language,
                'Hoia see kood alles. Selle ekraani leiad uuesti, kui skannid sama QR-koodi.',
                'Keep this code. You can return to this screen by scanning the same QR code.'
              )}
            </Text>
          </View>
        )}

        <TouchableOpacity style={styles.secondaryButton} onPress={onHome}>
          <Text style={styles.secondaryButtonText}>{t(language, 'Avalehele', 'Home')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ───────────────────────────── Generic ───────────────────────────── */

function LoadingScreen() {
  return (
    <SafeAreaView style={[styles.safeArea, styles.center]}>
      <ActivityIndicator size="large" color={Palette.black} />
    </SafeAreaView>
  );
}

function MessageScreen({
  label,
  title,
  body,
  buttonLabel,
  onPress,
}: {
  label: string;
  title: string;
  body: string;
  buttonLabel: string;
  onPress: () => void;
}) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.contentContainer}>
        <View style={styles.blackBlock}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.blockTitle}>{title}</Text>
        </View>
        <Text style={styles.bodyText}>{body}</Text>
        <TouchableOpacity style={styles.primaryButton} onPress={onPress}>
          <Text style={styles.primaryButtonText}>{buttonLabel}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

/* ───────────────────────────── Styles ───────────────────────────── */

const LETTER_BOX = 44;

const uppercaseLabel = {
  fontSize: 12,
  fontWeight: '800',
  letterSpacing: 3,
  textTransform: 'uppercase',
} as const;

const buttonText = { ...uppercaseLabel, fontSize: 14, letterSpacing: 2 } as const;

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.white },
  center: { alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, backgroundColor: Palette.white },
  contentContainer: { padding: 20, paddingBottom: 40 },
  spaced: { marginTop: 24 },
  disabled: { opacity: 0.6 },

  // Blocks
  blackBlock: { backgroundColor: Palette.black, padding: 24, borderRadius: Shape.radius },
  greenBlock: { backgroundColor: Palette.green, borderWidth: Shape.borderThick, borderColor: Palette.black },
  label: { ...uppercaseLabel, color: Palette.gray, marginBottom: 12 },
  labelOnColor: { color: Palette.white },
  blockTitle: { color: Palette.white, fontSize: 28, lineHeight: 34, fontWeight: '900' },
  packLetter: { color: Palette.white, fontSize: 96, lineHeight: 100, fontWeight: '900' },
  sectionLabel: { ...uppercaseLabel, color: Palette.black, marginBottom: 10 },
  bodyText: { fontSize: 16, lineHeight: 24, color: Palette.black, marginVertical: 20 },
  textDark: { color: Palette.black },

  // Intro
  timerBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 24 },
  timerBadge: {
    width: 104,
    height: 104,
    borderWidth: Shape.borderThick,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerBadgeNumber: { fontSize: 48, lineHeight: 52, fontWeight: '900', color: Palette.black },
  timerBadgeUnit: { ...uppercaseLabel, color: Palette.black },
  timerBadgeCaption: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '800', color: Palette.black },
  rulesBox: { backgroundColor: Palette.gray, padding: 20, gap: 12, borderRadius: Shape.radius, marginBottom: 24 },
  ruleRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  ruleBullet: { width: 10, height: 10, marginTop: 7, backgroundColor: Palette.black },
  ruleText: { flex: 1, fontSize: 15, lineHeight: 22, color: Palette.black },

  // Progress + timer
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  progressRow: { flexDirection: 'row', gap: 6 },
  progressSquare: { width: 18, height: 18, borderWidth: Shape.border, borderColor: Palette.black, backgroundColor: Palette.white },
  progressSquareDone: { backgroundColor: Palette.black },
  timerBox: { width: 56, height: 56, backgroundColor: Palette.black, alignItems: 'center', justifyContent: 'center', borderRadius: Shape.radius },
  timerBoxUrgent: { backgroundColor: Palette.red },
  timerText: { fontSize: 24, fontWeight: '900', color: Palette.white },
  timerTrack: { height: 10, borderWidth: Shape.border, borderColor: Palette.black, marginBottom: 16 },
  timerFill: { height: '100%', backgroundColor: Palette.black },
  timerFillUrgent: { backgroundColor: Palette.red },

  // Question
  questionText: { color: Palette.white, fontSize: 24, lineHeight: 32, fontWeight: '800' },
  imageFrame: {
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
    borderWidth: Shape.borderThick,
    borderTopWidth: 0,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    backgroundColor: Palette.gray,
  },
  questionImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },

  // Answers
  answersContainer: { gap: 12, marginTop: 24 },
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
  letterText: { fontSize: 18, fontWeight: '900', color: Palette.white },
  answerText: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: Palette.black },
  mark: { fontSize: 22, fontWeight: '900', color: Palette.white },

  // Result
  pendingBox: { marginTop: 24, padding: 24, alignItems: 'center' },
  resultContainer: { marginTop: 24, padding: 24, borderRadius: Shape.radius, borderWidth: Shape.borderThick, borderColor: Palette.black },
  resultCorrect: { backgroundColor: Palette.green },
  resultWrong: { backgroundColor: Palette.red },
  resultNeutral: { backgroundColor: Palette.gray },
  resultLabel: { ...uppercaseLabel, color: Palette.white, marginBottom: 8 },
  resultText: { fontSize: 22, lineHeight: 28, fontWeight: '900', color: Palette.white, marginBottom: 20 },

  // End
  scoreText: { color: Palette.white, fontSize: 72, lineHeight: 76, fontWeight: '900', marginBottom: 8 },
  drawBox: { marginVertical: 24, padding: 20, borderWidth: Shape.borderThick, borderColor: Palette.black, borderRadius: Shape.radius },
  drawText: { fontSize: 16, lineHeight: 24, color: Palette.black, marginBottom: 16 },
  input: {
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: Palette.black,
    marginBottom: 16,
  },
  consentRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 16 },
  checkbox: {
    width: 26,
    height: 26,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: Palette.black },
  checkboxMark: { color: Palette.white, fontWeight: '900', fontSize: 16 },
  consentText: { flex: 1, fontSize: 14, lineHeight: 20, color: Palette.black },
  link: { textDecorationLine: 'underline', fontWeight: '800' },
  formError: {
    color: Palette.white,
    backgroundColor: Palette.red,
    padding: 10,
    fontWeight: '700',
    marginBottom: 16,
  },
  claimedBadge: { alignSelf: 'flex-start', backgroundColor: Palette.green, borderWidth: Shape.border, borderColor: Palette.black, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 12 },
  claimedBadgeText: { ...uppercaseLabel, letterSpacing: 2, color: Palette.white },
  codeLabel: { marginTop: 24 },
  codeBox: { backgroundColor: Palette.black, paddingVertical: 20, alignItems: 'center', borderRadius: Shape.radius, marginBottom: 12 },
  codeText: { color: Palette.white, fontSize: 24, fontWeight: '900', letterSpacing: 3, fontVariant: ['tabular-nums'] },
  drawHint: { fontSize: 14, lineHeight: 20, color: Palette.black },

  // Buttons
  primaryButton: { backgroundColor: Palette.black, paddingVertical: 18, paddingHorizontal: 24, borderRadius: Shape.radius, alignItems: 'center' },
  primaryButtonText: { ...buttonText, color: Palette.white },
  secondaryButton: {
    marginTop: 12,
    paddingVertical: 16,
    borderWidth: Shape.border,
    borderColor: Palette.black,
    borderRadius: Shape.radius,
    alignItems: 'center',
  },
  secondaryButtonText: { ...buttonText, color: Palette.black },
  invertedButton: { backgroundColor: Palette.white, paddingVertical: 16, paddingHorizontal: 24, borderRadius: Shape.radius, alignItems: 'center' },
  invertedButtonText: { ...buttonText, color: Palette.black },

  // Scroll indicator
  scrollIndicatorFixed: { position: 'absolute', bottom: 90, left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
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
  scrollIndicatorText: { fontSize: 24, fontWeight: '900', color: Palette.white },
  scrollHintText: {
    ...uppercaseLabel,
    letterSpacing: 2,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    color: Palette.white,
    backgroundColor: Palette.black,
  },
});

// Per-state overrides for answer rows. Only the player's pick gets colour: green = right, red = wrong.
const answerStyles = {
  idle: StyleSheet.create({ button: {}, letterBox: {}, letterText: {}, text: {} }),
  pending: StyleSheet.create({
    button: { backgroundColor: Palette.gray },
    letterBox: {},
    letterText: {},
    text: {},
  }),
  correct: StyleSheet.create({
    button: { backgroundColor: Palette.green },
    letterBox: { backgroundColor: Palette.black },
    letterText: { color: Palette.white },
    text: { color: Palette.white },
  }),
  wrong: StyleSheet.create({
    button: { backgroundColor: Palette.red },
    letterBox: { backgroundColor: Palette.black },
    letterText: { color: Palette.white },
    text: { color: Palette.white, textDecorationLine: 'line-through' },
  }),
  inactive: StyleSheet.create({
    button: { borderColor: Palette.gray },
    letterBox: { backgroundColor: Palette.gray },
    letterText: { color: Palette.black },
    text: {},
  }),
} as const;
