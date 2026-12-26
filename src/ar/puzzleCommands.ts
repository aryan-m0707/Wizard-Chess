export const puzzleCommands = ['next puzzle','retry puzzle','hint','show solution','skip puzzle'] as const;
export type PuzzleCommand = typeof puzzleCommands[number];
export function navigationCommand(text:string, alternatives:readonly string[], uncertain:boolean) {
  const normalize = (s:string) => s.trim().toLowerCase().replace(/[.!?]+$/,'');
  const command = puzzleCommands.find(c=>c===normalize(text));
  if (!command || uncertain || alternatives.some(a=>normalize(a)!==command)) return;
  return command;
}
