# Third-party notices

BlunderFind is licensed under GPL-3.0-or-later (see `LICENSE`). It uses the following software. Each keeps its own license.

## Included in the program

| Component | Use | License |
|---|---|---|
| [chessground](https://github.com/lichess-org/chessground) 10.x | the chess board | GPL-3.0-or-later |
| "cburnett" piece set, by Colin M. L. Burnett | piece images, distributed with chessground | see the chessground repository |
| [chessops](https://github.com/niklasf/chessops) 0.15, by Niklas Fiekas | chess rules in the profile calculations | GPL-3.0-or-later |
| [@badrap/result](https://github.com/badrap/result) 0.3 | used by chessops | MIT |
| [chess.js](https://github.com/jhlywa/chess.js) 1.x | chess rules and PGN reading | BSD-2-Clause |
| [chess-openings](https://github.com/lichess-org/chess-openings), by Lichess | the table of opening names (`src/core/openingsData.ts`) | CC0 (public domain) |
| [Electron](https://www.electronjs.org/) | the application shell | MIT |
| Chromium and its dependencies (inside Electron) | web engine | see `LICENSES.chromium.html`, shipped with the portable package |

## Not included (the program only talks to them)

Chess engines such as **Stockfish**, **Lc0**, **Maia** and **Patricia** are *not* part of this repository nor of the program's files. You download them yourself, each under its own license, and BlunderFind communicates with them through the UCI protocol in a separate process.

## Example games

The example games that come with the program are real games played by the author on Lichess. The opponents' names were replaced by "Opponent NN", and links, game codes and times were removed.

## Names

Lichess, Chess.com, Lucas Chess, Stockfish, Lc0, Maia and Patricia are names of their respective projects and owners. They are used here only to say which formats and engines BlunderFind works with. BlunderFind is not affiliated with, endorsed by or sponsored by any of them.
