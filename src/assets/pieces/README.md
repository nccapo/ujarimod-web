# Piece sets

Every set here may be used on a commercial site. Keep this file and the
credit on the Legal page (`src/pages/Legal.tsx`) when adding or changing a set.

| Folder | Author | License | Source |
| --- | --- | --- | --- |
| `cburnett/` | Colin M.L. Burnett | BSD (the author offers GFDL, BSD or GPL; we take BSD) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces), files `Chess_{p,n,b,r,q,k}{l,d}t45.svg` |
| `fantasy/` | Maurizio Monge | MIT | [maurimo/chess-art](https://github.com/maurimo/chess-art); the colored files as Lichess ships them ([lila COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md)) |
| `merida/` | Armando Hernandez Marroquin | GPLv2+ (we take GPLv3, as for the rest of the client) | Lichess `public/piece/merida` ([lila COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md)) |
| `chessnut/` | Alexis Luengas | Apache 2.0, full text in `chessnut/LICENSE.txt` | [LexLuengas/chessnut-pieces](https://github.com/LexLuengas/chessnut-pieces); the files as Lichess ships them |
| `celtic/` | Maurizio Monge | MIT | [maurimo/chess-art](https://github.com/maurimo/chess-art); the colored files as Lichess ships them |
| `spatial/` | Maurizio Monge | MIT | [maurimo/chess-art](https://github.com/maurimo/chess-art); the colored files as Lichess ships them |
| `pixel/` | therealqtpi | AGPLv3+ | Lichess `public/piece/pixel` ([lila COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md)) |

Changes: the Cburnett files got a `viewBox="0 0 45 45"` so they scale to any
square size. The other sets are unchanged from the Lichess copies (taken
2026-12-14 from lila `master`). Lichess minified the Chessnut files and added
`style="color-scheme:light only"`; the drawings are Alexis Luengas's
(Copyright 2015 Alexis Luengas).

Sets ruled out because their license forbids commercial use or is not free
(CC BY-NC-SA, "freeware", personal use only): staunty, maestro, tatiana,
cardinal, horsey, california, alpha, chess7, companion, leipzig and the other
non-free entries of lila COPYING.md.

## License notes

- **GPLv2+ (Merida)** and **AGPLv3+ (Pixel)**: GPLv3 §13 lets the client
  (GPL-3.0-or-later) ship AGPLv3 files; those files keep the AGPLv3, whose
  source offer the public repository already meets. License texts:
  <https://www.gnu.org/licenses/gpl-2.0.txt>,
  <https://www.gnu.org/licenses/agpl-3.0.txt>.
- **Apache 2.0 (Chessnut)**: `chessnut/LICENSE.txt`.

## BSD notice (Cburnett)

Copyright (c) Colin M.L. Burnett. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the author nor the names of its contributors may be
   used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## MIT notice (Fantasy, Celtic, Spatial)

Copyright (c) Maurizio Monge

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
