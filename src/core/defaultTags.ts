/**
 * The 9 ChessLog labels. The `nome` (in Portuguese) is the identifier stored in the annotations and backups, so it
 * never changes; the UI shows the name and description in the chosen language through the `chave` (texts
 * `tag.<chave>`). No Node: the UI imports this file.
 */
export interface BaseTag {
  name: string;
  description: string;
  key: string;
}

export const BASE_TAGS: BaseTag[] = [
  { key: 'tactic_allowed', name: 'Tática permitida', description: 'Tática permitida pelo meu oponente.' },
  { key: 'endgame_strategy', name: 'Estratégia para o final do jogo', description: 'Não sabia qual era a estratégia certa para o meu lado na fase final do jogo.' },
  { key: 'king_safety', name: 'Segurança do rei', description: 'Permiti que meu rei demonstrasse fraquezas e me arrependi disso.' },
  { key: 'loose_pieces', name: 'Peças soltas', description: 'Deixei uma peça desprotegida e me arrependi.' },
  { key: 'middlegame_strategy', name: 'Estratégia de meio-jogo', description: 'Não sabia qual era a estratégia certa para o meu lado no meio do jogo.' },
  { key: 'missed_tactic', name: 'Tática falha', description: 'Tive uma vitória, mas perdi o momento.' },
  { key: 'opening_theory', name: 'Teoria de abertura', description: 'Fiquei numa posição ruim logo no início por falta de conhecimento sobre aberturas.' },
  { key: 'too_fast', name: 'Jogou muito rápido', description: 'Tomou decisões impacientes ou sem a devida consideração.' },
  { key: 'too_slow', name: 'Jogou muito devagar', description: 'Perdi muito tempo no início do jogo e fiquei com problemas de tempo.' },
];