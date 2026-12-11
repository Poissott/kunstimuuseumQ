/**
 * Question bank. Lives only on the server so correct answers never ship inside the app.
 */
export type Language = 'et' | 'en';

export interface Question {
  id: string;
  question: Record<Language, string>;
  /** Image key; the app bundles the image files and maps this key to one. */
  image?: string;
  answers: Record<Language, string[]>;
  /** Index of the correct answer in the original (unshuffled) list. */
  correctAnswer: number;
}

export interface Pack {
  id: string;
  title: Record<Language, string>;
  /** Pool to draw questions from. */
  questionPool: string[];
  /** How many questions each player gets, picked at random from the pool. */
  ask: number;
}

export const questions: Record<string, Question> = {
  '1': {
    id: '1',
    question: { et: 'Mis näidisküsimus?', en: 'What sample question?' },
    image: 'Chateau_Montsoreau_Loire.jpg',
    answers: {
      et: ['Valik 1', 'Valik 2', 'Valik 3', 'Valik 4', 'Valik 5'],
      en: ['Option 1', 'Option 2', 'Option 3', 'Option 4', 'Option 5'],
    },
    correctAnswer: 1,
  },
  '2': {
    id: '2',
    question: {
      et: 'Kes maalis "Torm Galilea merel"?',
      en: 'Who painted "The Storm on the Sea of Galilee"?',
    },
    answers: {
      et: ['Leonardo da Vinci', 'Rembrandt', 'Vincent van Gogh', 'Claude Monet', 'Pablo Picasso'],
      en: ['Leonardo da Vinci', 'Rembrandt', 'Vincent van Gogh', 'Claude Monet', 'Pablo Picasso'],
    },
    correctAnswer: 1,
  },
  '3': {
    id: '3',
    question: {
      et: 'Millist kunstivoolu iseloomustavad julgad värvid ja metsik pintslikäsitlus?',
      en: 'What art movement is characterized by bold colors and wild brushwork?',
    },
    answers: {
      et: ['Impressionism', 'Kubism', 'Fovism', 'Sürrealism', 'Minimalism'],
      en: ['Impressionism', 'Cubism', 'Fauvism', 'Surrealism', 'Minimalism'],
    },
    correctAnswer: 2,
  },
  '4': {
    id: '4',
    question: { et: 'Kes lõi skulptuuri "Mõtleja"?', en: 'Who sculpted "The Thinker"?' },
    answers: {
      et: ['Michelangelo', 'Donatello', 'Auguste Rodin', 'Antonio Canova', 'Bernini'],
      en: ['Michelangelo', 'Donatello', 'Auguste Rodin', 'Antonio Canova', 'Bernini'],
    },
    correctAnswer: 2,
  },
  '5': {
    id: '5',
    question: {
      et: 'Milline periood oli enne renessanssi?',
      en: 'Which period came before the Renaissance?',
    },
    answers: {
      et: ['Barokk', 'Keskaeg', 'Neoklassitsism', 'Romantism', 'Modernism'],
      en: ['Baroque', 'Medieval', 'Neoclassical', 'Romantic', 'Modern'],
    },
    correctAnswer: 1,
  },
};

// Add more question IDs to a pool (keeping `ask` the same) to give players different question sets.
export const packs: Record<string, Pack> = {
  A: { id: 'A', title: { et: 'Pakk A', en: 'Pack A' }, questionPool: ['1', '2'], ask: 2 },
  B: { id: 'B', title: { et: 'Pakk B', en: 'Pack B' }, questionPool: ['3', '4', '5'], ask: 3 },
};

// Fail fast on configuration mistakes.
for (const pack of Object.values(packs)) {
  if (pack.ask > pack.questionPool.length) throw new Error(`Pack ${pack.id}: ask > pool size`);
  for (const qid of pack.questionPool) {
    const q = questions[qid];
    if (!q) throw new Error(`Pack ${pack.id}: unknown question ${qid}`);
    if (q.answers.et.length !== q.answers.en.length) throw new Error(`Question ${qid}: answer count differs per language`);
    if (q.correctAnswer < 0 || q.correctAnswer >= q.answers.en.length) throw new Error(`Question ${qid}: bad correctAnswer`);
  }
}
