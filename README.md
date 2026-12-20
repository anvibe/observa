# OBSERVA

A digital observatory: the Sun, Earth, the Moon, Mars and Venus, lit and turned as they are right now.

    npm install
    npm run dev      # local
    npm test         # astronomy checks
    npm run build    # static site in dist/
    npm run ios      # build and copy into the iOS app, then run ios/App/App.xcodeproj from Xcode

## How it works

- `src/astro.js`: position, rotation and lighting of each body for any date (Astronomy Engine)
- `src/Scene.jsx`, `src/shaders.js`: the 3D view (React Three Fiber)
- `src/sim.js`: camera, time and travel between bodies (GSAP)
- `src/bodies.js`: text, timeline ranges and landmarks
- `src/Ground.jsx`, `src/places.json`: the 3D terrain you can fly over
- `src/flight.js`: the flight to the Moon, calculated; `src/mars.js`: the way to Mars; `src/mission.js`: its timeline; `src/Launch.jsx`, `src/rocket.js`, `src/space.js`: how it looks
- `src/walk.js`: the ride down, walking and the flag; `src/astronaut.js`: the astronaut, lift, flag and stones
- `src/night.js`, `src/Tonight.jsx`: what is visible tonight, and the sky view
- `src/feeds.js`, `src/Live.jsx`: live satellite photographs and the time-lapse
- `src/Welcome.jsx`: the iOS app's opening, introduction and paywall; `src/store.js`: the one purchase. The web version has neither and stays free. `npm run dev` with `?app` shows them in a browser, with a pretend shop
- `ios/App/App/StorePlugin.swift`: the purchase (`com.anvibe.observa.flights`), kept by Apple; `PlacePlugin.swift`: the location; `Observa.storekit`: a test shop used when the app is run from Xcode
- `scripts/terrain.py`: how elevation and imagery became `public/terrain`
- `scripts/textures.py`: how the source maps became `public/textures`

Keys: 1–5 choose a body, space plays time, + and − zoom, F cinematic mode, Esc goes back.
On the ground: drag to look, scroll to zoom, click to fly there, arrow keys or WASD to move, Shift-drag to slide.

## What is real and what is simulated

Every view is a 3D simulation. Distances, phases, rotation and landmark positions are calculated.
Earth is shown from a virtual viewpoint 48° round from the Sun. Its clouds are from one real day, not today.
The Sun's surface and the cloud tops of Venus are artistic. "Explore surface" on Venus shows real radar data.

## Terrain

Each place is a real elevation model with satellite imagery on top. Low relief is raised, and the panel shows by how much.
Shadows are calculated from the terrain. The sunlight slider sets a chosen light, not the real time of day.
To add a place, add it to `src/places.json` and run `scripts/terrain.py` with its id, or `scripts/moon.py` for the Moon.

| Body | Imagery | Elevation |
| --- | --- | --- |
| Earth | Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), contains modified Copernicus Sentinel data 2016 | Mapzen / AWS Terrain Tiles |
| Moon | LRO Wide Angle Camera mosaic, 100 m (NASA/GSFC/Intuitive Machines), from the NASA Planetary Data System | LRO LOLA, 118 m |
| Mars | THEMIS 100 m; Jezero and Gale use CTX (NASA / JPL / MSSS / Caltech Murray Lab / Esri) | HRSC and MOLA blend, 200 m |
| Venus | Magellan radar | Magellan altimetry, 4.6 km, so shapes are soft |

## Tonight

The place is either shared by the browser or picked from a city list that ships with the app. It is kept in this browser only and sent nowhere.
A body counts as visible if it is high enough while the sky is dark enough for its brightness. Weather, hills and city lights are not considered.
`scripts/sky.py` bakes the data in `public/sky`.

| Data | Source |
| --- | --- |
| Stars and constellation lines | d3-celestial, © 2015 Olaf Frohn (BSD 3-Clause, full text in `public/licenses.txt`) |
| Cities | GeoNames (CC BY 4.0) |
| Positions and times | Astronomy Engine |

