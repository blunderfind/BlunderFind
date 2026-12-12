# Discoveries guide

**What BlunderFind can show you about your own game**

*Made for anyone who wants to understand their own mistakes.*

This is not a manual of buttons. You will find the buttons yourself in five minutes. This guide is about something else:
**what your games are trying to tell you**, which you can almost never see by looking at one game at a time.

Players up to about 1800 rating usually have *one* weak spot that repeats across dozens of games, and it is almost never
the one they imagine. Studying openings, solving tactics puzzles and reviewing wrong moves are real efforts, but they only
pay off if they point at the right problem. BlunderFind exists to find out which one that is.

> **A real example.** The numbers in this guide come from the 307 blitz and rapid games of the program's creator, a
> beginner-to-intermediate player. When you see "in the example", that is what it means. Yours will be different, and that
> is exactly why it is worth looking at yours.

---

## Before anything else: bring in your games

You **don't need any other program**. BlunderFind reads PGN files (the standard format for chess games), and everything
stays on your computer: nothing is sent over the internet.

1. Download your games as PGN from the site where you play. On Lichess, from your profile page, in the option to download
   your games; tick **clocks** and **computer analysis** if those options appear. On Chess.com, from the games archive.
   (The sites' screens change from time to time.)
2. In BlunderFind, open **Games** and use **Import PGN…** (or **Folder…**, if you have several files).
   If the file is large, a screen lets you choose what comes in (time controls, period, minimum moves) and shows, before
   importing, how many games will enter and how long analyzing them would take. Games you already have are never redone.
3. In **Settings**, write your player name **exactly as it appears on the site**. That is how the program knows which
   moves are yours.
4. Open **Charts**.

Three important notes:

- Lichess only puts evaluations in the PGN for games where **computer analysis** was requested. Without it, the program
  shows results, openings and progress, but **not the mistakes**. The way out is to click **Analyze** (one game, or all
  several at once) and let the engine you chose in **Engines** do the work. It takes about a minute per game, in the
  background. The next section explains how to choose how much to analyze.
- If you already used **ChessLog** or **Lucas Chess**, you lose nothing: in **Settings → Import ChessLog backup…** the
  program brings in the games, labels, notes and Take Take Take summaries. This is only a help for people who already
  had that material; it is not required.
- Changing computers (Windows or Linux)? In **Settings → Move to another computer**, save a backup file and restore it
  on the new one. Your games, notes, labels, analyses and settings come along. Only the engines don't: on the new
  computer you just choose its engines folder.

---

## Choosing what to import and analyze

This is the part that raises the most questions at first, so it is worth reading slowly. Four ideas settle it:
**importing is not analyzing**; there are **two kinds of evaluation**; **you** decide how much to analyze; and
everything can be done **in stages**, without redoing anything.

### Importing is not analyzing

Importing only brings the games into the program. It takes seconds and barely uses the processor. **Analysis** (an engine
examining every move) is a separate, much slower step, and you choose when and how much to do.

### The "Choose what to import" screen

When the file has more than 30 games, a screen appears **before** importing. Nothing comes in until you click
**Import**. On it you choose:

- **Time control.** Each time control that exists in your file, with how many games it has. Read it like this: **3+0** is
  3 minutes with no increment; **5+3** is 5 minutes with 3 extra seconds per move. Time controls **under 5 minutes start
  unticked**: in very fast games the mistakes are usually about haste, and that doesn't teach the basics. Tick them if
  you want.
- **Minimum moves per player.** Skips very short games (a disconnection, an abandonment right at the start), which only
  disturb the statistics. It starts at 15 and can be changed in **Settings**.
- **From / To.** The period, month by month.

Below, the program shows how many games **will come in**, how many were already in your library (those are **never
redone**), how many were left out, and **how long it would take to analyze all the ones that come in**. The numbers change
with every click, so you can adjust until it is the way you want. Small files go in directly, without this screen.

### Two kinds of evaluation

- **PGN evaluation.** It comes inside the file, when the site (or another program) already analyzed the game. With it,
  the charts and the summary already work: the program can see the mistakes.
- **Your engine's analysis.** Done by BlunderFind, on your computer, with the engine you chose in **Engines**. It adds
  the **best move** (the green arrow), the **top 3** and "the best was…".

A game with **no evaluation at all** (common on Lichess when computer analysis wasn't requested) needs your engine's
analysis to show its mistakes.

### How to ask for analysis

- **One game:** the **Analyze** button on the game itself.
- **The most recent ones:** in **Settings → Analyze the most recent games**, choose how many (200 is a good start). The
  program takes the newest games that haven't been analyzed yet and, the next time, the following ones, **without
  repeating**. Leave "only my losses" **unticked**: analyzing only losses distorts the conversion rate and the accuracy
  (the program warns you). The **"skip games that already have an evaluation from the PGN"** box spends the time only on
  games that have nothing yet, which grows your sample faster.
- **All the ones with no evaluation:** the button on the side of **Games**. Careful: it is everything at once and can
  take hours.

### Deepen

The **Deepen with my engine** button appears when there are games that have a PGN evaluation but haven't been through
your engine yet. It is **optional**: the charts already work without it. Deepening adds the best move, the top 3 and
the green arrows. When you click it, the same choices screen as the import opens, and you decide **which** games to
deepen (by time control, period and minimum moves) before confirming. The order that pays off most: first analyze the
games with **no evaluation at all**, which grow the sample; deepen last.

### Following the progress

While the analysis runs, a strip stays at the **top of the window, on any screen**, with the overall progress bar
("game 12 of 200") and the time left. That time is an **estimate**: it swings if the computer is busy with something
else. You can keep using the program, or **cancel** whenever you like: what has already finished stays saved. On a
simple computer each game takes 40 seconds to 1 minute. If your computer has several cores, the program analyzes **more than one game at the same time**, which pays off more than giving all the threads to a single game: in **Settings → Game analysis** you choose how many (0 lets the program decide). The total number of threads stays the same, so the computer does not get hotter; still, on a laptop, it is worth watching the temperature during a long analysis.

### How much is enough?

A few hundred analyzed games already show your pattern. Analyze in **rounds** (say, 200 at a time) and compare the
**Charts** between them: if the findings barely change, analyzing more only confirms what you have already seen.

### Using a second computer to analyze

For a long analysis, you can use another computer (or leave it working overnight):

1. In **Settings → Move to another computer**, save the backup.
2. On the other computer, restore that file and choose the engine there.
3. Ask for the analysis there.
4. Save the backup from there and restore it here.

The backup carries the games, the analyses, the notes, the labels, the clock times and the settings. When restoring,
**nothing is deleted**: the games and analyses you already have stay as they are, and only the new ones come in. The
file's settings replace those of the destination computer (player names are added together), and the engine choice does
not travel.

### Example games

Don't have games of your own yet, or just want to see how the program works? In **Settings → Example games**, the
**Add the example games** button brings in about 20 real games, **already analyzed**: a single mistake that decided the
game, a missed mate, an advantage that didn't become a win, and a few clean wins. The opponents' names are hidden. They
show up in **Games** with the **example** mark and **never count in your charts or in the analysis queue**, so they don't
mix with your numbers. Open one and use the keyboard arrows to see the red arrow (what the opponent was threatening),
the green one (the best move) and the game summary.

---

## 1. The most important question: "what really makes me lose?"

Open the **Charts** tab. The first thing you see is a big banner titled **"THE BASE OF YOUR GAME"**.

The BASE is the weak spot that **affected the most of your games**. The program compares five candidates and keeps the
biggest one:

1. **You lose games to a single mistake**: losses decided by one bad move, in a position that was still fine.
2. **You reach big advantages and don't convert them**: games where you reached +3 (three pawns up, by evaluation) and
   did not win.
3. **You let mates slip**: there was a forced mate and you played something else.
4. **You make more mistakes when you play fast**: the blunders are concentrated in moves played in a few seconds.
5. **One opening is costing you games**.

There is a sixth finding, the **weakest phase** (opening, middlegame or endgame), but it never becomes the BASE: it says
*where* things go wrong, not *why*. That matters, and we come back to it in chapter 4.

> **In the example:** the BASE was *"You lose games to a single mistake"*. **93 of the 207 losses (45%)** were decided by a
> single blunder in a position that was still equal or better.

**What you find out here:** that your problem may not be "playing badly" in general. Almost half of the losses in the
example came from *one* lapse in a game that, until that moment, was fine. A problem like this is trained in a completely
different way from "I don't know how to play endgames".

Click **See the N games**: the list shows exactly the games that make up the BASE, and **Open** takes you to the move
of the mistake.

---

## 2. "Do I lose to a single move?" What the program calls tunnel vision

Many people describe it like this: *"I stare at my move and don't see the rest of the board."* It is like the football
player who doesn't lift their head to see the free teammate: chess is also a game of a **team of pieces**, and whoever
only sees their own idea misses what the opponent has just done.

The program can't read your mind, but it measures whether the numbers match that description, and it **finds out what
kind of mistake it was**, by looking at your opponent's reply:

- **Undefended piece**: the opponent captured a piece you left unprotected.
- **Allowed tactic**: they won material with a capture or a check you didn't foresee.
- **Mate suffered**: after your move, they had a forced mate.
- **Worse with no immediate tactic**: the position got worse without a single blow. In that case the program says in
  which phase.

These are the names of the ChessLog labels. The difference is that **you don't have to type anything**: the program
suggests the label (in the game's **Notes** tab) and you just confirm.

> **In the example, of the 93 single mistakes:** 25% were loose pieces, 31% were allowed tactics and 44% were "worse with
> no immediate tactic". In a quarter of the cases the player simply dropped a piece. That is fixed with a habit
> (checking what is unprotected before moving), not with studying theory.
>
> (The "worse with no immediate tactic" slice is the biggest, but it is the least precise: when the analysis comes only
> from the PGN, the program can only see the reply the opponent *actually* played, and they don't always punish the
> mistake right away. With BlunderFind's own analysis, it uses the engine's best reply, and that slice tends to shrink.)

### The arrows: seeing what you didn't see

Open a game and go to the move of the mistake. The board shows:

- **Before the mistake:** **green** arrow = the best move; **yellow** arrow = what you played.
- **After the mistake:** **red** arrow = what your opponent could do (the engine's best reply; in games without the app's
  analysis, the reply they actually played).

Use the ← → arrows to go back and forth between the two positions. Take your time with your five worst mistakes. The
idea is the habit of **lifting your head** before moving: in every position, ask *"what changed? what is the opponent
threatening? what is undefended?"*.

### Questions about the move

On serious mistakes in analyzed games, the **Questions about this move** block appears below the comment. Click a
question and the answer opens underneath:

- **Was that really a mistake? How much did it cost?** Says how you were before and how you ended up ("before you were
  better; afterwards, losing"), or that there was a forced mate and it slipped away.
- **What should I have played?** The engine's best move, how the position would be with it, and the other good options.
- **Why not this move?** The cause: a piece left undefended, a tactic by the opponent, a mate, or a worsening with no
  immediate tactic.
- **Why was the engine's move better?** What it does (capture, give check) and the comparison between the two moves.
- **What can the opponent do now?** Their best reply to your move and what it causes.

It is not a chatbot nor text generated by a language model, and nothing is invented: every answer comes from what the engine calculated and from the
rules of chess, and the same position always gives the same answers. That is why it works on any computer, with no
internet. What the program does **not** answer is "what is the plan in this position?": that is study, and no engine
number replaces it.

---

## 3. "Do I convert what I win?"

This is the most frustrating finding, and the most common among players below 1800: reaching a winning position and
**not winning**.

The program counts the games in which you reached **+3 or more** and did not win, and how many of those times there was
a **forced mate** you let slip.

> **In the example:** in 152 games the player reached +3; only 57% became wins. And there were **29 missed mates**.

**What you find out:** if you are good at *getting* the advantage but bad at *finishing* it, your training is not "play
better", it is **converting**. And converting is trained in a specific way:

1. In Charts, open "See the N games" for the advantage finding.
2. In one game, go to the move of **greatest advantage**.
3. Click **"Continue from here against the engine"** and play the position to the end.

No puzzles, nothing to memorize: you train what *really* cost you points, with your own positions.

---

## 4. "Where in the game do I lose points?"

The **Average loss by phase** chart shows how much each of your moves worsens the position, in *hundredths of a pawn* (cp),
for moves 1–10, 11–20, 21–30 and 31+. The **lower**, the better.

Be careful how you read it. Saying *"my middlegame is weak"* sounds like a discovery, but it is only a **location**:
almost everyone loses more points in the middlegame, simply because more is going on there. The useful question is
*"what happens in the middlegame?"*, and the type of mistake answers that (chapter 2).

> **In the example:** losses of 51, 85, 85 and 64 cp in the four phases (average 69). The middlegame weighs more, but the
> difference is moderate. The BASE was somewhere else.

---

## 4b. "Do I resign too early?"

Lichess records a resignation as "Normal", just like a mate, so the game's info does not tell them apart. BlunderFind
does: a loss that did not end in mate or on time is treated as a resignation. When you resigned **in a position the
engine did not see as lost**, the game goes into the card **"You resign positions the engine did not see as lost"**, with
the count (and only that: the program does not know **why** you resigned).

Click the "›" on the card and open one of the games: it opens on the **last move**. There you will find the question **"Was
it necessary to resign?"**, answered only with what the engine calculated: the move it still saw and how the position
would be, in words. The green arrow shows that move. If the position really was lost, the program says that resigning was
reasonable. And the "Continue from here against the engine" button lets you play the position out, which is good training
in resistance.

## 5. "Do I play too fast?"

When the PGN has the clock for each move (Lichess usually does; games you play in BlunderFind are always saved with it), the
program measures the **time spent on each move** and answers: *are your blunders concentrated in moves played in under 4
seconds?*

In **Charts**, the **"How fast you play"** table shows this whenever there are clocks: how your moves and your blunders
split by time spent (under 2 s, 2 to 4 s, 4 to 10 s…), counting from move 11 on, because the opening is played fast by
nature. If your blunders are **not** concentrated in fast moves, that is a discovery too: haste is not your problem, and
your training should go somewhere else.

**Already imported your games without the clock?** You don't have to redo anything. Export them from Lichess again, this
time with **clocks** ticked, and in **Settings → Extra data → Add clock times from a Lichess file…** pick that file. The
program only adds the times to the games you already have: your games, analyses and notes are not touched, and nothing
is analyzed again.

It only becomes a finding if that really stands out (at least 1.3 times more than expected, and a minimum sample), so it
doesn't invent a problem where there isn't one.

> **In the example,** this test could not be done: the backup used didn't keep the clock. If you import games without a
> clock, the program simply doesn't claim anything about pace.

---

## 6. "Do my openings work?"

The **openings** table shows, for each opening and color, how many games, wins, draws and losses. Only openings with **3
or more** games appear, and only those with **8 or more games and at least 5 losses** become a finding, so an opening
isn't condemned for two unlucky losses.

Two common discoveries: *"the opening I like most is the one that makes me lose most"* and *"I play 3 openings well, but
lose every game of the fourth"*.

Remember: an opening is almost never the BASE for someone playing up to 1800. Before studying theory, check the main
finding.

---

## 7. "Am I improving?"

The **Month-by-month progress** chart shows your score (win = 1, draw = ½). It only draws months with 3 or more games and
needs at least 2 months.

To know whether you *really* improved, don't look at one month: **compare blocks of games**. A suggestion:

- Write down today: average loss per move, % of losses by a single mistake, % of advantages converted.
- Play 100 games at the same time control (don't mix blitz with rapid).
- Import again and compare the three numbers, **not just the rating**. Ratings fluctuate for reasons that have nothing to
  do with your progress (who you met, the time, the day).

If the BASE moved, that is a great sign: it means the old problem is no longer the biggest.

---

## 8. Training without puzzles

Many people hate generic tactics puzzles (the author too). BlunderFind proposes training with **your own games**:

- **Mistake arrows:** review your 5 worst mistakes once a week (chapter 2).
- **Play the best move and continue:** in the game, on the move of the mistake, the button *"Play [move] (the best) and
  continue against the engine"* goes back to the position before the mistake, plays what should have been played, and the
  engine answers from there. You find out whether you *know* how to continue from the right position.
- **Converting advantages:** chapter 3.
- **Maia as a mirror:** Maia is an engine that imitates human players of each level (from 1100 to 2200). It plays
  calmly and without hurry. If you hold a Maia of your level but lose to humans of the same level, it is worth suspecting
  **haste or distraction** (and checking chapter 5) more than a lack of knowledge. It is a clue, not proof.
- **Training without hints** (default): when you click a piece, the program doesn't show the possible squares. You look
  for the move. (You can turn it on in Settings.)

---

## 9. What the numbers don't say

Honesty is worth more than a pretty report:

- **Showing is not proving the cause.** The program measures *where* and *how many times*. *Why* you do it (haste,
  anxiety, lack of habit) is your hypothesis, and the numbers only say whether it is compatible.
- **A small sample misleads.** With 10 games the diagnosis is fragile; that is why it only appears from 10 on, and gets
  firmer at 50 or more.
- **Evaluations come from different engines.** In Lichess games, the numbers use the evaluation that came in the PGN.
  When you analyze with BlunderFind's engine, the summary is complete (it includes the best move and the top 3) and may
  differ a little. Compare games of the same kind with each other.
- **It doesn't replace a coach.** A good coach sees *how* you think and explains the *why*. The program does the part a
  coach can't do for free: adding up hundreds of games and pointing at the pattern. The two complement each other.

---

### The printable report

On the **Charts** page, the **Report** button (with the printer) builds a single page with what matters: your rating, your
main weak spot and the other findings, in words, and, for each kind of mistake, the **three heaviest moments** drawn on
the board: the **green arrow** is the move the engine preferred and the **yellow** one is the move you played. That is
"here it could have been different". From there you can **print** or **save as PDF**. The report uses the games in the
current filters and, for the examples, only games already analysed by the program itself. Everything is built on your
computer.

Next to every number that counts games there is a **›**: click it to see the games behind the number and open each one
right at the problem move. To return to the same list, use the **‹ Back to the list** button at the top of the Games
page (or **Alt + ←**, or the mouse "back" button).

## 10. A four-week plan

**Week 1: discover.** Import your games, write your name in Settings and open Charts. Write down the BASE and the three
numbers from chapter 7. Don't train yet.

**Week 2: see.** Review the 5 worst mistakes of the BASE with the arrows. See which kind of mistake repeats.

**Week 3: train the habit.** Choose *one* question to ask before every move (for example, *"what is undefended?"*). Play
20 games with only that focus. Train conversion (chapter 3) in 3 positions.

**Week 4: measure.** Import the new games and compare the three numbers and the BASE with week 1.

Repeat. Today's BASE won't be next month's BASE, and that is how you improve.

---

## 11. A note from the creator

*(This passage is from the program's creator, to be written by them.)*

BlunderFind was born out of a frustration: playing hundreds of games without knowing **why** I lost. The creator uses their
own games as a guinea pig: their mistakes illustrate this guide, and their goal of improving will be **measured the same
way as yours**, with the same numbers, and published whatever the result. If the rating goes up, great; if it doesn't, the
numbers will show what has not been fixed yet, and that is also a discovery.

---

## Glossary

In the program, wherever these terms appear, there is a small **“?”** next to them: click it for a short explanation.

- **Undefended piece:** a piece of yours that none of your other pieces protects. If the opponent captures it, you cannot capture back and you lose the piece for nothing.
- **Tactic allowed:** a tactic is a forcing move that wins something (a check, a capture or a double attack). “Allowed” means your move gave the opponent that chance. The program only says that the reply was a check or a capture; it does not name the trick.
- **Fork:** a kind of tactic in which a single piece attacks two of yours at once. You can save only one.
- **Getting mated:** the loss came from a checkmate, not from slowly losing material.
- **Position got worse, with no tactic:** the move did not lose a piece or allow a trick right away; it made the position worse little by little. The engine sees the damage, but there is no obvious blunder to point at. This is the cause the program explains least well.
- **cp (centipawn):** 1/100 of a pawn. "Average loss of 69 cp" = each move worsens the position, on average, by 0.69 of a pawn.
- **+3:** your side has an advantage equal to three pawns. In games up to 1800, it is almost always possible to win.
- **Good position:** an evaluation equal or better for your side (not worse than −1 pawn).
- **Blunder:** a move that worsens the position by 3 pawns or more (`??`).
- **Estimated accuracy:** a number from 0 to 100 that sums up how much your moves kept your chance of winning. It is an
  **estimate**, similar to Lichess's, but not the same calculation.
- **Variation:** a game played from a position of another game (training). It isn't counted in the statistics by default.
- **BASE:** the weak spot that affected the most of your games.
- **Time control:** each player's time in the game. "5+3" = 5 minutes plus 3 seconds per move.
- **PGN evaluation:** the evaluation that already came inside the file, made by another program or by the site.
- **Your engine's analysis:** the analysis made by BlunderFind, on your computer. It adds the best move and the top 3.
- **Deepen:** running your engine over games that only had the PGN evaluation. It is optional.
