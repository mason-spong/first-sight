# First Sight

**[Open the app](https://masonspong.com/projects/first-sight/)**

Learn to read piano notes on sight, two minutes at a time. A note appears on the staff and you tap its key. Notes you miss or take a while to find come back sooner, and quick ones wait longer.

<img src="docs/first-sight.png" width="320" alt="The app on a phone: a grand staff with a note on it, a small full piano with part of it highlighted, and that part shown large below for tapping">

- **Three notes first.** Middle C, treble G and bass F. The others are taught a few steps from one you know, up to 30 notes from low C to high C.
- **Speed counts.** The goal is under 1.6 seconds per note, because reading music means recognizing notes, not working them out.
- **On screen or on your own piano.** With your own piano, the app listens through the microphone and tells you which key you played. The sound is worked out on your device and never recorded or sent.
- **No account.** Progress stays in your browser. It works offline, and on a phone you can add it to the home screen. Settings can make a link that carries your progress to another device.

## Run it

There is nothing to install or build. Serve the folder and open it:

```sh
python3 -m http.server 8000
```

Then go to http://localhost:8000. To host it yourself, copy the folder to any static web host.

| File | What it does |
| --- | --- |
| `engine.js` | Chooses the next note and schedules reviews |
| `listen.js` | Works out which piano key was played from the microphone |
| `app.js` | Screens, piano and sound |
| `glyphs.js` | Clef and notehead shapes |
| `sw.js` | Offline copy. Raise the number in `CACHE` with each release so returning visitors get the new files |

`node test/engine.mjs` checks the note-choosing logic against simulated learners. `node test/listen.mjs` checks the listening against a simulated piano.

The microphone only works over HTTPS or on localhost.

## License

The code is available under the [MIT License](LICENSE). The piano recordings and music symbols keep their own terms. See [NOTICES.txt](NOTICES.txt).
