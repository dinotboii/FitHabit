# FitHabit Dashboard

A personal fitness app with five pages:

- **Dashboard**: a hero banner that reacts to your day (streak, rings closed, a workout in progress, this week at a glance) with one tap to train or repeat your last workout; colour-coded tiles with 7-day mini charts; habits with streaks, water glasses with a draining bottle, today's progress rings, a mood check-in, a workout log with quick-add presets, and an active-minutes chart with your mood on it.
- **Workout**: a **Coach** that plans your workout if you don't know what to do: answer five questions (goal, equipment, time, level, days a week) and every day it picks upper body, lower body, full body or an easy day based on what you trained in the last 3 days, fills it from the exercise library, suggests weights from last time (more once you hit every rep), lets you swap any exercise and starts it with one tap. Plus a gym logger. Also has the stopwatch / interval timer for runs and HIIT. Start a workout and the clock runs (pause and resume). Add exercises from the library, log each set's kg and reps next to what you did last time, and tick it off to start a rest timer (60s–3 min, ±15s, skip; it beeps when rest is over). **Finish** saves it to the **Time log**: start and end times, how long it took, time per exercise, this week's total and a bar per day. Repeat any past workout with one tap. A workout in progress survives a reload.
  **Share** any workout as an image for social media: a *Photo* card (your own picture with the stats over it), a *Card* with a ring of time per exercise, or a see-through *Sticker* to put on a story. Sizes for posts (4:5), stories (9:16) and squares. On phones it opens the share sheet (Instagram, WhatsApp…), elsewhere it downloads a PNG. Photos stay on your device and aren't saved.
- **Anatomy**: a rotatable 3D muscle model. Tap a muscle (rear delts, teardrop quad, soleus… 32 in total) to get exercises for home, dumbbells or the gym, each with a step-by-step tutorial and an **Add to workout** button. Below it, the **Muscle guide** lists every muscle by body region with the exercises that train it (main movers first), filterable by equipment and searchable, plus how many sets each muscle got this week.
- **History**: personal records, a weekly recap compared with the week before, and a habit calendar heatmap.
- **Settings**: switch **Daily habits** and **Water** tracking on or off (both off by default; switched off, their cards, rings, tiles, records and messages disappear and workout tiles take their place), your name in the greeting, water and move goals, which tiles/rings/sections the Dashboard shows, three themes (Midnight: dark with teal accents; Light; and a Pastel theme made for kids) or Match my device, sound, exporting / importing a JSON backup, and resetting your data.

Deleting a habit or workout shows an **Undo** toast for a few seconds. Habits remember the day they were added, so the heatmap and weekly recap don't count earlier days against them. Open tabs stay in sync with each other.

It also has celebrations (confetti and toasts for finishing all habits, hitting your water goal or setting a new record) and small synthesised sounds (toggle with the speaker button).

Built with plain HTML, CSS and JavaScript (ES modules), with no install or build step. A small service worker (`sw.js`) makes it load the newest version whenever you are online and keep working offline. Data is saved in your browser (localStorage).

## Run it

In VS Code, install the **Live Server** extension (VS Code will suggest it), right-click `index.html` → **Open with Live Server**. The page reloads automatically whenever you save a file.

> Double-clicking `index.html` won't work: browsers block ES modules on `file://` pages, so the app needs to be served (Live Server, `npx serve`, `python -m http.server`, …).

## Tests

The app logic (streaks, records, recap, heatmap, timer, data migration) is in pure functions, and the exercise library is checked so every muscle has exercises for every equipment type. Run with Node 22+, no install needed:

```
node --test
```

## Project structure

```
index.html                Page layout: sidebar + Dashboard / Train / History views
css/style.css             Theme tokens and all styling
js/
  main.js                 Entry point: view routing (#dashboard, #workout, #anatomy, #history, #settings), mounts features
  store.js                App state: update() saves + re-renders, subscribe(), reset()
  storage.js              localStorage, data versioning (migrate), cleanup (normalizeData) and backups
  utils/                  dates, ids, lists, sound (Web Audio), confetti
  data/
    muscles.js            The 32 muscles on the model
    exercises.js          Exercise library + tutorials (home / dumbbell / gym)
  features/
    habits.js  water.js  workouts.js  mood.js  ring.js  stats.js  chart.js     Dashboard
    coach.js  gym.js  timelog.js  share.js                                              Workout
    explorer.js  muscle-model.js  guide.js                                     Anatomy
    timer.js                                                                   Workout (stopwatch)
    records.js  recap.js  heatmap.js                                           History
    feedback.js           Toasts, celebrations, sound toggle
    settings.js           Settings page, greeting and theme
  vendor/three.module.min.js   three.js r160 (MIT), only loaded when Train is opened
assets/icon*.svg, icon-*.png  The "Lap" logo: favicon, iPhone/Android home-screen icons (manifest.webmanifest)
assets/anatomy.bin        3D muscles + skeleton (BodyParts3D, CC BY 4.0), 2.4 MB, loaded with the Anatomy page
tools/build-anatomy.mjs   Builds assets/anatomy.bin from the BodyParts3D download
tests/logic.test.js       Tests for the pure logic and the exercise data
```

Each feature file has the same parts: **Rules** (pure functions, testable), **Actions** (change state via `update()`), and **View** (`render(state)` + `mount()`).

### Adding a feature

1. Add a card to the right view in `index.html`.
2. Create `js/features/<name>.js` with a `mount()` that calls `subscribe(render)`.
3. Add it to the list at the bottom of `js/main.js`.
4. If it stores new data, bump `SCHEMA_VERSION` in `storage.js`, add a step to `migrate()`, and keep the new fields in `normalizeData()` (anything it doesn't know about is dropped on load and import).

### Adding an exercise

Add an entry to `EXERCISES` in `js/data/exercises.js` with `primary` / `secondary` muscle ids from `muscles.js`. The tests will tell you if an id is wrong or a tutorial is incomplete.

## About the 3D model

The muscles and skeleton are real anatomy from [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), © The Database Center for Life Science, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The credit line under the model on the Anatomy page is required by that licence, so keep it.

Changes made for FitHabit: meshes simplified from 2.75 million to about 270,000 triangles, converted to metres with Y up, grouped into the 32 muscles in `muscles.js`, and recoloured. BodyParts3D has no latissimus dorsi or rectus abdominis, so the build script sculpts those two onto the torso surface.

### Rebuilding the model

You only need this to change which muscles are grouped together or how detailed the model is.

1. From the [download page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html), get `isa_BP3D_4.0_obj_99.zip` (136 MB), `isa_parts_list_e.txt`, `isa_element_parts.txt` and `isa_inclusion_relation_list.txt` into one folder, and unzip the archive there.
2. `cd tools && npm install`
3. `node build-anatomy.mjs <that folder> <that folder>/isa_BP3D_4.0_obj_99 ../assets/anatomy.bin`

Add `--inspect` at the end to print each part's size and position without writing the file. The muscle mapping is the `TARGETS` table at the top of the script.

## Feature ideas for later

- [ ] XP, levels and achievement badges
- [x] Settings panel (name, water / move goals, theme)
- [ ] Accent colour setting
- [ ] Body weight log with a trend line
- [x] Export / import data as JSON
- [ ] Log workouts for past days, and edit them
- [ ] Reminders via browser notifications
- [ ] Turn it into an installable phone app (PWA)
