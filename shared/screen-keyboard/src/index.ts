export { default as ScreenKeyboard } from "./ScreenKeyboard.svelte";
export {
  type Learned,
  learn,
  learnedJson,
  type NextWords,
  nextWordsOf,
  readLearned,
  suggest,
  type Words,
  wordsOf,
} from "./predict";
export { firstPage, type Key, type Language, LANGUAGES, type Layout, layoutOf, type Page } from "./layouts";
