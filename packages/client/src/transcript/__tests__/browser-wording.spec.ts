import { describe, expect, it } from 'bun:test'

import { wordingOf } from '../browser-wording'

describe('browser action wording', () => {
  it('names each new action in every state', () => {
    expect(wordingOf({ action: 'back' })).toEqual({
      done: 'Went back',
      under: 'Going back',
      failed: 'Could not go back',
    })
    expect(wordingOf({ action: 'reload' }).done).toBe('Reloaded the page')
    expect(wordingOf({ action: 'close' }).done).toBe('Closed the tab')
    expect(wordingOf({ action: 'eval' }).done).toBe('Ran a script')
    expect(wordingOf({ action: 'console' }).done).toBe('Read the console')
    expect(wordingOf({ action: 'network' }).done).toBe('Read the network requests')
    expect(wordingOf({ action: 'read' }).done).toBe('Read the text')
    expect(wordingOf({ action: 'dialog' }).done).toBe('Answered a dialog')
    expect(wordingOf({ action: 'drag' }).done).toBe('Dragged')
  })

  it('names the sign-in actions in every state', () => {
    expect(wordingOf({ action: 'copySignIns', sites: ['stripe.com'] })).toEqual({
      done: 'Copied sign-ins',
      under: 'Copying sign-ins',
      failed: 'Could not copy sign-ins',
    })
    expect(wordingOf({ action: 'applySignIns', path: 'signins.json' })).toEqual({
      done: 'Applied sign-ins',
      under: 'Applying sign-ins',
      failed: 'Could not apply sign-ins',
    })
  })

  it('says what a wait waited for', () => {
    expect(wordingOf({ action: 'wait', text: 'Done' }).done).toBe('Waited for text')
    expect(wordingOf({ action: 'wait', ref: 'e3' }).done).toBe('Waited for an element to leave')
    expect(wordingOf({ action: 'wait', urlIncludes: '/done' }).done).toBe('Waited for the URL')
    expect(wordingOf({ action: 'wait', networkIdle: true }).done).toBe('Waited for the network')
    expect(wordingOf({ action: 'wait', role: 'dialog', name: 'Saving', gone: true }).done).toBe(
      'Waited for an element to leave',
    )
    expect(wordingOf({ action: 'wait' }).done).toBe('Waited')
    expect(wordingOf({ action: 'wait', text: 'Done' }).failed).toBe('The wait for text failed')
  })

  it('says a failed batch stopped partway, not that none of it ran', () => {
    const steps = [{ action: 'click' }, { action: 'wait' }]
    expect(wordingOf({ action: 'batch', steps }).failed).toBe('Stopped partway through 2 steps')
  })

  it('names uploaded files by base name only', () => {
    expect(wordingOf({ action: 'upload', paths: ['/home/atlas/report.pdf'] }).done).toBe(
      'Uploaded report.pdf',
    )
    expect(wordingOf({ action: 'upload', paths: ['report.pdf', 'photo.png'] }).done).toBe(
      'Uploaded report.pdf, photo.png',
    )
    expect(wordingOf({ action: 'upload', paths: ['a.pdf', 'b.pdf', 'c.pdf'] }).done).toBe(
      'Uploaded a.pdf and 2 more',
    )
    expect(wordingOf({ action: 'upload' }).done).toBe('Uploaded a file')
  })

  it('counts the steps of a batch', () => {
    expect(wordingOf({ action: 'batch', steps: [{ action: 'click' }] }).done).toBe('Ran 1 step')
    expect(wordingOf({ action: 'batch', steps: [{}, {}, {}, {}, {}] }).done).toBe('Ran 5 steps')
  })

  it('never shows typed values, scripts or page text', () => {
    expect(wordingOf({ action: 'fill', text: 'hunter2' }).done).toBe('Filled a field')
    expect(wordingOf({ action: 'type', text: 'hunter2' }).done).toBe('Typed')
    expect(wordingOf({ action: 'eval', script: 'document.cookie' }).done).toBe('Ran a script')
    expect(wordingOf({ action: 'select', text: 'Canada' }).done).toBe('Chose an option')
  })
})
