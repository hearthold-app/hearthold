# The home screen of the household

[Version française](accueil.md)

One page for the phone, at `/home/` of Hearthold: the appointments of the next 7 days, the tasks, the deadlines of the next 30 days and links to your apps. There is no AI in it unless you turn the assistant on. Off by default.

**At first, the house is empty**: the first screen offers to start from nothing (a first paper, an appointment, a subscription) or to bring your data from Google, Apple or elsewhere. Nothing forces you to import, and you can do it later, from House. Both choices go away with the first paper filed or the first appointment that comes near.

## On the box

Everything is ready: `box devices add` shows a QR code to scan ([box.en.md](box.en.md#the-week-on-your-phone)). `sudo box devices add --deposit` also lets that phone add papers.

## Without the box

```json
"home": {
  "enabled": true,
  "public_url": "https://hearthold.example.org",
  "state_dir": "/data/home",
  "links": [{ "name": "Papers", "url": "https://paperless.example.org" }]
}
```

`public_url` is the HTTPS address of Hearthold as the phone sees it. **HTTPS is required**: without it, the browser refuses to keep the key. `"budget": true` adds the Budget page, for phones paired with `--household` only: spent and received, the last six months, where the money goes, and what exceeds the planned budget or the habit (25% and 20 more than the average, from three full months on). Totals by category, never an operation.

```
hearthold home pair --member camille --config hearthold.json   # what Camille may see
hearthold home pair --household --config hearthold.json        # the whole household
hearthold home devices --config hearthold.json                 # paired phones, what they see, last use
hearthold home remove 1a2b3c4d --config hearthold.json         # cut off a lost phone
```

The code works **once, for 5 minutes**; five wrong tries cancel it. To keep Hearthold as an app, first add the page to the home screen, open it, then type the code.

**A phone paired before you set up members still sees the whole household.** `home devices` shows it ("THE WHOLE HOUSEHOLD"): remove it, then pair it again with `--member`.

## Adding a paper from the phone

`"deposit": true` lets **some** phones send papers to Paperless: a photo of one or more pages, a file, or the Android "Share" menu once the page is installed. Off by default.

1. In Paperless, create a separate user who may **only** add documents and see their own tasks, then its API token.
2. Give that token in `HEARTHOLD_PAPERLESS_DEPOSIT_TOKEN` (or `HEARTHOLD_PAPERLESS_DEPOSIT_TOKEN_FILE`). Hearthold refuses to start if it is the same as the reading or the triage token.
3. Pair the phone with `--deposit`: `hearthold home pair --household --deposit --config …`. A phone already paired does not gain this right: pair it again.

- **The AI stays read-only**: no MCP tool receives this token or can add a paper.
- **A clean scan**: the sheet you photograph is found, made straight, set to A4 and whitened, shadows included. You see the page before you keep it, in colour, in black and white or as a photo, and you can move the four corners with a finger. All of it happens on the phone. A white sheet on a light table is not found: place the corners then, or lay it on something dark.
- PDF, JPEG, PNG, WebP and TIFF, 30 MB at most, 60 per hour and per phone. Hearthold keeps no copy on its disk.
- Nothing leaves from "Share" until you press "Send".
- In Paperless, a paper added through the API belongs to the account that sends it, so the reading account does not see it. Create a Paperless workflow (trigger: consumption started) that removes this owner. **A paper without an owner is visible to every Paperless account that may view documents**, until you give it one.

## Reading your papers

`"papers": true` adds the "Papers" page: the latest ones, a search, the first page and the file. The box sets it by itself. Elsewhere it is off by default.

- **Same rules as for the AI**: a paper your [privacy rules](confidentialite.en.md) keep back does not show here, the page only says how many it hides. To read it, open Paperless.
- A scan with no readable text and no known type, or a text too long to be judged whole, keeps its title but does not open its file.
- A member sees only the papers that are theirs.
- The file goes through the box without being copied there. Opened or saved on the phone, it follows the settings of the phone.

## Watch: is the house well kept?

On the phones of the whole household, the "Watch" page says what there is to do, or that all is well: the state of the box, and the devices not opened for 60 days. "Cut its access" closes the house to a lost or unknown device, at once, in two taps. The phone of a single member does not have this page.

It also counts, over 7 days, the papers shown to an AI and those kept from it, says where the AI of the app runs and lists the connected devices. It reads the audit log (`audit.file`): without a log, it says so instead of showing zero. No title and no question appear there.

## Asking the house a question (assistant)

`"assistant": true` adds a field, "Ask the house a question". It is off by default, and Hearthold imposes no model:

```json
"llm": { "url": "http://ollama:11434/v1", "model": "the-model-you-chose", "at_home": true },
"home": { "enabled": true, "assistant": true, "assistant_tokens_per_day": 150000 }
```

The key, if any, goes in `HEARTHOLD_LLM_KEY`. The model must be able to call tools.

- **What goes to the model**: the question, and what the tools found, after the [privacy rules](confidentialite.en.md) and the narrowing by member. Confidential papers do not go; bank account and long numbers are masked, even when typed in the question.
- **`at_home: true`** shows "nothing leaves the house". Set it only when the model really runs at home: a local gateway may pass everything on to an outside service, and Hearthold cannot know.
- **Outside service**: read its terms (training on your data, retention, country) before choosing it.
- **Read-only**: the assistant has no tool that writes, even when another AI may add reminders. It sees the budget only with `"budget": true`, on phones of the household. With `"budget": "screen"`, the page shows and the assistant knows nothing of it: that is the setting of the box. In both cases, only a phone connected after it was set shows the budget (connect the others again). This setting is about the application only: an AI connected through MCP follows the privacy rules for finances.
- **No surprise bill**: the limit of the day covers the whole household and survives a restart. On top of it, 30 questions an hour for each phone.
- Under each answer: the papers shown to the AI. The conversation is kept neither on the phone nor on the box; the audit log records the tools called, with their search words.
- An AI can be wrong: open the paper before paying or signing.

### Explain a letter

With the assistant and the papers on (`"papers": true`), a paper opened on the phone has an "Explain this letter" button: who writes and why, what you are asked to do, before when. Nothing is sent before you tap it.

- **Same rules as for questions**: a confidential paper is not shown to the AI, long numbers are masked, the daily limit is shared.
- **Checked against the paper**: a number or a date that the letter does not contain is not shown. A link, a phone number, an e-mail address or a bank account never is, even when the letter has it: that is what a fraud would have you follow. When a part is held back, the screen says so.
- **Signs of a fraud**: a code or a password asked for, a gift card to buy, a "safe account", a courier who comes for the card, an address made to look like a public service or the French post, a relative with a "new number" who wants money. The screen then warns, and lists nothing the paper asks for. A new bank account to pay to is told apart. **Without a warning, a paper may still be false**: these signs are few, so that a true letter is not accused.
- This check does not see everything, for example a false sentence without any number.
- The AI can still be wrong: check on the paper before paying or replying. It never says that a letter is genuine.

## The photos

`"photos": true` shows those of Immich: "3 years ago" on the first screen, then a page by month, with a full screen. The box sets it by itself when Immich is installed. Elsewhere, it needs `immich` in the configuration and an Immich key **of its own**, with the permissions `asset.read` and `asset.view`, in `HEARTHOLD_IMMICH_VIEW_KEY`.

- Only phones connected for the **whole household**, never the one of a single member. The command that connects a phone says so; a phone connected before does not see them until it is connected again.
- They are the photos of the Immich account of the key, without the archive, the bin and the locked folder.
- The AI has no access to them: it keeps its own key, which opens no image.
- Images reduced by Immich, never the original; no place, no name of a person, no file name. A video only shows its image.
- Nothing is kept on the phone: once removed, it sees nothing more.

## Being told on the phone (notifications)

`"notifications": true` adds "Turn on for this device" to the House tab. Each phone chooses for itself, and can turn them off at any time:

```json
"home": { "enabled": true, "notifications": true, "notifications_at": "08:00", "timezone": "Europe/Paris" }
```

- One message about deadlines a day at most: those that reach their reminder date, each told once before and once on the day. A member only receives what their screen shows.
- **The content is encrypted for that phone** (Web Push standard). The service of the browser (Google, Apple, Mozilla or Microsoft) carries it without being able to read it. It knows the time, the approximate size and the Internet address of the home.
- No account and no server of the project: the box sends directly.
- The title of a paper shows on the phone, even locked, depending on its settings. A confidential paper is told without its title.
- It needs the HTTPS address and, on a box without a domain name, its certificate on the phone. On iPhone (iOS 16.4 or later), first add the page to the home screen. **Tried on Android with Chrome; not yet on a real iPhone.**
- A device that is removed receives nothing more.
- `hearthold home alert` sends the text on its standard input to the phones of the household (never to those of a member): a script can report a fault that way. These messages come on top of the daily one. If Hearthold itself is stopped, nothing goes out this way.

## Moving in: bringing calendars and contacts

`"moving": true` adds "Moving in" to the House tab of phones connected for the whole household. Off by default. On the box: `sudo box import on` ([quitter.en.md](quitter.en.md)). Without the box, it takes a CalDAV account of its own, `caldav.import_username` (`hearthold-import` by default), with its password in `HEARTHOLD_CALDAV_IMPORT_PASSWORD` (or `_FILE`): it must be able to write only in the `import-…` collections of the household. The AI is never given this account.

## What is protected

- Same [privacy rules](confidentialite.en.md) as for the AI, same separation between [members](membres.en.md).
- Each phone has its own key, which opens this page only. Hearthold keeps a fingerprint of it, not the key. A phone that has not opened the page for 180 days is forgotten, even if it still receives notifications.
- The data is not stored on the phone, except the notifications shown, until you clear them. When the box cannot be reached, the page says so and shows nothing old.
- **After restoring a backup** without the box, a phone removed since could come back: empty `state_dir`, then pair the phones again.
