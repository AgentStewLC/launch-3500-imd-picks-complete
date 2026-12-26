# Photo credits: field sports (look-v1, item photos-field)

Banner photographs in `web/public/img/` for association football, baseball, tennis, cricket and rugby.
Crops are 16:10 and placed for the focal points in `web/src/sportArt.ts` (Football `75% 30%`, MLB `70% 50%`,
Tennis `52% 50%`, Cricket `65% 45%`, Rugby `center 50%`). Each new file is WebP, at most 110 KB.

| File | Status | Photograph (page) | Author | Licence | Crop (source px) | Size | Bytes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `football.webp` | **replaced** | [Germany and Argentina face off in the final of the World Cup 2014 -2014-07-13 (5).jpg](https://commons.wikimedia.org/wiki/File:Germany_and_Argentina_face_off_in_the_final_of_the_World_Cup_2014_-2014-07-13_(5).jpg) (Maracanã, 2014 FIFA World Cup final, match in play under the roof lights) | Danilo Borges / copa2014.gov.br | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | source 2738×1825; full width, top 34 → 2738×1711 (vertical offset at 30 % per the focal point), scaled | 1280×800 | 106956 |
| `rugby.webp` | **replaced** | [2017.08.19.20.42.05-NZL lineout-0001 (35901653713).jpg](https://commons.wikimedia.org/wiki/File:2017.08.19.20.42.05-NZL_lineout-0001_(35901653713).jpg) (Bledisloe Cup, Sydney, evening match under floodlights) | www.davidmolloyphotography.com from Sydney, Australia | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | source 1800×1200; full width, top 38 → 1800×1125 (centred), scaled | 1280×800 | 108214 |
| `mlb.webp` | kept | as listed in `docs/PHOTO_CREDITS.md` (Unsplash) | as listed there | [Unsplash License](https://unsplash.com/license) | unchanged | 640×400 | 42564 |
| `tennis.webp` | kept | as listed in `docs/PHOTO_CREDITS.md` (Unsplash) | as listed there | [Unsplash License](https://unsplash.com/license) | unchanged | 640×400 | 20986 |
| `cricket.webp` | kept | [Cricketer bowled.jpg](https://commons.wikimedia.org/wiki/File:Cricketer_bowled.jpg) | Lemonlolly | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | unchanged | 640×400 | 22988 |

## Why three files were kept

- **mlb.webp**: the current aerial view of a lit stadium at night is already dark and cinematic, so white text reads well on it. The candidates found on Commons (college games in daylight, ceremonial first pitches, a 2009 Angels pitcher in daylight) were not clearly better.
- **tennis.webp**: the current top-down clay-court serve with long shadows is art-directed and fits the subject at `52% 50%`. Commons candidates (Madrid Masters 2015 rallies by Carlos Delgado) are sharp, but they're flat daylight shots with sponsor boards and not clearly better. The only drawback of the current file is its 640×400 resolution.
- **cricket.webp**: the only professional candidate (Perth Stadium Test, 2022) is a bright, distant daytime view of near-empty stands. No floodlit day-night match photo with a usable licence turned up in the time available. The current shot of a broken wicket is a clearer action subject.

`docs/PHOTO_CREDITS.md` (outside this item's paths) still names the old `football.webp` (Unsplash) and `rugby.webp`
(PierreSelim, *ST vs Gloucester*) sources. It should be updated with the two rows above by an item that owns that file.
