import { describe, expect, test } from 'bun:test'

import {
  railCardTopOf,
  railCardWidthOf,
  railFitsInPane,
  railNearestIndexOf,
  railPositionAtYOf,
  railTickCentreTopOf,
  railTickHeightOf,
  railTickOpacityOf,
  railTickTopOf,
  railTickWidthOf,
} from '../transcript-rail-layout'

describe('railTickTopOf', () => {
  test('puts a mark at its share of the rail', () => {
    expect(railTickTopOf({ position: 0, railHeight: 884 })).toBe(0)
    expect(railTickTopOf({ position: 0.5, railHeight: 884 })).toBe(441)
    expect(railTickTopOf({ position: 1, railHeight: 884 })).toBe(882)
  })

  test('clamps a position outside zero to one', () => {
    expect(railTickTopOf({ position: -0.4, railHeight: 884 })).toBe(0)
    expect(railTickTopOf({ position: 1.4, railHeight: 884 })).toBe(882)
  })

  test('keeps a taller tick centred on its position', () => {
    expect(railTickCentreTopOf({ position: 0.5, railHeight: 884, height: 4 })).toBe(440)
    expect(railTickCentreTopOf({ position: 0.5, railHeight: 884, height: 2 })).toBe(441)
    expect(railTickCentreTopOf({ position: 0.5, railHeight: 884, height: 3 })).toBe(440.5)
  })
})

describe('railPositionAtYOf', () => {
  test('reads the pointer as a position on the rail', () => {
    expect(railPositionAtYOf({ offsetY: 441, railHeight: 884 })).toBe(0.5)
    expect(railPositionAtYOf({ offsetY: 0, railHeight: 884 })).toBe(0)
  })

  test('clamps a pointer that left the rail', () => {
    expect(railPositionAtYOf({ offsetY: -40, railHeight: 884 })).toBe(0)
    expect(railPositionAtYOf({ offsetY: 1000, railHeight: 884 })).toBe(1)
  })
})

describe('railNearestIndexOf', () => {
  const positions = [0, 0.25, 0.9]

  test('picks the mark nearest the pointer', () => {
    expect(railNearestIndexOf({ positions, offsetY: 0, railHeight: 884 })).toBe(0)
    expect(railNearestIndexOf({ positions, offsetY: 176, railHeight: 884 })).toBe(1)
    expect(railNearestIndexOf({ positions, offsetY: 800, railHeight: 884 })).toBe(2)
  })

  test('clamps a pointer past either end to the end mark', () => {
    expect(railNearestIndexOf({ positions, offsetY: -400, railHeight: 884 })).toBe(0)
    expect(railNearestIndexOf({ positions, offsetY: 4000, railHeight: 884 })).toBe(2)
  })

  test('reports nothing without marks', () => {
    expect(railNearestIndexOf({ positions: [], offsetY: 0, railHeight: 884 })).toBeUndefined()
  })
})

describe('railCardWidthOf', () => {
  test('caps the card at the user bubble width', () => {
    expect(railCardWidthOf({ paneWidth: 1440 })).toBe(512)
  })

  test('keeps the card inside the space left of the rail', () => {
    expect(railCardWidthOf({ paneWidth: 500 })).toBe(444)
    expect(railCardWidthOf({ paneWidth: 60 })).toBe(4)
  })
})

describe('railCardTopOf', () => {
  test('centres the card on the hovered tick', () => {
    expect(railCardTopOf({ tickTop: 400, cardHeight: 100, railHeight: 800 })).toBe(350)
  })

  test('pulls a card that would leave the top back into the pane', () => {
    expect(railCardTopOf({ tickTop: 0, cardHeight: 100, railHeight: 800 })).toBe(-8)
  })

  test('pulls a card that would leave the bottom back into the pane', () => {
    expect(railCardTopOf({ tickTop: 800, cardHeight: 288, railHeight: 800 })).toBe(512)
  })
})

describe('railFitsInPane', () => {
  test('shows the rail once the gutter beside the column holds the ticks', () => {
    expect(railFitsInPane({ paneWidth: 992 })).toBe(true)
    expect(railFitsInPane({ paneWidth: 1440 })).toBe(true)
  })

  test('hides the rail when the column leaves less than a tick-width gutter', () => {
    expect(railFitsInPane({ paneWidth: 991 })).toBe(false)
    expect(railFitsInPane({ paneWidth: 896 })).toBe(false)
    expect(railFitsInPane({ paneWidth: 800 })).toBe(false)
  })

  test('hides the rail before the pane is measured', () => {
    expect(railFitsInPane({ paneWidth: 0 })).toBe(false)
  })
})

describe('railTickWidthOf', () => {
  test('rests at one width for every tick', () => {
    expect(railTickWidthOf({ index: 0, hoveredIndex: null })).toBe(12)
    expect(railTickWidthOf({ index: 7, hoveredIndex: null })).toBe(12)
  })

  test('widens the hovered tick and its neighbour', () => {
    expect(railTickWidthOf({ index: 4, hoveredIndex: 4 })).toBe(18)
    expect(railTickWidthOf({ index: 3, hoveredIndex: 4 })).toBe(14)
    expect(railTickWidthOf({ index: 5, hoveredIndex: 4 })).toBe(14)
    expect(railTickWidthOf({ index: 2, hoveredIndex: 4 })).toBe(12)
    expect(railTickWidthOf({ index: 0, hoveredIndex: 4 })).toBe(12)
  })
})

describe('railTickHeightOf', () => {
  test('rests at one height for every tick', () => {
    expect(railTickHeightOf({ index: 0, hoveredIndex: null })).toBe(2)
  })

  test('lengthens the hovered tick and its neighbour', () => {
    expect(railTickHeightOf({ index: 4, hoveredIndex: 4 })).toBe(4)
    expect(railTickHeightOf({ index: 3, hoveredIndex: 4 })).toBe(3)
    expect(railTickHeightOf({ index: 2, hoveredIndex: 4 })).toBe(2)
  })
})

describe('railTickOpacityOf', () => {
  test('rests at the dim tick and reaches full brightness at the reader', () => {
    expect(railTickOpacityOf({ focus: 0 })).toBe(0.35)
    expect(railTickOpacityOf({ focus: 1 })).toBe(1)
  })

  test('fades linearly between rest and full', () => {
    expect(railTickOpacityOf({ focus: 0.5 })).toBeCloseTo(0.675, 5)
    expect(railTickOpacityOf({ focus: 0.25 })).toBeCloseTo(0.5125, 5)
  })

  test('clamps a focus outside zero to one', () => {
    expect(railTickOpacityOf({ focus: -0.4 })).toBe(0.35)
    expect(railTickOpacityOf({ focus: 1.4 })).toBe(1)
  })
})
