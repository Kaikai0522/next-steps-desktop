# next-steps-desktop

A fork of [next-steps](https://github.com/anthropics/claude-plugins-community/tree/main/next-steps) by **Thariq Shihipar** (MIT). The `1` / `2` / `3` / `0` number keys also work in the **Claude desktop app**, the number pad and full-width IME digits included, and the suggestions take one compact row instead of five.

After each turn, it suggests up to three next prompts in one row above the input box.

```
next  1: run the tests   2: same for settings   3: /code-review high   0: ✕
```

Press `1`, `2` or `3` from an empty prompt box (or click one) to preview that prompt in the box as a draft. The row stays up, so while the draft is still that untouched preview, another digit typed at its end swaps it for the other suggestion: look at each before you choose. Edit it, then press Enter yourself. Once you type into the draft, or start a prompt of your own, the row steps aside and digits type as usual (a digit typed inside the preview, not at its end, is always just a digit). `0` or `✕` clears an untouched preview and dismisses. The top suggestion also shows as the box's dim ghost text, so Tab takes it.

The plugin never submits a prompt on its own.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install next-steps-desktop --marketplace Kaikai0522/next-steps-desktop
```

Answer `y` to add the marketplace, then pick a scope (user is the usual one).

From a shell:

```
claude plugin install next-steps-desktop --marketplace Kaikai0522/next-steps-desktop
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Kaikai0522/next-steps-desktop`, then **Add plugin**.

If you already have the original `next-steps` installed, uninstall it first so you don't get two suggestion bands:

```
claude plugin uninstall next-steps@claude-community
```

## What this fork changes

The original binds the number keys to the band's buttons (`hotkey`). In the terminal, a bare digit typed into an empty prompt box reaches those buttons. In the desktop app the prompt box is the app's own, so the digit never reaches them and only clicking works.

This fork adds two hooks in `hooks/register.tsx`:

- `prompt.edit`: while suggestions are shown and the prompt box is empty or holds an untouched preview, typing `1`/`2`/`3` puts that suggestion in the box instead of the digit, and `0` clears it and dismisses. Number-row digits, number-pad keys (by key name when the edit carries no text) and full-width `０`–`３` from a Chinese or Japanese IME all count.
- `prompt.change`: a fallback for surfaces that sync the whole box rather than send edits: when the box holds just a digit, or the preview with a digit typed after it, it is replaced with that suggestion (or cleared on `0`). A recalled history entry, an undo or another plugin's fill is never taken as a pick.
- The band is one row (`flexWrap`), with nothing drawn while the suggestions load, so the prompt box moves once at most.
- Only the main loop's turns count: a subagent's or teammate's `turn.start` / `turn.complete` (`agentId`) no longer throws away or replaces the suggestions, which made them go missing at times in the original.
- It gets along with Claude Code's own **Prompt suggestions** (on by default in the desktop app): while the band is loading or offering, the engine's own next-prompt guess (`prompt.suggest` from the suggestion service) is held back, so it neither takes the ghost-text slot nor lands in the box where the band read it as your own prompt and stepped aside. If the fork has nothing to offer, the held guess is proposed after all. If that guess does end up in the box, it counts as untouched: a digit typed after it still picks.
- In the desktop app the row shows while the app's own next-step box is open. The original marked `✕` as `role="dismiss"`, which the desktop app draws as its native close control, and a row holding one stayed hidden until that box was closed. Here `✕` is a plain button; `0` and a click do the same as before.
- In the desktop app the row no longer waits for the session survey ("How is Claude doing this session?") to be closed: the app draws that survey as its own card with buttons, so both show at once. The terminal's survey answers to bare `1`/`2`/`3` too, so there the row still waits until it is gone.
- The fork's reply is parsed from the first `[` that starts a JSON array, so a word or a code fence before it doesn't lose the offer. Why an offer was skipped goes to the debug log.

With no suggestions shown, or your own text in the box, digits type as usual. Everything else is the original plugin, unchanged.

## How it works

It is a function-hooks plugin (`hooks/register.tsx`):

- `turn.complete`: forks the session with `$.model.fork` to ask for likely next prompts. The fork shares the session's prompt cache, so it costs about one short reply.
- `$.command.list`: the session's skills and slash commands (plugin, user and MCP ones with their descriptions) go into the fork's question, so a suggestion can be `/skill arguments`. A suggestion that names a command the session does not have is dropped.
- `ui.render` on `AbovePrompt`: draws the suggestions as one row of buttons.
- A press calls `$.prompt.fill`; the top suggestion goes to `$.prompt.suggest`.
- `prompt.edit` / `prompt.change`: the number keys in the desktop app (this fork).
- `turn.start`: hides the suggestions.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `minAnswerChars` | `80` | Skip suggestions after answers shorter than this (a Chinese, Japanese or Korean character counts as three) |
| `suggestSkills` | `true` | Tell the suggester which skills and slash commands the session has |

## License

MIT. Original plugin © Thariq Shihipar; desktop number-key changes © Kaikai0522. See [LICENSE](LICENSE).
