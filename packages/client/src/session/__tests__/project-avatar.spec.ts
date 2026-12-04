import { describe, expect, test } from 'bun:test'

import { ownerAvatarUrlOf, projectInitialOf } from '../project-avatar'

describe('ownerAvatarUrlOf', () => {
  test('points at the GitHub avatar of the repository owner at the asked size', () => {
    expect(ownerAvatarUrlOf({ repo: 'dennisofficial/atlas', pixels: 80 })).toBe(
      'https://github.com/dennisofficial.png?size=80',
    )
  })

  test('has no avatar for a project without a repository', () => {
    expect(ownerAvatarUrlOf({ repo: null, pixels: 80 })).toBeNull()
  })

  test('has no avatar when the repository has no owner', () => {
    expect(ownerAvatarUrlOf({ repo: '/atlas', pixels: 80 })).toBeNull()
  })
})

describe('projectInitialOf', () => {
  test('is the first letter of the name in upper case', () => {
    expect(projectInitialOf(' atlas')).toBe('A')
  })
})
