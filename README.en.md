# NEEDLE · Sampler and Beat Sequencer

**English** · [Chinese](README.md) · [Play the eight-pad demo](https://bach-maninoff.github.io/needle-studio/en/) · [Download source](https://github.com/Bach-maninoff/needle-studio/archive/refs/heads/main.zip)

Sometimes the best part of a record lasts half a second. NEEDLE lets you loop that moment, spread it across eight pads, and build a beat around it. Move the snare a few milliseconds behind the beat, stretch a guitar note down an octave, or ask Codex to try a different groove.

The studio runs on your computer. You edit and listen in a browser, while a local Python service decodes audio, analyzes tracks, and saves your projects. The [online demo](https://bach-maninoff.github.io/needle-studio/en/) plays synthesized sounds and needs no installation.

## Try your first beat

[Start the local studio](#quick-start) and open *After Hours*, the included practice track. NEEDLE follows your browser language on first launch. Click **English** in the top bar if you need to switch. The studio remembers your choice on this computer.

1. Play the eight pads with **1–8**. Tap **A**, **S**, and **D** for kick, snare, and hi-hat.
2. Click **Make Beat**, then **Play Beat**. Listen for the snare on beats two and four of each bar.
3. Click the first hit on the **Snare** track. In the editor below the timeline, change **Start** from **625** to **643** ms and press **Enter**. That moves just the first snare 18 ms later in the original 96 BPM loop.
4. Click **Undo** and **Redo** to compare the two versions while the loop plays. Listen for the change in timing between the snare and the hi-hat.

| What you want to do | How to do it |
| --- | --- |
| Save a sample | Drag across the waveform. Press **F** to zoom in and **L** to toggle looping. **Shift-click** a pad to store the selection. |
| Change the pitch | Drag the right edge of a clip. Doubling its duration drops the pitch by one octave. |
| Tighten a rhythm | Select a hit and click **× ½** next to **Spacing** to halve the gaps on that track without changing pitch. |
| Go off the grid | Set **Snap** to **Free**. Drag hits or type a start time in milliseconds. Arrange up to 16 bars. |
| Pick out a melody | Install the optional models to isolate instruments, inspect estimated notes in the piano roll, and export MIDI. |
| Continue in a DAW | Export a selection, a single clip, or the full beat as a 24-bit WAV. |

## Quick start

On macOS, use Python 3.11 and a recent version of Chrome. The built-in practice track works without model downloads. To import your own recordings, install FFmpeg and make sure `ffmpeg` is on your `PATH`.

```sh
git clone https://github.com/Bach-maninoff/needle-studio.git
cd needle-studio
python3.11 -m venv .runtime/env
source .runtime/env/bin/activate
python -m pip install -r requirements.txt
python studio.py
```

The studio opens in your browser. For later sessions, double-click `Open-NEEDLE.command` on macOS. To open the browser yourself, run `python studio.py --test` and visit the local URL printed in the terminal. Click **Quit** to stop the service.

### Optional stem separation and note detection

With the virtual environment active, run these commands before importing a track.

```sh
python -m pip install -r requirements-models.txt
python install_models.py
```

The installer downloads models from PyPI and Meta and verifies their SHA-256 checksums. The models and dependencies retain their respective upstream licenses.

Click **Separate Stems** to run Demucs locally. You may hear some bleed between stems. Basic Pitch estimates note pitches and durations for melodic tracks. Drum tracks skip pitch detection, and tempo estimates can vary from the performance.

Imports are limited to 1 GB and 30 minutes per file. Individual clips on the timeline can be up to three minutes long.

### Optional Codex assistant

Install [Codex CLI](https://developers.openai.com/codex/cli/), run `codex login`, then check `codex login status`. Use a version that supports `--ephemeral`, `--ignore-user-config`, and [structured output in non-interactive mode](https://developers.openai.com/codex/noninteractive/).

Click **✦ AI Assistant** and try this request.

> Keep my samples, set the tempo to 86 BPM, and move every snare hit 18 milliseconds later.

Review the proposed changes and click **Preview** to audition them. Choose **Apply to Timeline** to apply the arrangement. **⌘Z** undoes the whole proposal in one step. You can also ask for instructions only. The assistant works from arrangement data and cannot hear the recording.

Each request uses your Codex allowance. NEEDLE sends your prompt, up to two recent exchanges, and editing details such as tempo, track identifiers, selection information, slice lengths, and up to 96 events per track. It does not attach audio, track titles, or file paths. Keep sensitive information out of your prompts. Manual editing works without a login.

## Project files and development

- Back up `Projects/` to keep your recordings, stems, and arrangements. Keep the HTTP service local.
- `index.html`, `app.js`, and `style.css` provide the waveform editor and timeline. Preview and export share the same Web Audio rendering path.
- `i18n.js` supplies the English interface. Run `node tests/language.cjs` with the virtual environment active, Chrome installed and `playwright-core` available to Node. It tests both languages in a temporary studio with a simulated Codex response.
- `studio.py`, `engine.py`, and `beat.py` handle local requests, analysis, and drum synthesis.
- `assistant.py`, `assistant.js`, and `arranger.js` turn model responses into a limited set of validated edits. Run `node tests/arranger.cjs` to test the arrangement logic.
- `docs/` contains the standalone GitHub Pages demo. It synthesizes sound in the browser and never connects to the local studio.

### Related projects

[Demucs](https://github.com/facebookresearch/demucs) · [Basic Pitch](https://github.com/spotify/basic-pitch) · [FFmpeg](https://ffmpeg.org/) · [Codex](https://github.com/openai/codex)
