# Open Boardroom by HeySalad

Host a two-seat meeting in one browser tab. One person chairs the meeting and gives a second seat to a model or a human at the same keyboard.

[Watch the original HeySalad Tower experiment on X](https://x.com/pcmachona/status/2134027595226468746). This standalone starter gives you a simpler table, browser speech and a seat for your own agent. We built the starter with GPT-6.3 Astra in Codex and tested it with a local Qwen model.

![A chair and a local model planning a community garden in Open Boardroom](Meeting.png)

## Start locally

Use Node.js 22 or newer. Run these commands in a terminal

```sh
git clone https://github.com/heysalad-ai/open-boardroom.git
cd open-boardroom
node server.mjs
```

Open http://127.0.0.1:4187 in a browser. No npm install, account or API key is needed. Stop with Ctrl+C. Set PORT to choose another port.

1. Select **New room**, enter a topic and name both seats.
2. For a dry run, choose **I’ll type both parts**. Pick the speaker above the text box before each message. The second seat’s messages are marked **Typed**.
3. Press Enter to send, or Shift+Enter for a new line.
4. Turn on **Speech** to read new turns aloud using the browser voice. **Interrupt** cancels speech or drops a pending reply. The model server may continue working after cancellation.
5. **End meeting** closes the floor. **Export** saves a timestamped text transcript. Export before reloading, closing the tab or creating another room. There is no meeting database.

## Give a model a seat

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

Choose **New room → Connected model**, describe the agent’s role, then create the room. Send an opening question and select **Invite reply**. Each invitation requests one response. The option appears enabled when configuration is present. Only a successful turn confirms connectivity.

The server appends `/chat/completions` and sends a system message with the topic, agent name and instructions, followed by up to 20 recent turns (first 3,000 characters each). Previous second-seat messages count as assistant context, including typed ones if you switch modes. The endpoint must return non-streaming text in choices[0].message.content within 120 seconds. Errors leave the transcript unchanged.

## Privacy and scope

The app listens on IPv4 loopback only. Keep it local. It has no user authentication, remote guests, tool execution or microphone capture. The selected endpoint receives meeting content when invited. Browser speech may use a network voice, so leave speech off for sensitive meetings. The archive includes the app, original illustration, HeySalad marks and Figtree with its OFL licence. Model weights and inference software are separate.

## Smoke test

Run `node smoke.mjs` to check static assets, no-key mode, file boundaries and origin checks. The test runs on port 19418 and needs no model.
