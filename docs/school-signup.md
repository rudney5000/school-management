# Opening a school: the sign-up request and the platform API

Anyone can ask to open a school from the public site. Nothing is created until the
platform's super-admin accepts the request. The super-admin does it in this frontend, at
`/{locale}/platform/signups`: signing in as `super_admin` lands there, and any other role is
sent back to its campus. The same routes can serve another interface; this page describes
them.

## The journey

1. **"Get started"** on the public site opens `/{locale}/register-school`: the school's
   name, then the school (place, levels, grading), then who asks. No password is asked.
2. The requester gets a **reference** (`EC-XXXXXX`) to quote on the phone.
3. The super-admin reviews the request, calls the school, then accepts or rejects it.
4. Accepting creates, all or nothing: the school, its first campus, the director's
   account and the grading scale.
5. The answer holds a **one-time access code** (7 days), handed to the director by phone
   or messaging. The director chooses a password on `/{locale}/reset-password` with their
   email or phone and that code, then signs in.

Nothing is sent by email or SMS: the application has no sender yet.

## Setting up

Create the super-admin once, with the database at hand. No route creates one.

```bash
pnpm --filter backend platform:create-admin     # development, reads backend/.env
node dist/scripts/create-platform-admin.js      # built backend, DATABASE_URL set
```

Add the address of the administration interface to `ALLOWED_ORIGINS` (comma-separated),
or the browser will block its calls.

## Routes

Sign in with `POST /api/auth/login` `{ "identifier": "...", "password": "..." }`, then send
`Authorization: Bearer <accessToken>`; renew with `POST /api/auth/refresh`
`{ "refreshToken": "..." }`. Answers are `{ "data": ... }`, errors
`{ "error": { "code": "...", "message": "..." } }`.

Every route below needs the `super_admin` role. They exist in the cloud only. The form also
uses two public ones: `POST /api/school-signups` and
`GET /api/school-signups/places?country=COG` (the place names of accepted requests).

| Route | What it does |
|---|---|
| `GET /api/school-signups?status=pending` | Requests, newest first (500 at most). `status`: `pending`, `accepted`, `rejected`, or none for all. |
| `GET /api/school-signups/count` | `{ "pending": 3 }`, for a badge. |
| `GET /api/school-signups/:id` | One request, with `checks`: `similarSchools`, `similarRequests`, `emailInUse`, `phoneInUse`. |
| `POST /api/school-signups/:id/accept` | Creates the school. Returns `schoolId`, `subSchoolId`, `identifier`, `code`, `expiresAt`. |
| `POST /api/school-signups/:id/reject` | `{ "reason": "..." }` (3 to 500 characters). Tell the requester yourself. |
| `POST /api/school-signups/:id/access-code` | A new code, while the director has not chosen a password. The previous one stops working. |

### Accepting

The body may be `{}`. Each field corrects or completes the request:

| Field | When |
|---|---|
| `district`, `commune`, `city`, `department` | To fix the spelling, or to name the department (the city's name otherwise). An existing place of the same name is reused, whatever its case; a new one is created otherwise. |
| `countryName`, `countryCode` (3 letters) | Required when the request says `countryCode: "OTHER"`. |
| `grading` (`percent` or `french`) | Required when the request says `gradingChoice: "other"`. |

The code is shown in this answer only: only a hash is kept.

Refusals: `409 CONFLICT` when the request is already decided, is for higher education, or
its email already has an account; `400 BAD_REQUEST` when the country or grading is missing.

### A request

`reference`, `status`, `establishmentType` (`school`, `higher`), `schoolName`,
`countryCode` (ISO 3166-1 alpha-3 or `OTHER`), `city`, `commune`, `district`, `address`, `phone`,
`email`, `studentCount`, `levels` (`preschool`, `primary`, `secondary`), `gradingChoice`
(`percent`, `french` for out of 20, `other`), `gradingOther`, `requesterFirstName`,
`requesterLastName`, `requesterRole` (`director`, `promoter`, `other`), `requesterPhone`,
`requesterEmail`, `locale`, `consentAt`, `createdAt`, `decidedAt`, `rejectionReason`,
`schoolId`, `subSchoolId`.

## Choices and limits

- **Places are suggestions.** The form offers the cities, communes and quarters of the African
  countries built so far (5 of 54) from OpenStreetMap (see `scripts/geo/README.md`) and accepts anything
  else: "Add …" writes a missing name. Coverage is uneven. The commune is kept with the
  school's address. A name a school added is suggested to the next ones once its request is
  accepted, spelled as accepted.
- **Phone numbers** are masked and checked for the chosen country, and sent in
  international form (`+242061112233`).

- **Higher education is not supported.** Its requests are recorded, to see who asks, and
  cannot be accepted.
- **Abuse.** A hidden field catches programs that fill every field; one waiting request per
  phone and per email; at most 200 waiting in all. There is no limit per IP address: behind
  the host's proxy visitors share one. A captcha can be added if needed. A flood of 200
  requests would block new ones until some are rejected.
- **One campus.** Others are added in the application.
- **A school email** another school already holds is left out of the new school.
- **The director** can set up students, teachers, classes, courses and periods. Timetables
  need an `admin` account, which the director can create.
- **Personal data** of requesters stays in `school_signup_requests`, rejected ones
  included: no purge is defined yet.
