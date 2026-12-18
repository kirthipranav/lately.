# Card 17 — Dual-image upload API

## Swift API contract

POST /posts (Authorization: Bearer <JWT>, Content-Type: multipart/form-data).

| Field | Type | Required |
| --- | --- | --- |
| frontImage | JPEG, PNG or WebP binary | Yes, exactly one |
| backImage | JPEG, PNG or WebP binary | Yes, exactly one |
| caption | Text (maximum 300 characters) | No |

The old content field can be supplied instead of caption for backward compatibility,
but not alongside it. Response text remains named content until card 19. Do not
encode photos as Base64. Set the multipart Content-Type boundary to match the
body constructed by the Swift API client.
Each input and processed image must be at most 5 MiB (10 MiB combined); use
compressed JPEGs on iPhone, at most 20 megapixels each. HEIC and animated images
are not accepted. Files are decoded, oriented and re-encoded by Sharp, which
strips original metadata. Client-supplied names are never used for storage.

Example (replace TOKEN with a dummy test user's token, and use real image files):

```bash
curl -i http://localhost:3000/posts \
  -H "Authorization: Bearer $TOKEN" \
  -F "frontImage=@front.jpg;type=image/jpeg" \
  -F "backImage=@back.jpg;type=image/jpeg" \
  -F "caption=My day"
```

201 response shape (example paths abbreviated):

```json
{
  "message": "Post created",
  "_id": "507f1f77bcf86cd799439011",
  "createdAt": "2026-12-17T10:00:00.000Z",
  "content": "My day",
  "author": {
    "_id": "507f1f77bcf86cd799439012",
    "username": "example",
    "avatarUrl": "/assets/default-avatar.png"
  },
  "frontImageUrl": "/posts/507f1f77bcf86cd799439011/images/11223344-1234-5678-9123-123456789abc.jpg",
  "backImageUrl": "/posts/507f1f77bcf86cd799439011/images/22334455-1234-5678-9123-123456789abc.jpg",
  "token": "<refreshed JWT>"
}
```

- 400: missing, duplicate, malformed, unsupported or oversize images/caption.
- 401: missing/invalid authentication or missing user.
- 500: unexpected storage/database failure.
- Errors have a message field.

Use the API base URL plus each returned image path, with Authorization: Bearer
<JWT>. The current route allows only the post owner to fetch the images, returns
404 for non-owner/missing images, and sets private, no-store caching.
GET /posts and profile posts continue returning post metadata; their full
friend/day/access gating belongs to cards 18, 20 and 21. Until those cards are
complete, do not expect friends' photos to load.

## Storage and deployment

- New post photos are in uploads/private-posts/, within the existing AWS
  /app/uploads volume. They survive container replacement when the existing
  mount is retained. No new volume or cloud service is needed.
- Remove any express.static mount exposing uploads: the new app.js serves
  only a single filename registered as a user's avatar. Old public image
  references for posts are not migrated. Existing avatars and placeholder
  images keep their URLs and multipart field image.
- Keep the existing Dockerfile and npm ci (including optional dependencies).
  Sharp is the one new runtime dependency and needs its platform-specific
  prebuilt binary. Test the Alpine Docker build before deploying.
- No daily-event/one-post restriction or streak changes in this PR. New
  /posts requests require both photos; legacy Mongo documents/fixtures can
  still have no photos until card 19 defines migration and schema rules.
  Existing poll code is left intact pending its removal.
- Normal failed validation, write or database-save paths clean up newly saved
  files. Filesystem and MongoDB cannot commit atomically; crash recovery and
  deletion of successful posts' files are later work (card 22).

## Tests

Use your local Docker MongoDB test database, never production. With the
existing .env.test pointing to your local test database:

```bash
npm ci
npm test
```

The storage tests exercise real Sharp decoding and file cleanup; route tests
with mocked database use real multipart parsing and file storage; the separate
postsImage.test.js uses a real MongoDB instance.
