import { describe, expect, test } from 'bun:test'

import { ownerAvatarUrlOf, projectInitialOf, projectPictureUrlOf } from '../project-avatar'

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

describe('projectPictureUrlOf', () => {
  const photoUrl = 'https://photos.test/atlas.webp'

  test('prefers the custom photo over the avatar of the repository owner', () => {
    expect(projectPictureUrlOf({ photoUrl, repo: 'dennisofficial/atlas', pixels: 80 })).toBe(
      photoUrl,
    )
  })

  test('shows the custom photo of a project without a repository', () => {
    expect(projectPictureUrlOf({ photoUrl, repo: null, pixels: 80 })).toBe(photoUrl)
  })

  test.each([null, undefined])('falls back to the owner avatar when the photo is %p', (missing) => {
    expect(
      projectPictureUrlOf({ photoUrl: missing, repo: 'dennisofficial/atlas', pixels: 80 }),
    ).toBe('https://github.com/dennisofficial.png?size=80')
  })

  test('has no picture without a photo or a repository', () => {
    expect(projectPictureUrlOf({ photoUrl: null, repo: null, pixels: 80 })).toBeNull()
  })
})

describe('projectInitialOf', () => {
  test('is the first letter of the name in upper case', () => {
    expect(projectInitialOf(' atlas')).toBe('A')
  })
})
