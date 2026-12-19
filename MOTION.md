# How Open Boardroom handles movement

## What to watch

In [OpenAI’s three-person demo at 0:32](https://www.youtube.com/watch?v=mBhkD0iFf4w&t=32s), the presenter on the right has both hands up. By 0:35 he has folded his arms and the presenter in the middle gestures. Around 0:40 the group looks down at the laptop. A handoff is visible even with the sound muted.

In [the four-person demo at 0:32](https://www.youtube.com/watch?v=NIQDnWlwYyQ&t=32s), three people attend to the same presenter. Watch the person on the left glance away and back around 0:35–0:37. At 0:42 a phone draws attention down toward the table. Hands are often still between gestures.

These observations inform the staging. The room uses its own characters and footage. No YouTube frames, likenesses, audio or training data are bundled.

## How to check a change

1. Play the recorded demo with speech audible. Check the hand resting on each chin, the notebook, cups, hoodie marks and cap edges. Look for duplicated teeth or a mouth that slides when the head turns.
2. With a streaming renderer configured, enable **Speech** and **Motion**. Send a question, invite each seat separately and compare **Voice start**. Hover over the timing to see model, rendering and playback costs. This measures the browser's audio start plus its output latency estimate. It does not measure the physical speaker.
3. Run a round. The next seat can prepare one response while the current speaker talks. A prepared handoff measures only the gap since the previous turn finished. Keep these measurements separate from fresh invites and cold starts.
4. Interrupt during generation and during speech. Confirm there is no late audio, then invite another seat. Turn motion off and verify that audio continues without animation.

## Streaming adapter

Set `BOARDROOM_STREAM` to the absolute path of a trusted persistent executable. The server spawns it on demand with PATH and HOME, serializes requests and enforces a 90-second limit per active request. It can be terminated on interrupt. A warm-up may incur GPU charges as soon as speech is enabled with motion on.

Read newline-delimited JSON on stdin. A warm-up is `{"warm":true}`. A turn is `{"index":0,"text":"…"}`. For a turn, flush each of the following lines to stdout as soon as available.

1. Base64 PCM WAV for the full turn, starting at sample zero.
2. Base64 independent silent MP4 fragments, each containing its own initialization segment. Encode 25 fps H.264 High level 3.0 without B-frames. Each fragment begins with a keyframe. Use the square reference crop described in the README.
3. After each video line, a tracking line prefixed with `@` can supply a base64 JSON array of `[x,y,angle]` per video frame. Use lip centres in the 384 × 384 reference crop and mouth line angles in radians, positive clockwise.
4. End with a single dot on a line of its own, including for warm-up. Report failure with a single exclamation point. Limit encoded output to 32 MB. Keep diagnostics off stdout.

Use `node stream.test.mjs` to check isolation and cancellation without contacting a provider. Keep keys and private service adapters outside the public checkout.
