# What other keyboards teach the screen keyboard

Status: research, for #104, #149 and the keyboard talk in #145. Studied
2026-12-30; revisions named below. Nothing here is decided.

Our licence is EUPL-1.2. GPL code would make the package GPL, so we take
code only from Apache-2.0 sources, and ideas from the rest.

## The keyboards

| keyboard                                      | licence                                      | what is worth learning                                                       |
| --------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| AOSP LatinIME (native C++), through HeliBoard | Apache-2.0 (HeliBoard's own files GPL-3.0)   | typo scoring over a trie with touch distance                                 |
| AnySoftKeyboard                               | Apache-2.0                                   | gesture typing; undo of a correction by backspace                            |
| CleverKeys                                    | GPL-3.0 (ideas only)                         | offline evaluation; next word as a probability ratio; autocorrect safeguards |
| FUTO Keyboard                                 | FUTO Source First (ideas only, no code read) | a small language model fed with taps                                         |
| Stevia (Phosh)                                | GPL-3.0+ (ideas only)                        | pluggable suggestion sources; punctuation and backspace details              |

Skipped: FlorisBoard (no suggestions yet), OpenBoard (HeliBoard replaces
it), Simple and Fossify Keyboard, Unexpected Keyboard, Thumb-Key, Urik,
Maliit, squeekboard, fcitx5-android.

## Findings

**Typo correction: not Hunspell.** Hunspell 1.7.5 with sv_SE, natively on a
Ryzen 7700: 87 ms and 15 MB to load, 13–72 ms per suggestion. It ranks
without word frequency ("komer" gives `koner, komet, kommer`) and has no key
positions. On the phone, as WASM, it would be slower still (estimate).
LatinIME scores a word with a beam search over a trie: each tap costs its
distance to the key centre in key radii, each edit has its own cost
(substitution 0.38 to insertion 0.72), and frequency adds
`1.12 × (255 − f) / 255`. The native files carry the AOSP Apache-2.0
header, so a TypeScript port of about 400–700 lines is clean. It needs the
x/y of each tap. AnySoftKeyboard's simpler form: a letter also matches keys
within 1.4 key widths, the typed key weighs 3 times a neighbour, and a word
qualifies within Damerau–Levenshtein distance 3.

**Never replace a word we do not know.** Our 50k lists lack Swedish
compounds such as `morgonmöte`. A correction is offered in the strip, and
applied on space only for a known slip; an unknown word stays as typed.
Backspace right after a correction restores the typed word (AnySoftKeyboard,
CleverKeys). No correction in a token with a digit or `./:@#?&=%~`.

**Next word: ours is a fair start.** Our table (8 followers from
OpenSubtitles) suits chat better than the AOSP bigrams (3 followers, news
text: "thank" lacks "you"). CleverKeys weighs each completion by
`clamp(P(w|prev) / P(w), 0.1, 10)` instead of putting any follower first.
On Swedish test text this raised the right next word in the top 3 from 8 %
to 17 %. A longer context (word triples) and learned pairs come next:
HeliBoard learns pairs and triples, and halves all counts when they grow
too large, instead of evicting.

**Two languages (#149).** HeliBoard keeps a confidence count per language
and weighs candidates by it. That is the shape for "the language of the
text being written". AnySoftKeyboard compares raw frequencies across
languages, which is the mistake our `jag är i` measurement shows.

**Measure before tuning.** CleverKeys checks, for each word of held-out
sentences, whether it is in the top 3 with 0–3 letters typed, with and
without the previous word. Swedish Talbanken (CC BY-SA 4.0) and UD
English-EWT give test sentences; they stay in the test tree, never in the
bundle. One-key slips made from `layouts.ts` test the corrector.

**Text model.** We commit letters as typed and replace the word on a pick.
Stevia keeps the word as preedit and lost, doubled and garbled text for
years. Keep our model.

**Small fixes.** Picking a word and then typing `,` gives `word ,`: delete
the space before `. , ; : ? !`. A held backspace deletes whole words after
700 ms (Stevia).

**Gesture typing.** AnySoftKeyboard's detector: key-centre paths reduced to
corners, compared on finger-up with direction and start/end distance;
about 350 lines of TypeScript. Its open bug files `åska` under the `a` key;
a port uses the exact key and tests å/ä/ö. CleverKeys' neural decoder is GPL
and trained on English swipes only.

**A language model.** FUTO runs a 36M Llama-type model fed with blended key
embeddings per tap. No phone-browser measurement of a 20–100M model exists;
the estimate is 50–200 ms per key in WASM, over a 20 ms budget. Gate: time
a model of that shape with random weights in onnxruntime-web on fp4 before
any training.

## Order this suggests

1. The evaluation harness, so each step below is measured.
2. The small fixes: space before punctuation, word delete on held backspace.
3. Language of the text (#149), with a test that a lone Swedish "i" stays.
4. Typo correction: the LatinIME scoring in TypeScript, over our lists and
   a Leipzig-built lexicon (CC BY 4.0, rebuilt in Nix, not AOSP's files).
5. Next word as a probability ratio, then learned pairs and triples.
6. Gesture typing behind a setting.
7. The language-model timing gate on fp4.
