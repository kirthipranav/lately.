# Mutual friendships (card 10)

Each unordered pair of users has at most one Friendship document. `requester`
and `recipient` preserve the request direction; `status` is `pending` (default)
or `accepted`. The derived `pairKey` is internal and uniquely indexed. A self
request fails validation; a concurrent or reversed duplicate fails with MongoDB
error 11000. Existing one-way follows are deliberately not migrated to friendships:
a follow is not evidence of mutual consent. Old collections and counters are not
physically deleted by this change.

## Profile response

`GET /users/:username` (Bearer token) retains its existing response envelope.
Within `user`, `friendCount` replaces follower/following counters and counts only
accepted friendships. `friendshipStatus` replaces `followedByMe`:

- `self`: viewer is the profile owner
- `none`: no relationship
- `pending_sent`: viewer requested the friendship
- `pending_received`: profile owner requested the friendship
- `accepted`: both are friends

`PATCH /users/me` is unchanged; fetch the profile for the latest friendship data.

## Shared backend helpers

`lib/friendships.js` exports `getAcceptedFriendIds(userId)` (ObjectIds, either
side of accepted relationships), `countAcceptedFriends(userId)` and
`getFriendshipStatus(viewerId, otherId)`. Card 09 can reuse the status convention;
card 20 can use the IDs to filter the feed. Pending relationships grant no access.

## Friend request and friends list API (cards 11 and 12)

All endpoints require `Authorization: Bearer <token>`. JSON bodies use
`Content-Type: application/json`. The requester is always taken from the
verified token; clients cannot choose a requester or supply a pair key.

| Method | Path | Body | Success |
| --- | --- | --- | --- |
| POST | `/friendships/requests` | `{ "recipientId": "<user _id>" }` | 201, `{ friendship, token }` |
| GET | `/friendships/requests` | none | 200, `{ incoming, outgoing, token }` |
| PATCH | `/friendships/requests/:friendshipId/accept` | none | 200, `{ friendshipId, friendshipStatus, token }` |
| DELETE | `/friendships/requests/:friendshipId/reject` | none | 200, `{ friendshipId, friendshipStatus, token }` |
| DELETE | `/friendships/requests/:friendshipId/cancel` | none | 200, `{ friendshipId, friendshipStatus, token }` |
| GET | `/friendships` | none | 200, `{ friends, friendCount, token }` |
| DELETE | `/friendships/:friendshipId` | none | 200, `{ friendshipId, friendshipStatus, token }` |

Each entry in `incoming`, `outgoing`, `friends`, or the POST response's
`friendship` is shaped like this (IDs are illustrative):

```json
{
  "friendshipId": "507f1f77bcf86cd799439011",
  "user": {
    "_id": "507f1f77bcf86cd799439012",
    "username": "alice",
    "displayName": "Alice",
    "avatarUrl": "/assets/default-avatar.png"
  },
  "friendshipStatus": "pending_received",
  "createdAt": "2026-12-16T12:00:00.000Z",
  "updatedAt": "2026-12-16T12:00:00.000Z"
}
```

`user` is the other participant, relative to the logged-in user. `displayName`
may be absent, and `avatarUrl` always has a fallback. Prepend the API base URL
for relative avatar paths. No email, password, obsolete emoji avatar or pair key
is returned. Empty lists are arrays. Pending requests never count as friends.
The friends list skips relationships whose referenced users no longer exist;
there is currently no user deletion endpoint. The list and count reflect its
returned entries; profile counts assume valid existing participants.

Use the **user ID** from search or profile to send a request. Use the returned
**friendship ID** from the pending list or friends list for later actions. Do not
substitute one ID for the other. Accept returns `accepted`; reject, cancel and
remove return `none`. Refresh lists and relevant profiles after a mutation.
Only the recipient may accept/reject; only the requester may cancel; either
participant may remove an accepted friendship. Rejection, cancellation and
removal delete the record, allowing a new request in the future. No friend
request is accepted automatically by sending a reverse request.

Errors use `{ "message": "..." }`: 400 for malformed IDs or self requests;
401 for missing/invalid authentication or a nonexistent logged-in user;
404 for missing target users, wrong relationship state, or unauthorized
relationship actions (without revealing private relationship existence);
409 for duplicate/reverse requests; 500 for unexpected failures. The unique
pair index and conditional atomic updates/deletes prevent concurrent requests
from creating duplicates or accepting a cancelled request.

## Remaining integrations

User search can use the existing `getFriendshipStatus` helper. Cards 18, 20 and
21 must check current accepted relationships before returning private posts or
images; removal immediately changes `getAcceptedFriendIds` and friendship status,
but it cannot secure endpoints that do not yet use those checks. Swift should
refresh the feed and clear inaccessible cached images after friendship changes.
The existing public `/uploads` endpoint is not made private by this change.
No Swift code is included in this backend patch.

Run `npm test -- tests/controllers/friendshipRequests.test.js` from `backend`,
then `npm test` against the local test database.
