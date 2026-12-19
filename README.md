# Open Boardroom by HeySalad

Bring four agents to one table. Give each a name and a role, ask a question as host, then invite one seat or run a full round. All four seats use the same OpenAI-compatible endpoint with individual instructions and shared meeting history.

[Watch the original HeySalad Tower experiment on X](https://x.com/pcmachona/status/2134027595226468746). We built this standalone version with GPT-6.3 Astra in Codex and tested it with Qwen2.5-3B-Instruct-4bit running locally through MLX.

![Four seats at one table in Open Boardroom](public/room.webp)

Choose **Play demo** to hear four real, recorded Qwen replies about food waste. The camera stays on all four seats. Each turn combines a recorded voice and lip track with a group take. The gestures are pre-rendered and may repeat. The demo is separate from your transcript. **Interrupt** stops it. **Motion** controls the animation.

### Live animation

The standalone download includes the listening clips and recorded conversation. For new responses, the default is browser speech. To enable video for new turns, configure a trusted renderer on the server machine and enable both speech and motion. This repository does not include the private HeySalad GPU service or credentials.

For low-latency playback, set `BOARDROOM_STREAM` to a persistent adapter. With browser support for Media Source Extensions, playback can start on the first fragment. The original WAV and 25 fps portrait video share a clock. The adapter supplies the mouth coordinates used to place the speech on the moving face. [Read about the reference videos, adapter protocol and timing tests](MOTION.md).

For a complete portrait clip instead, set BOARDROOM_RENDERER to the absolute path of an executable. It receives a zero-based seat number as its sole argument and the utterance on standard input. Return a fast-start H.264/AAC MP4 on standard output with the portrait and speech on the same clock. Use a square crop of public/room.webp at x = seat × 384, y = 70, width and height = 384. Preserve camera framing. The server allows two parallel renders, 550 characters per turn, 24 MB per clip and 90 seconds. Failures fall back to browser speech. Replay retains the last playable clip in memory.

A remote renderer may receive speech or text and portrait data and incur charges, even if the language model runs locally. Use only with data you are authorized to share. Turn motion off before starting a round to bypass the renderer.

## Start locally

Use Node.js 22 or newer. Run these commands in a terminal

```sh
git clone https://github.com/heysalad-ai/open-boardroom.git
cd open-boardroom
node server.mjs
```

Open http://127.0.0.1:4187 in a browser. Manual mode and local models require no npm install or OpenAI account. Stop with Ctrl+C. Set PORT to choose another port.

1. Select **New room** and set the topic, host name, four distinct names and their roles. Use **Edit seats** to change them during a meeting.
2. In **Manual** mode, pick a name at the table or use the speaker menu. You write every turn. Contributions from the four seats are marked **Typed**.
3. Press Enter or **Send** to add a message. Shift+Enter adds a line break.
4. Enable **Speech** to hear new turns. The app prefers distinct spoken voices for each seat. With fewer than four voices, some seats share a voice. **Interrupt** stops speech, discards any pending response and cancels the rest of the round. The endpoint may continue processing the current request.
5. **End meeting** closes the floor. **Export** saves the current roster, role instructions and timestamped transcript. Export before reloading, closing the tab or creating a new room.

## Choose a provider

All four seats use the provider you select. Switching providers can share earlier turns with the new provider. Start a fresh room to keep discussions separate. No automatic paid fallback.

### ChatGPT plan (preview)

Run `npm ci` before starting the server for either OpenAI option. In your browser select **Edit seats → Continue with ChatGPT**. Approve eligible plan use at OpenAI, return here, choose **ChatGPT plan** and a model and save. Account sign-in alone does not enable inference. A completed response confirms access. Live account verification is pending.

This free local app uses [OpenAI’s loopback flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in). Only host and registration identifiers persist in ~/.open-boardroom/registration.json. Tokens stay in server memory. Disconnect clears your local session, which also ends on server restart or after one day. Manage permissions and credits in [ChatGPT settings](https://chatgpt.com/settings/usage). Only run on a trusted personal computer.

### OpenAI Platform

Set OPENAI_API_KEY and OPENAI_PLATFORM_MODEL through the server environment or a secret manager. Select **Platform API** in Edit seats. API billing is separate. Never enter keys in the transcript.

A round requests up to four replies. With speech on, the next speaker prepares during playback. Interrupt discards pending text, though the request may already count toward usage.

### Local or compatible model


Start an OpenAI-compatible chat completions server separately. The following macOS or Linux example assumes a running local server with the named model already installed. Substitute your own base URL and exact model ID.

```sh
AGENT_BASE_URL=http://127.0.0.1:11434/v1 AGENT_MODEL=qwen2.5:3b node server.mjs
```

On Windows PowerShell use

```powershell
$env:AGENT_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AGENT_MODEL = "qwen2.5:3b"
node server.mjs
```

For authenticated servers, supply AGENT_API_KEY through your server environment or secret manager. Use HTTPS for remote providers. Keep keys out of the browser, agent instructions and source files. Restart Node and refresh after changing settings.

With both settings present the app starts with the configured endpoint selected. Send a question as host. Tap a name on the photo to invite one reply or select **Run round** for four sequential replies from left to right. Each participant sees the earlier turns, including replies from the same round. Only a successful response confirms connectivity. If a request fails, the round stops and previous turns remain available.

Each invitation sends the topic, host name, all four names and roles, and up to 20 recent turns (first 3,000 characters each) to the configured base URL plus `/chat/completions`. This includes manual turns if you switch modes. Each request identifies the speaking seat separately. The endpoint must return non-streaming text in `choices[0].message.content` within 120 seconds.

## Privacy and scope

The app listens on IPv4 loopback only. Keep it local. It has no user authentication, remote guests, tool execution or microphone capture. The selected endpoint receives meeting content when invited. Browser speech may use a network voice, so leave speech off for sensitive meetings. The archive includes the app, AI-generated room illustration, HeySalad marks and Figtree with its OFL licence. Model weights and inference software are separate.

## Smoke test

Run `node smoke.mjs` to check static assets, no-key mode, file boundaries and origin checks. The test runs on port 19418 and needs no model.

When idle, enabling **Speech** plays a short confirmation. New turns are read aloud. **Replay** reads the last turn once without requesting another model response or changing the transcript.
