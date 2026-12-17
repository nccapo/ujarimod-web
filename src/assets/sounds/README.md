# Game sounds

The sounds of `src/lib/sound.ts`. Every source file is CC0 (public domain),
so no credit is required; this list is kept anyway, like the boards and the
backgrounds. Keep it up to date when a sound changes. Chosen and made on
2026-12-17; the research and the other candidates are in the Bible repo,
`research/sounds/`.

| File | Plays on | Made from | Author | License |
| --- | --- | --- | --- | --- |
| `move.mp3` | an ordinary move, castling, promotion | [Chess Pieces Move (Close)](https://freesound.org/people/JJTaynos/sounds/733927/), one hit at 24.39 s | JJTaynos | CC0 |
| `capture.mp3` | a capture | [Chess Pieces Move (Far)](https://freesound.org/people/JJTaynos/sounds/733932/), one hit at 25.08 s | JJTaynos | CC0 |
| `check.mp3` | a move that gives check | `move.mp3` with Kenney Interface Sounds `glass_005` 20 ms later, 11 dB quieter | JJTaynos; Kenney | CC0 |
| `checkmate.mp3` | the mating move | [Chess_foley.mp3](https://freesound.org/people/Amatsuuu/sounds/629181/), one hit at 0.73 s, with Kenney `confirmation_002` 90 ms later | Amatsuuu; Kenney | CC0 |
| `game-end.mp3` | resignation, timeout, draw, abort | Kenney Interface Sounds `confirmation_002` | Kenney | CC0 |
| `game-start.mp3` | a new game begins | [Board Start.mp3](https://freesound.org/people/el_boss/sounds/546121/) | el_boss | CC0 |
| `low-time.mp3` | your clock passes 10 s | Kenney Interface Sounds `tick_004`, twice, 160 ms apart | Kenney | CC0 |

Kenney Interface Sounds 1.0: <https://kenney.nl/assets/interface-sounds>
(taken from the CC0 copy at <https://github.com/Calinou/kenney-interface-sounds>).
Each Freesound licence was read on the sound's own page on 2026-12-17.

How they were made (ffmpeg): the Freesound hits were cut from Freesound's
high-quality preview MP3s, then high-passed at 70 Hz, lightly denoised
(`afftdn`), given a 3 ms fade-in and an exponential fade-out so they end in
silence, and levelled to peaks between −2 and −5 dBFS. Mono, 44.1 kHz,
128 kbps MP3; the whole set is about 46 KB.
