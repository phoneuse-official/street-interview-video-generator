# B-roll editing

Set `KLED_BROLL_DIR` to a directory containing local B-roll that you have permission to use. No clips are bundled. The library scans the directory for `.mp4`, `.mov`, `.m4v`, and `.webm` files. Names containing words such as `wallet`, `camera-roll`, `upload`, or `product` help the editor classify clips.

## Local API

- `GET /api/broll/kled-assets` lists clips and creates preview frames. Without a configured directory, it returns an empty library.
- `POST /api/broll/plan` takes a local `videoPath`, samples frames, and uses Gemini Vision to suggest insertions.
- `POST /api/final-edits/mvp-broll` takes `firstInterviewPath` and `secondInterviewPath`. Set `useVision` to `false` to select B-roll by filename and script instead of calling Gemini.

The default edit joins 10 seconds of interview A, 2.5 seconds of full-screen B-roll, and 10 seconds of interview B. FFmpeg renders a 720x1280 H.264/AAC MP4. A silent B-roll clip produces a silent insert; interview audio does not continue underneath it.
