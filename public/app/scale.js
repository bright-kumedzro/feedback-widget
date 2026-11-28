// One rating scale for the whole product: five steps, each a face, a word and a colour that passes contrast in both themes (the --r1..--r5 tokens in ui.css).
// red -> amber -> neutral -> green -> accent. Never colour alone: the face and the word always travel with it.
export const SCALE = [
  null,
  { n: 1, face: '😠', word: 'Awful', color: 'var(--r1)' },
  { n: 2, face: '🙁', word: 'Poor', color: 'var(--r2)' },
  { n: 3, face: '😐', word: 'Okay', color: 'var(--r3)' },
  { n: 4, face: '🙂', word: 'Good', color: 'var(--r4)' },
  { n: 5, face: '😍', word: 'Love it', color: 'var(--r5)' },
];
export const step = (n) => SCALE[n] || null;
