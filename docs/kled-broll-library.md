# Kled B-roll Library

Source folder:

`/Users/abdullaababakre/Documents/kled ad broll`

These assets are official Kled B-roll candidates for the MVP edit:

`10s interview A + 2.5s full-screen B-roll + 10s interview B`

All current clips are 1276x720, no audio. The MVP assembler crops them to 720x1280 and inserts silent B-roll between interview clips.

## Preferred / Default

| Asset | Category | Use When | Notes |
| --- | --- | --- | --- |
| `kled-ig-product-screens.mp4` | product UI | The script explains uploading photos, videos, or dashcam footage to Kled. | Best general-purpose Kled explanation clip. Gemini selected this for the tested side-hustle script. |
| `kled-ig-hand-camera-roll.mp4` | album image selection | The dialogue mentions photos, camera roll, selecting media, or phone videos. | Good contextual insert for the user-action part of the pitch. |

## Use By Context

| Asset | Category | Use When | Notes |
| --- | --- | --- | --- |
| `kled-ig-wallet-proof.mp4` | cashout | The script mentions earning, payout, wallet, or cashing out. | Strong for payoff moments, but less relevant before the money topic is introduced. |
| `kled-ig-google-drive-proof.mp4` | proof / storage | The script mentions Google Drive, cloud storage, backups, or linking accounts. | Useful proof visual, but narrower than product screens. |
| `kled-ig-app-screens-black.mp4` | product UI | The script needs a polished general app/interface visual. | Looks clean, but the side-by-side horizontal composition has the highest 9:16 crop risk. |

## MVP Edit Behavior

- Default insert position: the join between two 10s Omni clips.
- Default B-roll duration: 2.5s.
- Gemini chooses the B-roll clip and may shift the insertion timing by -1s to +1s.
- FFmpeg renders the final video as 720x1280 H.264/AAC.
- The current MVP inserts B-roll as its own full-screen segment. Since these B-roll clips have no audio, the segment is silent unless a later version overlays retained interview audio.

## Verified Sample

Generated sample:

`.data/generated/final-edits/edit_mqk4d7xl_5bf4df5e/final-mvp-broll.mp4`

Selected B-roll:

`kled-ig-product-screens.mp4`

Output:

- 720x1280
- 22.52s
- H.264 video + AAC audio
