// One rating scale for the whole product: five steps, each a face, a word and a colour that passes contrast on the dark UI.
// red -> amber -> neutral -> green -> accent. Never colour alone: the face and the word always travel with it.
export const SCALE = [
  null,
  { n: 1, face: '😠', word: 'Awful', color: '#f87171' },
  { n: 2, face: '🙁', word: 'Poor', color: '#fbbf24' },
  { n: 3, face: '😐', word: 'Okay', color: '#a1a1aa' },
  { n: 4, face: '🙂', word: 'Good', color: '#4ade80' },
  { n: 5, face: '😍', word: 'Love it', color: '#33adff' },
];
export const step = (n) => SCALE[n] || null;
