# Local web fonts

The planner serves its typefaces from `assets/fonts/` so no network request is
needed for text. Both families are open-licensed; the required notices are in
the adjacent `LICENSE-*.txt` files and are included in the built release.

## XCharter (`SuhanVerse Serif`)

- Upstream: XCharter by Michael Sharpe, an extension of Bitstream Charter
  (`https://ctan.org/pkg/xcharter`).
- License: Bitstream Charter / Bitstream Free font license, reproduced in
  `LICENSE-XCharter.txt`.
- Files: `xcharter-roman.woff2` (400), `xcharter-bold.woff2` (700),
  `xcharter-italic.woff2` (400 italic).

## Inter (`SuhanVerse Sans`)

- Upstream: Inter, The Inter Project Authors (`https://github.com/rsms/inter`).
- License: SIL Open Font License 1.1; the source package also carries
  Apache-2.0 for build tooling. Reproduced in `LICENSE-Inter.txt`.
- Files: `inter-regular.woff2` (400), `inter-medium.woff2` (500),
  `inter-semibold.woff2` (600).

## Provenance

The six WOFF2 files were copied from the SuhanVerse blog's local font set so the
two sites share one typographic system. They are served unmodified. SHA-256 of
each vendored file:

```
a39e61cdd2e40863b784363901808e758115ecd9181678dce27a9dd1c5f3bee6  xcharter-roman.woff2
78edd03faf17f4f1e0f277ac46e5dad398dee324231faa84c6f601985d3d3ba5  xcharter-bold.woff2
82cac6a1fe6aac9063b743389474a7f5565bdc66c9736e2815a9b1491d6224cd  xcharter-italic.woff2
12a2493913c6b05fc1a4d43ff7650b66c5772276892bf24938612cd9a5fdb754  inter-regular.woff2
0752d98574ba12725a3c798ed61f9ea329dd7ea55340b7fb14a80979a00dd511  inter-medium.woff2
e6edc08591818ce21c6edb969ca283f27f19ef805b7adedd9d75e689799630b0  inter-semibold.woff2
```
