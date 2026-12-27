# BlunderFind

*Português: [README.pt-BR.md](README.pt-BR.md)*

A chess GUI that finds the pattern behind your blunders. Made for anyone who wants to understand their own mistakes.

Import your games as PGN, let the engine of your choice analyze them, and see where you lose points: the one weak spot that costs you the most, mates you missed, advantages you did not convert, the move that decided each game, and your progress over time. Everything runs on your computer; your games never leave it.

> **Website:** [https://blunderfind.github.io/BlunderFind/](https://blunderfind.github.io/BlunderFind/) · **Download:** [Windows and Linux](https://github.com/blunderfind/BlunderFind/releases/latest) (see [Install](#install)). **Status:** pre-release. [Privacy policy](PRIVACY.md).

## Features

**Find the pattern in your own games**

- **The BASE of your game.** It looks at all your games at once and points to the weak spot that costs you the most, for example: *"584 of your 1,350 losses (43%) were decided by a single blunder in a position that was still equal or better."*
- **The cause, in words.** Each decisive mistake is sorted as *a piece left undefended*, *a tactic you allowed*, *getting mated* or *the position got worse with no immediate tactic*, with the share of each.
- **Where to look.** For your one-move losses, where the opponent's blow hit (the piece you had just moved, another piece or your king); for the chances you let go, what the best move did. Both name the four classic tactics (fork, pin, skewer, discovered attack) when it is clear, and end with three questions to ask at the board.
- **More findings:** advantages that did not become wins, missed mates, your weakest phase of the game, how fast you play (when the games have clocks), the openings that cost you points, and your progress month by month.
- **Your rating by site and time control**, read from your own games (no estimate).

**From the number to the move**

- **A `›` next to every number** opens the games behind it, and each one opens right at the problem move. A yellow button (or Alt + ←, or the mouse back button) takes you back to the same list.
- **Mistake arrows on the board:** green is the best move, yellow is the move you played, red is what your opponent could do.
- **Questions about the move** ("Was that really a mistake?", "What should I have played?", "Why not this move?"), answered only from the engine's numbers and the rules of chess. The same position always gets the same answer.
- **Plain words instead of machine numbers** ("You were winning and ended up on equal terms"), and a small `?` glossary for the hard terms.

**Train from what you got wrong**

- **Play the best move and keep going against the engine**, from the position of your mistake, or from any position.
- **Play against engines** (Maia, Stockfish and others) with a clock.
- **Homework:** label your losses (the nine ChessLog labels), with a counter and a "next loss without a label" button. The program suggests a label from the cause of the mistake. There are also notes for each game.
- **A report to print or save as PDF**, with the heaviest moments of each kind of mistake drawn on the board.

**Practical**

- **Choose your engine** (anything that speaks UCI). Several games are analyzed at the same time. On a 2020 laptop with 8 threads (Intel i5-10210U), Stockfish 19 at depth 14 with 3 lines, 4 games at a time, took about 7 seconds per game on average; your time depends on your computer and settings.
- **Bring your games from many places:** PGN files, folders, pasted text, Lucas Chess and ChessLog backups, and Lichess clocks. 20 example games come with the program.
- **Take everything to another computer** with one backup file (Windows and Linux). Your profile is cached, so it opens fast.
- **Easy to read:** coordinates outside the board, scroll bars that are always visible, zoom, three board colors, light and dark themes. A yellow bar between the board and the side panel resizes only the board (the text stays the same).
- English, Portuguese and Spanish (the Spanish is a first draft: corrections are welcome). Move notation can follow the interface or be chosen. Free and open source.

## What it is, and what it is not

- **Local.** No account, no internet needed, no telemetry. The program never looks for updates by itself: only if you open **About** and click **Check for updates**, it asks GitHub for the latest version number (nothing about you is sent, and nothing is downloaded or installed). The Microsoft Store version is updated by the Store.
- **No generative AI.** The answers the program gives about a move ("Was that really a mistake?", "What should I have played?", "Why not this move?") are built from the numbers your chess engine calculated and from the rules of chess. The same position always gets the same answer. There is no chatbot and no text written by a language model.
- **The engines you connect are yours.** Stockfish, Lc0, Maia and others may use neural networks inside themselves. They run on your computer, and they are not part of this repository.
- **It shows a pattern, not a cause.** The program counts where and how often. Why it happens is for you to work out. It makes no promise about your rating.

## Roadmap

What exists today and what is planned. There are no firm dates: this is a personal project, and nothing here is a promise.

| Area | Status | Today |
|---|---|---|
| Tactical mistakes | Done (basic) | Four causes of a decisive mistake (undefended piece, allowed tactic, mate, position got worse), where the blow hit, and four named motifs (fork, pin, skewer, discovered attack), named only when clear. The rules were checked on the author's own games with Stockfish, not yet against Lichess puzzles. Other motifs and mate patterns are not covered. |
| Positional mistakes | Planned | Only the generic "the position got worse with no immediate tactic". Rule-based detectors (pawn structure, open files, king safety) are planned. |
| Conversion | Done (basic) | Advantages that did not become wins, and missed mates. |
| Time management | Done (basic) | How your moves and mistakes divide by time spent, when the games have clocks. |
| Openings | Done (basic) | Results by opening, and the openings that cost you points. |
| Endgames | Partial | Your weakest phase of the game, without telling the kinds of endgame apart. |
| Calculation | Idea | Hard to measure by rules; no plan yet. |
| Habits | Partial | Serious mistakes played fast, and games you resigned while the engine did not see the position as lost (with the question "Was it necessary to resign?"). Patterns such as "mistakes after a loss" are an idea. |

Also planned: a signed installer.

Status words: *Done (basic)* works today in a simple form; *Partial* works for part of the area; *Planned* is intended; *Idea* is only a thought.

## How it was made

BlunderFind was developed by its author with the help of an AI coding assistant (Claude, by Anthropic). That is why the commit history lists the assistant as co-author. The mascot and the first drafts of the translations were also made with AI assistance. The program itself does not use generative AI when it runs.

## Install

Download the portable package for your system from the [latest release](https://github.com/blunderfind/BlunderFind/releases/latest), or from the [website](https://blunderfind.github.io/BlunderFind/). The Microsoft Store version is planned.

Pre-release builds are published with a `SHA256SUMS.txt` file. To check a download on Windows (PowerShell):

```
Get-FileHash .\BlunderFind-portable.zip -Algorithm SHA256
```

The result must match the line for that file in `SHA256SUMS.txt`. Because the build is not code-signed yet, Windows may show a warning the first time you open it.

On Linux (x86-64), download `BlunderFind-linux-x64.tar.gz`, check it with `sha256sum -c SHA256SUMS.txt --ignore-missing`, extract it and start it with `./blunderfind.sh` (it runs with Chromium's sandbox off, which some systems require; the app only opens local files).

Run from source (needs Node.js 22 or newer):

```
npm install
npm start
```

## Acknowledgements

- The idea came from using **[Lucas Chess](https://lucaschess.pythonanywhere.com)**, by Lucas Monge, who kindly lists BlunderFind in the "Related projects" section of his site. Thank you, Lucas! BlunderFind reads Lucas Chess PGN files and ChessLog backups, and the game summary follows the rules of the Lucas Chess report (average loss per move, critical moments). It is an independent project, written from scratch, and has no affiliation with Lucas Chess.
- **Lichess**: the board ([chessground](https://github.com/lichess-org/chessground)) and the game exports many people use as a source.
- **Stockfish, Lc0, Maia, Patricia**: the engines the program talks to over the UCI protocol.
- **chess.js** and **chessops** (chess rules) and **Electron**.

See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for licenses.

## License

[GPL-3.0-or-later](LICENSE).
