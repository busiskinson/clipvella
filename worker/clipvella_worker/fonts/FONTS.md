# Caption fonts

Static font files used by FFmpeg (libass) to burn in captions, so the video uses the font picked in
the clip caption editor even when it isn't installed on the worker PC. `media/ffmpeg.py` copies them
next to each subtitles file and passes `fontsdir=fonts`.

All files come from Google Fonts (fonts.gstatic.com) and are licensed under the
SIL Open Font License 1.1: https://openfontlicense.org

| Family     | Weights            | Source                                  |
|------------|--------------------|-----------------------------------------|
| Montserrat | 400, 600, 700, 800 | https://fonts.google.com/specimen/Montserrat |
| Poppins    | 400, 600, 700, 800 | https://fonts.google.com/specimen/Poppins    |
| Roboto     | 400, 600, 700      | https://fonts.google.com/specimen/Roboto     |
| Oswald     | 400, 600, 700      | https://fonts.google.com/specimen/Oswald     |
| Anton      | 400                | https://fonts.google.com/specimen/Anton      |
| Bebas Neue | 400                | https://fonts.google.com/specimen/Bebas+Neue |

File names are `<Family without spaces>-<weight>.ttf`. The app's font list (`lib/caption-style.ts`)
must only offer weights that exist here; `lib/caption-style.test.ts` checks that.
