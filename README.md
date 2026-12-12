# Ljuda ihop

Ljuda ihop is a learning app for children on [Skolappar](https://www.skolappar.org).

## Play it

**https://ljudaihop.skolappar.org/** – free, no account, works on a tablet, a phone and a computer.
In the catalogue: https://www.skolappar.org/app/ljudaihop

> Kotten låter ordet med första ljudet förlängt – "sssol" – och barnet trycker bokstaven ordet börjar på. Sedan första och sista ljudet tillsammans.

## About Skolappar

[Skolappar](https://www.skolappar.org) (formerly skolappar.com) is a free catalogue of learning apps for
children, made by parents who build apps for their own children with their AI agents. The apps are open
source: free to play, free to share and free to build on.

## Build your own

Connect your AI agent (Claude, ChatGPT, Hermes, Cursor …) to **`https://www.skolappar.org/mcp`**. It gets the
build guide, ready-made starters, Kotten the mascot and the checks, and it submits the finished app for review.

Publish the app wherever you like:

- **[Shipholm](https://shipholm.com)** is made for it – your agent publishes in one step, a push to `main` is
  the deploy, it runs in Europe and small apps are free. It also gives the app recorded Swedish voices,
  pictures in Skolappar's style and AI of its own.
- **Vercel, Netlify** or any other web host works just as well – Skolappar only needs a public https address.

## About this app

Kotten låter ett ord — **"sssol"**, **"bbboll"** — och barnet lyssnar efter **första ljudet** i ordet.
Sedan trycker barnet på rätt bokstav. I det andra läget hörs ordet två gånger, en gång med första
ljudet förlängt och en gång med sista, och barnet lägger båda bokstäverna i ramen i rätt ordning.

Live: https://ljudaihop.shipholm.dev/

## Mekaniken

- **En sak att träna: fonemisk medvetenhet** — att ord består av enskilda ljud och att man kan höra
  vilket ljud ett ord börjar på (och slutar på). Stimulit är ljudet; bilden på kortet är kvittot.
- **Ljudet sägs förlängt inne i ordet, aldrig som bokstavsnamn.** Kotten säger `sssol`, inte "ess".
  Bokstaven kommer som svar — den visas aldrig samtidigt som ljudet ska gissas, annars läser barnet
  i stället för att lyssna.
- **Två lägen, sex rundor var.**
  - *Första ljudet*: tre bokstavsbrickor, barnet trycker den bokstav ordet börjar på.
  - *Första och sista*: ordet hörs med vardera kanten förlängd; barnet lägger första och sista
    bokstaven i ramen i rätt ordning (fyra brickor, två är lockbete).
- **Tolv ord i bild** (sol, måne, boll, fisk, hund, katt, tåg, bok, löv, bil, ko, hatt) — allt ritat
  i canvas, inga emoji och inga bildfiler. Nivå 2 använder sex av dem (första och sista ljudet olika).
- **Ljuden är Malins (ElevenLabs).** Malin säger ord tydligt men kan inte hålla ut ett ljud – "sssol"
  blir "sol" och "bbb" blir "baby". Därför klipps de förlängda ljuden ur Malins egna ord
  (`verktyg/ljud.py`, källorna i `verktyg/ord/`): ett ljud som går att hålla ut (s, f, h, m, l, v, o, e)
  sträcks ut på plats, en klusil (b, k, t, d, g) går inte att hålla ut och upprepas i stället:
  "b-b-boll", "katt-t-t".
- **Rösten kan upprepas.** Den stora högtalarknappen läser ordet igen hur många gånger som helst.
  Väntar barnet stilla i elva sekunder läser Kotten upp det själv.
- **Ingen förlust.** Fel bokstav: brickan skakar, Kotten säger "Nästan. Lyssna igen." och läser ordet
  på nytt. Rätt: pling, en stjärna i raden och en liten konfettispräng. Sex stjärnor → fest.
- **Ingen tidspress, inga minuspoäng, ingen "game over"** och ingen mikrofon — barnet svarar alltid
  med fingret. Klarade banor sparas bara i webbläsaren (`ljudaihop-klarade`).

## Filer

- `index.html` – canvas, manifest, Lgr22-märke, `og:`-taggar för delning, service worker-registrering.
- `app.js` – allt: layout (porträtt/landskap), tolv ritade bilder, brickor och ramar, Kotten, ljud
  (WebAudio), röst (inspelade mp3-filer, Shipholm TTS), konfetti, testkrok `window.__lh`.
- `kotten.js` – maskoten, kopierad från `verktyg/kotten/`.
- `sw.js` – cache-first, `kotten-ljudaihop-v1` (offline efter första besöket).
- `manifest.webmanifest`, `icon-180.png`, `icon-512.png` – hemskärmen (ikonen ritas av
  `verktyg/ikon-ljudaihop.py`).
- `larare.html` – målgrupp, vad som tränas, Lgr22-koppling, spelguide.
- `delningsbild.png` – 1200×630 för `og:image`.

## Testkrok

`window.__lh.state()` (läge, runda, stjärnor, ord, rätta bokstäver, brickor, placerade, fel),
`__lh.tap(id)` (`n1`/`n2` meny, `t0..t3` brickor, `slot0`/`slot1` ramar, `har` hör igen, `igen`/`meny`),
`__lh.svar()` (rätt svar som text), `__lh.tal()` (TTS-strängarna för rundan), `__lh.hits()`.

## Grannar

Samma figur och samma formspråk som de andra spelen: startsidan ligger på
https://spel.shipholm.dev/. Närmast i serien är Ljudkvartetten (ljud → bild) och Lyssna och gör
(muntlig instruktion); Ljuda ihop är det första som kopplar ljud till bokstav.

## License

MIT – free to use, share and change. See [LICENSE](LICENSE).