## Launch

The route is calculated in the browser from gravity, thrust and drag, with the Moon at its real position. The launch window is the next one with daylight at both ends.
Rocket figures are rounded public ones for a Starship-size vehicle. Simplified: one refuelling instead of many, no Sun or planet gravity, spherical Earth and Moon, and a steady wind-free atmosphere.
`scripts/launch.py` bakes the launch area imagery (Sentinel-2 cloudless by EOX, with modified Copernicus Sentinel data 2016).
For Mars the app searches every launch day and trip length for the next real window, which opens about every 26 months. The ship is then steered through a thin-air entry to Jezero or Gale crater.
Simplified on the way to Mars: one refuelling, only the Sun, Earth and Mars pull on the ship, steady air without wind or storms, and rolling manoeuvres during entry are left out.
After landing the door opens and the crew lift goes down. On foot: arrows or WASD to walk, Shift to run, Space to jump, E to plant or take the flag, Escape to go back to the ship. Touch screens get a thumb pad. On phones, camera views, parts of the flight and the destination are behind the ⋯ button.
Jumps use the real gravity of the Moon or Mars, and feet follow the real terrain up to 1 km from the ship. The stones and footprints are invented, and walking is faster than in a real suit.
The cabin in the Astronaut view is imagined.
The Crowd view stands on the NASA Causeway, a real viewing place about 10 km from the pad across the Banana River. Engine sound arrives about 30 seconds late, as it would there. It is open from the countdown until just after the booster is caught. The people, the shore and the OBSERVA flag are invented.
The flight has live commentary by a presenter, mission control and the crew, with captions. The words are invented, but times, heights and durations in them come from the calculated flight. The browser's own voices speak them, so they sound different on each device; without English voices only the captions appear.
When the flag first goes up on the Moon you hear Neil Armstrong himself, recorded there in 1969 (NASA, public domain, from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Phrase_de_Neil_Armstrong.oga), converted to MP3).

While he speaks, the picture cuts to the crowd in Florida, watching the astronaut live on a giant screen. When the words end they go wild, with fireworks. On Mars the words take minutes to reach home, so the cut says how many. Walking brings you back, and "Crowd on Earth" shows the shore again at any time. It is night or day there according to the real landing time. The party is invented.
Music, engines, radio and cheers are generated in the browser. Pressing Launch turns the sound on unless you have used the sound button yourself.
This project is not connected to SpaceX.

## Live imagery

The browser asks NOAA and NASA directly, with no key and no server. Feeds refresh every 4 minutes while the tab is open.
Times come from the image file names, so they are capture times. The time-lapse covers about 24 hours, one frame an hour.

| View | Source |
| --- | --- |
| Corona, Hot corona, Flares | NOAA SWPC, GOES-19 SUVI at 171, 195 and 304 Å |
| Sunspots | NASA SDO HMI, listed by NOAA SWPC |
| Americas, Pacific | NOAA STAR, GOES-19 and GOES-18 GeoColor |
| Full Earth | NASA EPIC on DSCOVR, published in daily batches, often days later |

## Sources

| Map | Source |
| --- | --- |
| Moon colour and elevation | NASA SVS CGI Moon Kit (LRO LROC and LOLA) |
| Mars | USGS Astrogeology WMS, MDIM 2.1 colour (NASA Viking) |
| Venus | USGS Astrogeology WMS, Magellan colour (NASA) |
| Earth day and night | NASA GIBS, Blue Marble and Black Marble |
| Earth clouds | Derived from NASA GIBS, VIIRS NOAA-20 true colour, 21 March 2026 |

## iOS app

`ios/` holds an iPhone and iPad app made with [Capacitor](https://capacitorjs.com). It shows the same code as the website, with everything but Live imagery stored on the device. Run `npm run ios` after every change, or the app keeps the old version. iPhones stay upright; iPads can turn.
