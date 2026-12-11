import { expect, test } from 'claude-code/testing'
import type { Engine, On } from 'claude-code/testing'

import { answerWeight, digitOf } from './register'

const SUGGESTIONS = [
  { label: 'run the tests', prompt: 'run the tests you just wrote' },
  { label: 'commit', prompt: 'commit this' },
  { label: 'same for settings', prompt: 'do the same for the settings page' },
]

test('number-row, number-pad and full-width digits all count', () => {
  expect(digitOf('1')).toBe('1')
  expect(digitOf('３')).toBe('3')
  expect(digitOf('０')).toBe('0')
  expect(digitOf('', 'numpad2')).toBe('2')
  expect(digitOf('', 'kp_1')).toBe('1')
  expect(digitOf('', 'Numpad0')).toBe('0')
  expect(digitOf('4')).toBe(null)
  expect(digitOf('ㄅ', '1')).toBe(null)
  expect(digitOf('', 'end')).toBe(null)
  expect(digitOf('12')).toBe(null)
})

// What reached the prompt box's suggestion slot, beneath the plugin.
let suggested: string[] = []

// Beneath the plugin: a fork that answers the three suggestions, and a prompt
// box that records what was filled or suggested.
function engine(on: On, suggestions: readonly unknown[] = SUGGESTIONS, fork?: () => unknown) {
  const filled: string[] = []
  suggested = []
  on('turn.complete', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('command.list', () => ({ value: [] }))
  on('model.fork', (fork ?? (() => ({
    value: { isAnswered: true, text: JSON.stringify(suggestions), usage: {} },
  }))) as never)
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true }
  })
  on('prompt.suggest', (_, e) => {
    suggested.push(e.text)
    return { isShown: true }
  })
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  on('prompt.edit', (_, e) => {
    const text = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)
    return { text, cursor: e.start + e.inputText.length }
  })
  return filled
}

async function offer($: Engine, answer = 'x'.repeat(200), agentId?: string): Promise<void> {
  await $.turn.complete({
    reason: 'answer',
    answer,
    ...(agentId === undefined ? {} : { agentId }),
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
  })
  for (let i = 0; i < 100; i++) await Promise.resolve()
}

function edit(text: string, inputText: string, key?: string, at = text.length) {
  return {
    origin: { kind: 'composer' as const },
    ...(key === undefined ? {} : { key: { key } }),
    text,
    cursor: at,
    start: at,
    end: at,
    inputText,
  }
}

const BAND = {
  plugin: 'next-steps-desktop',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, columns: 120 } as never,
} as const

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: one compact row, digits preview and swap`, async ($, on) => {
    engine(on)
    await offer($)

    const ui = await $.ui.mount({
      plugin: 'next-steps-desktop',
      surface,
      component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, columns: 120 } as never,
    })
    expect(await ui.find({ key: 's0' })).toBeDefined()
    expect(await ui.find({ key: 'dismiss' })).toBeDefined()

    // 1 in the empty box previews the first suggestion; the band stays.
    const one = await $.prompt.edit(edit('', '1'))
    expect(one.text).toBe('run the tests you just wrote')
    expect(await ui.find({ key: 's1' })).toBeDefined()

    // 2 on the untouched preview swaps it (number-pad key name, no text).
    const two = await $.prompt.edit(edit(one.text, '', 'numpad2'))
    expect(two.text).toBe('commit this')

    // Full-width ３ from an IME swaps again.
    const three = await $.prompt.edit(edit(two.text, '３'))
    expect(three.text).toBe('do the same for the settings page')

    // A digit typed inside the preview, not at its end, types as usual.
    const inside = await $.prompt.edit(edit(three.text, '1', undefined, 2))
    expect(inside.text).toBe('do1 the same for the settings page')

    // That was the person's own edit: the band steps aside, digits type.
    expect(await ui.find({ key: 's0' })).toBeUndefined()
    const digit = await $.prompt.edit(edit(inside.text, '1'))
    expect(digit.text).toBe('do1 the same for the settings page1')
    await ui.unmount()
  })

  test(`${surface}: 0 on an empty box dismisses, typing your own prompt hides the band`, async ($, on) => {
    engine(on)
    await offer($)
    const ui = await $.ui.mount({ ...BAND, surface })
    const own = await $.prompt.edit(edit('', 'f'))
    expect(own.text).toBe('f')
    expect(await ui.find({ key: 's0' })).toBeUndefined()
    await ui.unmount()

    await offer($)
    const again = await $.ui.mount({ ...BAND, surface })
    const zero = await $.prompt.edit(edit('', '0'))
    expect(zero.text).toBe('')
    expect(await again.find({ key: 's0' })).toBeUndefined()
    await again.unmount()
  })
}

test('the dismiss button takes an untouched preview with it, as 0 does', async ($, on) => {
  const filled = engine(on)
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 's1' })
  await ui.press({ key: 'dismiss' })
  expect(filled).toEqual(['commit this', ''])
  expect(await ui.find({ key: 's0' })).toBeUndefined()
  await ui.unmount()
})

test('the dismiss button leaves an empty box alone', async ($, on) => {
  const filled = engine(on)
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'dismiss' })
  expect(filled).toEqual([])
  await ui.unmount()
})

test('two suggestions with the same prompt are offered once', async ($, on) => {
  engine(on, [SUGGESTIONS[0], { label: 'again', prompt: SUGGESTIONS[0]!.prompt }, SUGGESTIONS[1]])
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's1' })).toBeDefined()
  expect(await ui.find({ key: 's2' })).toBeUndefined()
  await ui.unmount()
})

test('a recalled history entry that is a digit is left alone', async ($, on) => {
  const filled = engine(on)
  on('prompt.change', (_, e) => ({ text: e.text }) as never)
  await offer($)
  await $.prompt.change({ text: '2', origin: { kind: 'history' } } as never)
  expect(filled).toEqual([])
})

test('pressing a button previews, then another swaps', async ($, on) => {
  const filled = engine(on)
  await offer($)
  const ui = await $.ui.mount({
    plugin: 'next-steps-desktop',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, columns: 120 } as never,
  })
  await ui.press({ key: 's1' })
  await ui.press({ key: 's0' })
  expect(filled).toEqual(['commit this', 'run the tests you just wrote'])
  expect(await ui.find({ key: 's2' })).toBeDefined()
  await ui.unmount()
})

test('a surface that syncs its whole box: a digit after the preview swaps it', async ($, on) => {
  const filled = engine(on)
  on('prompt.change', (_, e) => ({ text: e.text }) as never)
  await offer($)
  await $.prompt.change({ text: '1', origin: { kind: 'engine' } } as never)
  await $.prompt.change({ text: 'run the tests you just wrote', origin: { kind: 'plugin' } } as never)
  await $.prompt.change({ text: 'run the tests you just wrote２', origin: { kind: 'engine' } } as never)
  expect(filled).toEqual(['run the tests you just wrote', 'commit this'])
})

test('a Chinese answer weighs three per character', () => {
  expect(answerWeight('完成了，測試全部通過')).toBe(28)
  expect(answerWeight('  ok  ')).toBe(2)
})

test('a short Chinese answer full of substance still gets suggestions', async ($, on) => {
  engine(on)
  await offer($, '改好了，新版已安裝到本機，要重開 Claude 才會生效，數字鍵也一併修正。')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeDefined()
  await ui.unmount()
})

test("a subagent's turn neither starts nor replaces the offer", async ($, on) => {
  engine(on)
  await offer($, 'x'.repeat(200), 'agent-1')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeUndefined()
  await ui.unmount()

  await offer($)
  await $.turn.start({ text: '', turnId: 'sub', agentId: 'agent-1' })
  await offer($, 'x'.repeat(200), 'agent-1')
  const shown = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await shown.find({ key: 's0' })).toBeDefined()
  await shown.unmount()
})

test('a subagent starting while the fork thinks does not drop the suggestions', async ($, on) => {
  engine(on, SUGGESTIONS, async () => {
    await $.turn.start({ text: '', turnId: 'sub', agentId: 'agent-1' })
    return { value: { isAnswered: true, text: JSON.stringify(SUGGESTIONS), usage: {} } }
  })
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeDefined()
  await ui.unmount()
})

test('prose with a bracket before the array still parses', async ($, on) => {
  engine(on, SUGGESTIONS, () => ({
    value: { isAnswered: true, text: `[Suggestions]\n\`\`\`json\n${JSON.stringify(SUGGESTIONS)}\n\`\`\``, usage: {} },
  }))
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's2' })).toBeDefined()
  await ui.unmount()
})

