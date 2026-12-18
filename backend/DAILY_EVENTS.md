# Daily event scheduler (cards 13 and 14)

## Rules

- One persisted random event per UK calendar day, with the default opening
  window 09:00 inclusive to 21:00 exclusive, Europe/London (GMT/BST).
- The default on-time deadline is exactly 120 seconds after opening.
- An event is active from opening through its deadline, inclusive. The next
  millisecond is late. Posting to the most recent event is allowed until the next
  event opens, when the previous event closes. `POST /posts` is rejected with
  403 until an event has opened. Each post is linked to the current event with
  a server-time `isLate` flag, and a second post to the same event gets 409.
- The future random opening time and the exact time the previous event closes
  are internal only. Do not expose either through another public endpoint.
- The backend initializes the unique date index, schedules today/tomorrow on
  startup, then checks every ten minutes. Restarts preserve existing records
  and opening times. If today has no record and the window has already passed
  (e.g. a whole-day outage), the existing policy skips that day and schedules
  tomorrow; it does not manufacture an out-of-window event.

## Public API

`GET /events/current` (Bearer token)

Example response when an event has opened:

```json
{
  "state": "active",
  "event": {
    "_id": "507f1f77bcf86cd799439011",
    "ukDate": "2026-12-18",
    "opensAt": "2026-12-18T14:34:00.000Z",
    "deadlineAt": "2026-12-18T14:36:00.000Z"
  },
  "postingStatus": "not_posted",
  "serverTime": "2026-12-18T14:34:10.000Z",
  "token": "JWT"
}
```

The event document may also contain Mongoose metadata such as timestamps.
State is one of:

- `waiting`: no previous event has opened; `event` is null.
- `active`: the latest opened event is still within its on-time window.
- `late`: the latest event is past its deadline but has not yet been replaced
  by the next opened event.

A previous late event remains current overnight until the next event actually
opens, not until local midnight. The current event ID changes at rollover;
the Swift UI should refresh when it changes. The `nextOpensAt` and `closesAt`
fields are no longer in the public response because they reveal the surprise.

Use serverTime and event.deadlineAt to display the live on-time countdown,
and refresh with server time on launch/foreground and periodically while the
app is open. Do not predict the next event from its date; background
notifications are a separate APNs feature. Token refresh preserves the JWT
token version.

`postingStatus` is the user's own status for the current event:

- `not_posted`: no post for the current event (or no event yet).
- `on_time`: the user's post for the current event was at or before the deadline.
- `late`: the user's post for the current event was after the deadline.

Unlocked-feed rules are a separate integration in card 21.

## Development configuration

After applying the patch use `npm ci` (Luxon is now a runtime dependency).

| Environment variable | Default | Meaning |
| --- | --- | --- |
| EVENT_WINDOW_START_HOUR | 9 | Inclusive UK clock hour |
| EVENT_WINDOW_END_HOUR | 21 | Exclusive UK clock hour |
| EVENT_DEADLINE_SECONDS | 120 | On-time window in seconds |
| NODE_ENV | unset | Explicit development/test required for manual trigger |
| DEV_SECRET | unset | Secret required for manual trigger |

Window settings must be integer hours with 0 <= start < end <= 23. Deadline
must be a whole number of seconds between 1 and 86400. Invalid settings fail
fast on server startup. Leave both window and deadline at defaults for Lately.
If an existing .env overrides the deadline to 300, remove or change that override.
Existing persisted events retain their original deadline (do not silently change
historical records). In an isolated development DB, the manual trigger below
can reset the current day's event to the new two-minute deadline. For already
scheduled shared events, coordinate any deadline correction with the team.

`POST /events/dev/trigger` requires a valid Bearer token and `x-dev-secret`
matching the configured DEV_SECRET. Enabled only for NODE_ENV=development
or NODE_ENV=test. Production, unset and other environments return 404 for
authenticated requests. Missing/incorrect/unconfigured secret also returns 404.
Missing or revoked JWTs return 401 via the existing authentication middleware.

The trigger intentionally opens today's event immediately (even outside the
normal window), updating its deadline without changing its event ID. Use only
with isolated development data; triggering again may change an existing event.
Never bundle the secret in Swift or commit it. Do not enable the trigger on
production.

Successful trigger returns `{ event, serverTime, token }`. Fetch
`GET /events/current` to obtain the new state. Unexpected event-controller
errors return 500 with a `message` field.

## Tests

Run `npm test` from backend with the local test MongoDB active. Scheduler
tests pin default window/deadline values and use a temporary test secret.
