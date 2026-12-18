# Post interactions — cards 23 and 24

## Scope and access

This backend PR adds text comments and one emoji reaction per user/post.
The existing JWT authentication and logout token-version checks apply to every route.
For now, only the post owner can see or interact with a post's comments and reactions.
This is a temporary restriction, not the final friends-feed experience.

Card 21 must update `lib/postInteractionAccess.js` to implement the accepted-friend,
current-event and feed-unlock rules, and apply the corresponding post/image access
rules. Both direct interaction endpoints and both post-list controllers already
use the shared interaction policy. Card 22 should remove Comment and Reaction
documents when deleting their post. Card 17's dual-image storage is separate.

All routes below are relative to the existing API base URL. Send
`Authorization: Bearer <token>` and use `Content-Type: application/json`
when sending a JSON body. Successful responses include a refreshed JWT in
`token`; save it using the existing session store.

## Comments

| Method and path | Request | Success response |
| --- | --- | --- |
| GET /posts/:postId/comments | No body | 200: `{ comments, commentCount, token }` |
| POST /posts/:postId/comments | `{ "content": "Nice photo!" }` | 201: `{ message, comment, commentCount, token }` |
| DELETE /posts/:postId/comments/:commentId | No body | 200: `{ message, commentId, commentCount, token }` |

Comments are trimmed, non-empty, at most 300 characters and ordered oldest
first. Comment author and post IDs are assigned server-side. Each comment has
`_id`, `content`, `post`, `author` (with `_id`, `username`, optional
`displayName` and `avatarUrl`), `createdAt` and `updatedAt`.
Only the comment author can delete it; even the post owner cannot delete
another person's comment. The comment must belong to the post in the URL.

## Reactions

| Method and path | Request | Success response |
| --- | --- | --- |
| GET /reactions/options | No body | 200: `{ emojis, token }` |
| GET /posts/:postId/reactions | No body | 200: `{ reactionCounts, viewerReaction, token }` |
| PUT /posts/:postId/reactions | `{ "emoji": "🔥" }` | 200: `{ message, reactionCounts, viewerReaction, token }` |
| DELETE /posts/:postId/reactions | No body | 200: `{ message, reactionCounts, viewerReaction, token }` |

Supported emoji: ❤️ 😂 😍 🔥 😮 👍 😭 💀 🥹 🙌 👀 🤩 🫶 👏 💯 (exact strings,
including the heart's variation selector). The response includes all 15 count
keys, even at zero.

Fetch `GET /reactions/options` once per signed-in session to obtain the ordered
emoji options for the SwiftUI picker. This authenticated endpoint is independent
of post access because it only returns the allowed emoji configuration.
Use the returned strings directly rather than hardcoding a separate allowlist.
Example response:

```json
{
  "emojis": ["❤️", "😂", "😍", "🔥", "😮", "👍", "😭", "💀", "🥹", "🙌", "👀", "🤩", "🫶", "👏", "💯"],
  "token": "JWT"
}
```

`viewerReaction` is either an emoji string or null. PUT creates, changes or
repeats the viewer's reaction, never adding a second one. DELETE removes the
viewer's reaction only; deleting an already absent reaction still succeeds.
To implement tap-to-toggle in Swift, use DELETE when the tapped emoji equals
`viewerReaction`, otherwise PUT.

Example successful PUT response (token shortened here):

```json
{
  "message": "Reaction saved",
  "reactionCounts": {
    "❤️": 0, "😂": 0, "😍": 0, "🔥": 1, "😮": 0,
    "👍": 0, "😭": 0, "💀": 0, "🥹": 0, "🙌": 0,
    "👀": 0, "🤩": 0, "🫶": 0, "👏": 0, "💯": 0
  },
  "viewerReaction": "🔥",
  "token": "JWT"
}
```

The Reaction collection has a unique compound index on post and user. The
backend waits for that index to initialize at startup. No new npm dependency or
environment variable is needed.

## Post-list response changes

Both GET /posts and GET /users/:username/posts include the following per post:

| Key | Type |
| --- | --- |
| canInteract | Boolean |
| comments | Array of comment objects |
| commentCount | Integer |
| reactionCounts | Dictionary of emoji strings to integers |
| viewerReaction | Emoji string or null |

For a locked post, `canInteract` is false, `comments` is an empty array,
`commentCount` is 0, all emoji counts in `reactionCounts` are 0,
and `viewerReaction` is null.

The Swift UI should hide or disable interaction controls when
`canInteract` is false. Counts for locked posts are placeholders
and do not expose actual interaction activity.

These fields do not themselves lock the rest of the post;
the final feed restrictions belong to card 21.

## Errors

- 400: invalid ID, comment content or reaction emoji.
- 401: missing, invalid or revoked token.
- 404: missing or inaccessible post; missing comment, wrong post or wrong comment author.
- 500: unexpected server/database error.

Errors return a JSON object with a `message` field (the existing general
application error handler may use `err` for non-feature-specific failures).

## Tests

From the backend directory with the local test database running,
`npm test` runs the existing tests plus the new database and mocked-route
tests. The new database tests check concurrent reaction requests, uniqueness,
comment validation/deletion, token versions, privacy and feed integration.
