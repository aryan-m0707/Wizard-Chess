import { english, lookup, normalize } from './lexicon.ts';

// Vosk may finalize a short prefix during a pause. Only retain incomplete
// chess phrases within one capture, never join two complete commands.
const file = '(?:' + Object.keys(english.files).join('|') + ')';
const rank = '(?:one|two|three|four|five|six|seven|eight|[1-8])';
const piece = '(?:knight|night|nite|bishop|king|queen|rook|pawn|horse|n|r|q|k)';
const verb = '(?:takes?|captures?|x|into|to|on|at|onto)';
const prefix = new RegExp('^(?:wizard )?(?:' + file + '|' + piece + '(?: ' + file + ')?|(?:' +
  piece + '|' + file + ') ' + verb + '(?: on| at)?(?: ' + file + ')?|(?:king|queen)s? side|(?:pawn )?(?:to )?' +
  file + ' (?:one|eight|[18]) promotes?(?: to)?)$');
const coordinatePrefix = new RegExp('^(?:wizard )?(?:' + piece + ' )?(?:from )?' + file + ' ' + rank + ' ' + verb + '(?: ' + file + ')?$');
const specialPrefix = /^(?:wizard )?(?:castle (?:king|queen)s?|(?:short|long)|(?:[a-h] (?:one|eight)|[a-h][18]) (?:equals|promote|promotes)|[a-h] takes [a-h] (?:three|six) en)$/;
const originPrefix = new RegExp('^(?:wizard )?(?:' + piece + ' )?from(?: ' + file + '(?: ' + rank + ')?)?$');
const fileLetter = (word: string) => lookup(english.files, word) ?? word;
const pawnFileCapture = new RegExp('^(?:wizard )?(' + file + ') (?:pawn )?(?:takes?|captures?|x|into)(?: on| at)?(?: the)? (' + file + ')(?: file)?$');
const missingVerb = new RegExp('^(wizard )?(' + file + ') (' + file + ' ' + rank + ')$');
const continuation = new RegExp('^(?:' + file + '|' + rank + '|' + verb +
  '|from|side|on|at|onto|two|too|castle|short|long|kingside|queenside|promote|promotes|equals|queen|rook|bishop|knight|night|passant|en|check|checkmate|mate)(?: |$)');
const newMove = new RegExp('^' + file + ' ' + verb + ' ');

export class Fragments {
  private held?: { text: string; until: number; uncertain: boolean };
  private readonly requireRank: boolean;
  constructor(requireRank = false) { this.requireRank = requireRank; }

  // Apply the same prefix to each dictation hypothesis. Keep SAN case on
  // standalone commands and never treat alternatives as successive words.
  finals(final: string[], uncertain: boolean, now: number) {
    const prefix = this.held;
    const read = (text: string) => {
      this.held = prefix;
      const raw = normalize(text).toLowerCase();
      const phrase = this.read(raw, uncertain, now);
      if (phrase && phrase.text === raw) phrase.text = text;
      return phrase;
    };
    const primary = read(final[0]);
    const held = this.held;
    const others = final.slice(1).map(read);
    this.held = held;
    if (!primary) {
      if (held && others.some(Boolean)) held.uncertain = true;
      return;
    }
    return {final: [primary.text, ...others.flatMap(p => p ? [p.text] : [])], uncertain: primary.uncertain};
  }

  read(text: string, uncertain: boolean, now: number) {
    // Split compact dictation only in a phrase. Bare SAN keeps its case.
    if (this.held || text.includes(' ')) text = text.replace(/\b([a-h])([1-8])\b/g, '$1 $2');
    const previous = this.held;
    this.held = undefined;
    if (previous && now < previous.until && (text.startsWith(previous.text + ' ') ||
        previous.text === 'wizard' || continuation.test(text) && !newMove.test(text))) {
      const before = previous.text.split(' ');
      const after = text.split(' ');
      let overlap = Math.min(before.length, after.length);
      while (overlap && before.slice(-overlap).join(' ') !== after.slice(0, overlap).join(' ')) overlap--;
      text = [...before, ...after.slice(overlap)].join(' ');
      uncertain ||= previous.uncertain;
    }
    const pawnCapture = pawnFileCapture.exec(text);
    const adjacentCapture = !this.requireRank && pawnCapture &&
      Math.abs(fileLetter(pawnCapture[1]).charCodeAt(0) - fileLetter(pawnCapture[2]).charCodeAt(0)) === 1;
    if (!adjacentCapture && (text === 'wizard' || specialPrefix.test(text) || prefix.test(text) || coordinatePrefix.test(text) || originPrefix.test(text))) {
      this.held = { text, until: now + 4000, uncertain };
      return;
    }
    // Preserve the source file so only a legal pawn capture can match.
    const pair = missingVerb.exec(text);
    if (pair && pair[2] !== 'b' && pair[2] !== pair[3].split(' ')[0]) {
      return { text: text.replace(missingVerb, '$1$2 takes $3'), uncertain: true };
    }
    return { text, uncertain };
  }
}
