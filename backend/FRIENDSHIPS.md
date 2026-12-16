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

## Follow-up: cards 11 and 12

The obsolete `/users/:id/follow` POST and DELETE routes have been removed. New
request endpoints are not implemented in card 10. Create records using
`Friendship.create({ requester, recipient })`, after checking both users exist;
never accept participant IDs or `pairKey` from arbitrary request-body updates.
Do not use bulk inserts or upserts that bypass the model's validation. Map
MongoDB duplicate-key error 11000 to 409. Accept with an atomic update matching
`_id`, `recipient: req.user_id` and `status: "pending"`, setting only status to
`accepted` (with `runValidators: true`). Rejection, cancellation and removal
need their own actor-authorisation checks. The unique index is awaited at startup.
