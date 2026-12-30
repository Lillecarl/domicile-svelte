export { default as ScreenKeyboard } from "./ScreenKeyboard.svelte";
export {
  type Learned,
  learn,
  learnedJson,
  learnTyped,
  likelierAfter,
  type NextWords,
  NOTHING_LEARNED,
  nextWordsOf,
  readLearned,
  suggest,
  type Words,
  wordsOf,
} from "./predict";
export {
  firstPage,
  type Key,
  type Language,
  LANGUAGES,
  type Layout,
  layoutOf,
  letterCentres,
  type Page,
} from "./layouts";
