<div align="center">

<img src="public/logo.svg" alt="seat.view logo" width="88" height="88">

# seat.view

**Know your view before match day.**

An interactive 3D view of the Jawaharlal Nehru International Stadium, Kaloor, Kochi.<br>
Pick a stand, sit in a seat and look at the pitch from there.

![Three.js](https://img.shields.io/badge/Three.js-r187-111111?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-ffd100?style=flat-square)
![Plain JavaScript](https://img.shields.io/badge/JavaScript-no%20framework-111111?style=flat-square)

<img src="public/img/share.jpg" alt="Kaloor stadium at night in 3D, with the words Know your view before match day" width="100%">

</div>

> [!IMPORTANT]
> This is an **approximate** 3D model made from pictures and a seating plan. It is **not accurate enough for official booking**, it is not an official seating plan, and it is not affiliated with the stadium owner, any club or any ticket seller.
> Book tickets on [District](https://www.district.in/events/kerala-blasters-fc-isl-2026-27-ticket-booking) (2026-27 season).

## Features

| | |
|---|---|
| **Any seat** | About 38,500 seats. Choose on the stand map or click a seat in 3D, then move seat by seat |
| **Stands** | East, South, AVT West and North galleries; lower blocks A, B1–B3, C1–C3, D1, D2, the away stand (D3), E, VIP and the owners box |
| **Match day** | Crowd and banners, teams walking out, an animated match, day and night |
| **Goal celebration** | A goal celebrated at the point of the pitch nearest your seat, with the crowd on its feet |
| **Fan sound** | Murmur, drums, claps and a goal roar, generated in the browser with the Web Audio API |
| **Compare** | Two seats side by side |
| **Share** | A link that opens one exact seat, ready for WhatsApp |
| **Look around** | Zoom from the whole neighbourhood down to individual seats |
| **Phones** | A compact layout with touch controls |

## Screenshots

| Match-day crowd | The walk-out |
|:---:|:---:|
| <img src="public/img/crowd.jpg" alt="Match-day crowd in the stands at night"> | <img src="public/img/players.jpg" alt="Teams walking out onto the pitch"> |
| **The whole ground** | **View from a seat** |
| <img src="public/img/day.jpg" alt="Aerial view of the stadium and its surroundings"> | <img src="public/img/views/south-upper-night.jpg" alt="View from the South Gallery on match night"> |

## Run it

You need [Node.js](https://nodejs.org) 20.19 or newer (22.12 or newer on the 22 line).

```bash
npm install
npm run dev       # development server on http://localhost:5174
npm run build     # production build in dist/
npm run preview   # try the production build
```

## Controls

| Action | Mouse and keyboard | Touch |
|---|---|---|
| Look around | Drag | Drag |
| Zoom | Scroll | Pinch |
| Sit in a seat | Click it | Tap it |
| Move one seat or row | Arrow keys | Arrow buttons |
| Turn your head | <kbd>Shift</kbd> + arrows | Drag |
| Leave the seat view | <kbd>Esc</kbd> | Exit view |

## Links to a seat

`stadium.html` can open in a chosen state:

| Add to the link | Result |
|---|---|
| `?stand=east` | Selects a stand: `east`, `south`, `west`, `north`, `a`, `b1`–`b3`, `c1`–`c3`, `d1`–`d3`, `e`, `vip`, `owners` |
| `&level=middle` or `&level=upper` | Gallery level |
| `&row=5&seat=122` | Row and seat |
| `&view=seat` | Opens the seat view |
| `&time=night` | Match night |
| `&crowd=on` | Crowd on |
| `&players=on` | Players on |
| `&look=tunnel` | Entrance view |
| `&from=linkedin` | Counts the visit as from `linkedin`, `instagram`, `whatsapp` or `share` |

Example: `stadium.html?stand=east&level=upper&row=5&seat=134&view=seat&time=night`

## Deploy

The site is static: build it and host the `dist` folder anywhere.

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Output folder | `dist` |

The picture shown when a link is shared needs the site's full address. Netlify, Vercel and Cloudflare Pages are detected during their builds. Anywhere else, set `MY_ADDRESS` in [`vite.config.js`](vite.config.js), or the `SITE_URL` environment variable, and build again.

## Usage counts

The site can count visits, the stands people look from and the features they use, and show them on a private page at `/stats`. Only daily totals are saved: no names, IP addresses or cookies. Browsers that ask not to be tracked are not counted.

This part needs [Cloudflare Pages](https://developers.cloudflare.com/pages/) with Pages Functions and a D1 database. Anywhere else the site works as before, without counts.

1. In the Cloudflare dashboard, create a **D1 database** (any name).
2. In the Pages project, open **Settings → Bindings** and add a **D1 database** binding with the variable name `DB`.
3. Open **Settings → Variables and Secrets** and add `STATS_PASSWORD` as an **encrypted** secret. Use a long password.
4. Deploy again. The table is created on the first use.

To try it on your computer, copy `.dev.vars.example` to `.dev.vars`, then:

```bash
npm run build
npx wrangler pages dev dist --d1 DB=local
```

## Project layout

```text
index.html            home page
stadium.html          the 3D stadium
stats.html            private usage page
functions/api/        counting and reading usage (Cloudflare Pages Functions)
server/               database helper for them
src/
  00-core.js          renderer, sky and lighting
  10-stadium.js       the seating bowl
  12-shell.js         walls, roof and floodlights
  13/14/15            banners, tifos and brand art
  16-pitch.js         pitch, goals and entrance
  20/21               surroundings, traffic and people
  34-figures.js       player models and movement
  35-seats.js         seat numbering and picking
  36-crowd.js         spectators
  37-match.js         walk-out, match and celebrations
  39-sound.js         fan sound
  40-controls.js      camera
  50-ui.js            seat finder and seat view
  52/53               sharing and comparing
  zones.js            stands and blocks
  count.js            anonymous usage counts
public/               logo, pictures, fonts and map data
```

## How accurate is it?

- The outline and neighbourhood come from OpenStreetMap data.
- Stands and blocks follow the seating plan, read by eye.
- The roof, colours and banners were matched to photos.
- Row counts, seat numbers, heights and distances are **estimates**.
- Trees, traffic and people around the stadium are invented.

Corrections from people who know the ground are welcome, especially row and seat numbers for a block.

## Author

Built by **Mohammed Shaaz**. For anything, write to [shaazney123@gmail.com](mailto:shaazney123@gmail.com).

## Credits

- Built on the open-source [JLN Stadium Kochi simulation](https://github.com/asif4517-git/JLN-STADIUM-KOCHI-3D-) by **Asif**, MIT licence (see [`LICENSE`](LICENSE))
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL
- 3D by [Three.js](https://threejs.org), MIT licence
- Fonts: Sora, Oswald and Noto Sans Malayalam, SIL Open Font License 1.1

No club crests or sponsor logos are included. Names of stands, clubs and sponsors belong to their owners. Add artwork to `public/banners` only if you have permission to publish it.