// The engine's own next-prompt guess (Prompt suggestions on) arrives while
// the fork is still thinking, as it does after a turn.
const NATIVE = 'show me the diff'

function nativeWhileThinking($: Engine, suggestions: readonly unknown[] = SUGGESTIONS) {
  return async () => {
    await $.prompt.suggest({ text: NATIVE, origin: { kind: 'suggestion' } } as never)
    return { value: { isAnswered: true, text: JSON.stringify(suggestions), usage: {} } }
  }
}

test("with Prompt suggestions on, the engine's guess is held and the band shows", async ($, on) => {
  engine(on, SUGGESTIONS, nativeWhileThinking($))
  await offer($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeDefined()
  expect(suggested).toEqual(['run the tests you just wrote'])
  await ui.unmount()
})

test("the engine's guess landing in the box does not send the band away", async ($, on) => {
  const filled = engine(on, SUGGESTIONS, nativeWhileThinking($))
  on('prompt.change', (_, e) => ({ text: e.text }) as never)
  await offer($)
  await $.prompt.change({ text: NATIVE, origin: { kind: 'engine' } } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeDefined()
  // A digit typed after it still picks, on a surface that syncs the box.
  await $.prompt.change({ text: `${NATIVE}3`, origin: { kind: 'engine' } } as never)
  expect(filled).toEqual(['do the same for the settings page'])
  await ui.unmount()
})

test("a digit typed after the engine's guess in the box picks", async ($, on) => {
  engine(on, SUGGESTIONS, nativeWhileThinking($))
  await offer($)
  const two = await $.prompt.edit(edit(NATIVE, '2'))
  expect(two.text).toBe('commit this')
})

test("with nothing of its own to offer, the engine's guess is proposed after all", async ($, on) => {
  engine(on, [], nativeWhileThinking($, []))
  await offer($)
  expect(suggested).toEqual([NATIVE])
})

test("with the band hidden, the engine's guess passes untouched", async ($, on) => {
  engine(on)
  await $.prompt.suggest({ text: NATIVE, origin: { kind: 'suggestion' } } as never)
  expect(suggested).toEqual([NATIVE])
})

const SURVEY = {
  ...BAND,
  props: { hasSurvey: true, isCollapsed: false, isWorking: false, maxRows: 20, columns: 120 } as never,
}

test('desktop: the session survey does not hide the band', async ($, on) => {
  engine(on)
  await offer($)
  const ui = await $.ui.mount({ ...SURVEY, surface: 'desktop' })
  expect(await ui.find({ key: 's0' })).toBeDefined()
  await ui.unmount()
})

test('terminal: the band waits while the survey takes the digits', async ($, on) => {
  engine(on)
  await offer($)
  const ui = await $.ui.mount({ ...SURVEY, surface: 'terminal' })
  expect(await ui.find({ key: 's0' })).toBeUndefined()
  await ui.unmount()
})
