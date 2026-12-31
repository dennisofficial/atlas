# @dltech/atlas-media

The contract for binary attachments: pictures and files that a session uploads and later reads
back. The package holds the `MediaStore` port, the Vercel Blob implementation, the
`ImageNormalizer` port with its sharp implementation, the project photo helpers, and fakes for
specs.

## Owns

- `MediaStore`: the port with a read delegation, presigned get and put URLs, a direct `put`,
  `head`, `read` and `delete`.
- `VercelMediaStore`: the Vercel Blob implementation.
- `listBlobsOlderThan`: the pathnames under a prefix that were uploaded before a cutoff.
- `validateMediaBytes`: the check that an upload is a supported image, matches its hash and fits an
  inline model call.
- `ImageNormalizer`: the port that turns an uploaded picture into a square photo.
- `SharpImageNormalizer`: the sharp implementation, on its own subpath.
- The project photo file name, pathname, public URL and `storeProjectPhoto`.
- `FakeMediaStore` and `FakeImageNormalizer`: in-memory doubles for a spec.

## Does not own

- The pathname of a blob, and the signing window. `@dltech/atlas-core` owns `mediaPathname`,
  `validUntilOf` and `windowStartOf`.
- The URL the model and the client see. The API's media signer owns it.
- Upload limits and retention. The API owns them.

## Entry points

| Import                        | Use it for                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `@dltech/atlas-media`         | `MediaStore`, `ReadDelegation`, `VercelMediaStore`, `listBlobsOlderThan`, `validateMediaBytes`, `ImageNormalizer`, the photos. |
| `@dltech/atlas-media/sharp`   | `SharpImageNormalizer`, `assertPhotoInput`. It loads the native sharp library, so only a server that resizes imports it.       |
| `@dltech/atlas-media/testing` | `FakeMediaStore` and `FakeImageNormalizer` for a spec.                                                                         |

## Capabilities

### Define a store

- `MediaStore`: the abstract class. A new backend extends it and implements all seven methods.
- `ReadDelegation`: `{ delegationToken, clientSigningToken, validUntil }`. It lets a client sign
  its own read URLs until `validUntil`.

### Use the Vercel Blob store

- `new VercelMediaStore({ token })`: creates the store. The token is a Blob read and write token.
- `issueReadDelegation({ validUntil })`: issues a get delegation.
- `presignGet({ delegation, pathname, validUntil, download })`: returns a read URL. `download: true`
  makes a browser save the blob instead of showing it.
- `presignPut({ pathname, maximumSizeInBytes, validUntil })`: returns an upload URL that refuses an
  overwrite.
- `put({ pathname, bytes, mediaType, signal })`: writes the bytes from the server. The pathname is
  content-addressed, so an overwrite is harmless. `signal` aborts an upload its caller stopped
  waiting for.
- `head({ pathname })`: returns `{ size }`, or `null` when the blob does not exist.
- `read({ pathname })`: returns the bytes, or `null`.
- `delete({ pathnames })`: deletes the blobs. An empty list does nothing.

### Validate an upload

- `validateMediaBytes({ hash, bytes })`: returns a `MediaValidation`. It checks the hash, the image
  type, the decode, the size and the inline delivery. A refusal carries a `reason`.
- `MediaValidation`: `{ ok: true; media: MediaRef }` or `{ ok: false; reason: string }`.
- `sha256Hex(bytes)`: the SHA-256 digest of the bytes as lowercase hex, the hash that the client
  sends.

### Normalise a photo

- `ImageNormalizer.squarePhoto({ bytes })`: returns `{ bytes, mediaType: 'image/webp' }`, a
  center-cropped square of `SQUARE_PHOTO_EDGE` (256) px. A refusal throws `ImageRejectedError` with
  the reason.
- `new SharpImageNormalizer()`: checks the input before it decodes: at most
  `MAX_PHOTO_INPUT_BYTES` (5 MiB), PNG, JPEG, GIF or WebP, each edge at most
  `MAX_PHOTO_INPUT_EDGE` (8000) px. It keeps the first frame of an animation and applies the EXIF
  orientation.
- `assertPhotoInput(bytes)`: the same pre-decode check on its own.

### Store a project photo

- `storeProjectPhoto({ store, normalizer, bytes })`: normalises the bytes, puts them at
  `project-photos/<sha256>.webp` and returns the file name `<sha256>.webp`.
- `projectPhotoFileOf(bytes)`, `projectPhotoPathnameOf(file)`: the content-addressed file name and
  its store pathname.
- `projectPhotoUrlOf({ publicUrl, file })`: the public URL, `<publicUrl>/v1/project-photos/<file>`.
- `PROJECT_PHOTO_FILE_PATTERN`: the only file names the public route serves.

### Sweep old blobs

- `listBlobsOlderThan({ token, prefix, before })`: returns the pathnames under `prefix` whose
  upload time is before `before`, across every page. It reads the whole listing, so it suits a
  scheduled sweep, not a request.

### Test against the fake store

- `new FakeMediaStore()`: creates an empty store with the same contract.
- `put({ pathname, bytes })`: writes a blob, as the port does, and seeds one.
- `blobs`, `contents`, `deleted`, `issued`: the recorded state.
- `presignGet` and `presignPut` return a `https://blob.fake/...` URL.
- `new FakeImageNormalizer()`: returns the input bytes behind a marker as webp. It records
  `received`, and setting `rejection` makes it throw `ImageRejectedError`.

## Usage

The API builds the real store in a provider, and a spec swaps in the fake.

```ts
import { FakeMediaStore } from '@dltech/atlas-media/testing'

const store = new FakeMediaStore()
await store.put({ pathname: 'media/usr-1/abc', bytes: new Uint8Array([1, 2, 3]) })
```

## Rules

- Extend `MediaStore` for a new backend. Do not add a second media port.
- Treat `head` and `read` as nullable. A deleted blob is not an error.
- Import `@dltech/atlas-media/testing` only in a spec or a test fixture.

## See also

- `apps/api/src/agent/media` for the signer that uses the store.
- `docs/decisions/0005-api-owns-oauth-tokens.md` for the credential rule of the API.
