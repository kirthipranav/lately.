# User search (card 09)

## Endpoint

`GET /users/search?username=ali`

Send `Authorization: Bearer <token>`. Username search is case-insensitive and
matches the beginning of the username, not its display name. Input must contain
1–30 letters, digits or underscores. Results exclude the signed-in user and
contain at most 10 users, ordered by username (then ID if usernames tie).
An empty result is `users: []`.

Example response (200):

```json
{
  "users": [
    {
      "_id": "507f1f77bcf86cd799439012",
      "username": "alice",
      "displayName": "Alice",
      "avatarUrl": "/assets/default-avatar.png",
      "friendshipStatus": "pending_received",
      "friendshipId": "507f1f77bcf86cd799439011"
    }
  ],
  "token": "JWT"
}
```

`displayName` may be absent. The avatar has a fallback; prepend the API base
URL for relative paths. The response contains no email, password, token version
field or internal pair key. The JWT retains the current token version; save
the refreshed token through the existing session store.

## Friendship actions

Same viewer-relative states as the profile endpoint:

- `none`: no relationship; `friendshipId` is null.
- `pending_sent`: logged-in user sent a request.
- `pending_received`: the other user sent a request.
- `accepted`: both users are friends.

Use `_id` (the user ID) when sending a new friend request, and
`friendshipId` for accept, reject, cancel or remove actions. No additional
profile lookup is needed. See FRIENDSHIPS.md for the exact endpoints.
Search never includes the logged-in user, so `self` is not returned.

## Errors

- 400: missing/empty username search, disallowed characters, more than 30
  characters or a non-string query value.
- 401: missing, invalid or revoked token or nonexistent authenticated user.
- 500: unexpected server/database error.

Swift can debounce text changes, skip requests for empty input, and clear
results when the input is cleared. Use the server's result fields rather than
inferring friendship status on the device.

No new dependencies or environment variables are needed.
