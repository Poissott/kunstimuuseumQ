// Questions, answers and packs live on the quiz server (server/src/questions.ts),
// so correct answers are never shipped inside the app.

export type Language = 'et' | 'en';

export const languageNames: Record<Language, string> = {
  et: 'Eesti',
  en: 'English',
};
