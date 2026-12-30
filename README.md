<div align="center">

<img src="frontend/src-tauri/app-icon.svg" alt="EcoLinga logo" width="120" />

# EcoLinga

**School management, built for Africa.**

One platform for administrators, teachers, parents and students — on the web, on Windows, macOS and Linux, and installable on a phone's home screen.

[![CI](https://github.com/rudney5000/school-management/actions/workflows/ci.yml/badge.svg)](https://github.com/rudney5000/school-management/actions/workflows/ci.yml)
[![Desktop release](https://github.com/rudney5000/school-management/actions/workflows/release-desktop.yml/badge.svg)](https://github.com/rudney5000/school-management/actions/workflows/release-desktop.yml)

[Features](#features) · [Screenshots](#screenshots) · [Download](#download-the-desktop-app) · [Getting started](#getting-started) · [Architecture](#architecture) · [Roadmap](#roadmap)

</div>

<p align="center">
  <img src="docs/screenshots/landing.webp" alt="EcoLinga landing page" width="900" />
</p>

## Why EcoLinga

Most school software assumes stable internet and card payments. Schools across Africa work differently: connections drop, families pay by Mobile Money, and one school group often runs several campuses. EcoLinga is designed around those realities:

- **Campus isolation** — a school group can hold several campuses (sub-schools), each with its data strictly isolated from the others. An account works in one campus; only the administrator of a group moves between the campuses of their school, reads them side by side in an overview and works inside any of them.
- **Log in with what people actually have** — an email, a phone number or a username. Students and staff without an email address are first-class users.
- **Works when the connection drops** — a campus can run its own school server on a PC of the school, so the desktop app keeps working without the internet and sends its changes back later. It is built, but not yet tested on a real school PC.
- **Local languages** — the interface is available in French, English, Lingala and Russian.
- **Official documents that can be trusted** — report cards and certificates are issued with a number, a QR code anyone can scan to verify them, and an audit trail.

## Screenshots

| Dashboard                                                                                                             | Students                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ![Dashboard with class average, attendance, at-risk students and grade distribution](docs/screenshots/dashboard.webp) | ![Student list with filters and profile panel](docs/screenshots/students.webp)                           |
| **Attendance**                                                                                                        | **Exams and grades**                                                                                     |
| ![Attendance summary for students, teachers and staff](docs/screenshots/attendance.webp)                              | ![Exam list with status, period and grade entry](docs/screenshots/exams.webp)                            |
| **Schedule**                                                                                                          | **Real-time chat**                                                                                       |
| ![Monthly class schedule](docs/screenshots/schedule.webp)                                                             | ![Chat with announcement channels for parents and staff](docs/screenshots/chat.webp)                     |
| **Courses**                                                                                                           | **Document templates**                                                                                   |
| ![Course catalogue of the school](docs/screenshots/courses.webp)                                                      | ![Document template library for certificates and report cards](docs/screenshots/document-templates.webp) |

## Features

### School administration

- **School groups and campuses** — schools, sub-schools, departments, cities and districts. The country of the school sets its ministry, its currency and its levels.
- **Group overview** — the administrator of a group reads its campuses side by side over a school year: students, classes, teachers, presence, results and the fees received out of what is due. The same administrator can open any campus of the group and work in it.
- **People** — students, teachers, parents and staff, with profiles, contact details, photos and parent–child links.
- **Enrollment** — classes, academic periods (trimesters) and student enrollment, including document uploads. A student who comes back is not asked for the pieces again, and students can be imported from an Excel file.
- **Year-end promotion** — the director places each student in a class for next year, in one step. The next class is proposed from the school system of the country (Congo-Brazzaville, DR Congo and Guinea so far) and the series of the class, and what became of each student (moved up, repeated, graduated, left) is kept.
- **School year** — fees, classes, cards and payments follow the current year, and an enrollment made in advance does not count before the new year starts.
- **Student cards** — printed per class, with a QR code.
- **Timetables and events** — class schedules and a school calendar of events.
- **Announcements** — teachers write to the classes they teach, and the direction to any class or the whole school. Students and parents are notified.

### Teaching and learning

- **Courses and classes** — a course catalogue per school. Each class has its subjects with **one coefficient set once for the class**, a level, a series and a cycle, and the subjects of a class can be copied to another one.
- **One teacher per subject and per class** — two teachers can share a subject, each in their own classes, and only the teacher of a class enters its grades.
- **Curricula** — the director uploads the national curriculum and the school's own programmes (PDF, images, Word) for each class. Once published, teachers can read them from home, and parents and students see the ones for their own classes.
- **Exams and grades** — exam planning and grade entry, with class averages on the dashboard.
- **Report cards** — generated as PDFs from the grades, with the decision of the class council, then signed electronically by the school. Closing a period freezes its report cards, and reopening it needs a reason.
- **Attendance** — separate attendance tracking for students, teachers and staff.
- **Live classes and video calls** — built-in video sessions powered by LiveKit.

### Money

- **School fees** — fee lines per class, monthly or for the whole year, and asked of everyone, of new students only or of those who come back. Receipts, family accounts and balances follow the school year.
- **Cash and expenses** — expenses by category, voided with a reason rather than deleted, and a cash journal over any period that can be exported to a spreadsheet.
- **Payroll** — the pay of the month for teachers and staff, adjusted with bonuses and deductions. Paying a line writes it into the cash, and a payslip is issued as a PDF.
- **Statistics** — headcount, attendance, results, teachers and fees by class and level, each with a spreadsheet export.

### Communication

- **Real-time chat** — direct messages, groups and announcement channels, with file attachments.
- **Incident reports** — students, parents and staff can report harassment or behaviour issues, anonymously if they choose, and follow the status of their report.
- **Parent access** — parents see their own children's grades, attendance and payments, and nothing else.

### Official documents

- **Template editor** — schools design their own certificates, attestations, receipts, report cards, enrollment sheets, teacher contracts and payslips from blocks (header, grades table, signatures, QR code…), with versioned templates.
- **Issuing** — documents are numbered, frozen at issue time and stored with a fingerprint.
- **Verification** — the QR code printed on each document opens a public page confirming it is genuine.
- **Policies** — rules such as "only the director can issue" or "only a super admin can revoke" are configured per document type. A payslip can only be read by the director and the administrators.

### Security

- **Role-based access** — super admin, admin, director, teacher, staff, parent and student, each with its own permissions.
- **Tenant isolation** — every query is scoped to the user's campus; this isolation is covered by automated tests.
- **Hardened authentication** — normalized identifiers, short-lived access tokens, rate limiting and one-time codes (OTP) ready for SMS login.

## Download the desktop app

Installers for every platform are attached to each [GitHub release](https://github.com/rudney5000/school-management/releases/latest):

| System                              | File                                     | How to install                                                                                                             |
| ----------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Windows**                         | `EcoLinga_x.y.z_x64-setup.exe` or `.msi` | Double-click. If Windows SmartScreen appears, choose **More info → Run anyway** (the installer is not code-signed yet).    |
| **macOS** (Apple Silicon and Intel) | `EcoLinga_x.y.z_universal.dmg`           | Open the `.dmg` and drag EcoLinga to Applications. On first launch, **right-click → Open** (the app is not notarized yet). |
| **Ubuntu / Debian**                 | `.deb`                                   | `sudo apt install ./EcoLinga_x.y.z_amd64.deb`                                                                              |
| **Fedora / RHEL**                   | `.rpm`                                   | `sudo dnf install ./EcoLinga-x.y.z-1.x86_64.rpm`                                                                           |
| **Any Linux**                       | `.AppImage`                              | `chmod +x EcoLinga_x.y.z_amd64.AppImage` then run it.                                                                      |

The desktop app and the web app share the same server: same accounts, same schools, same data. The desktop app needs an internet connection, unless the campus runs its own school server (see the [roadmap](#roadmap)).

## Tech stack

| Layer         | Technologies                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**  | React 19, TypeScript, Vite, TanStack Router and Query, Redux Toolkit, Tailwind CSS 4, shadcn/ui, i18next — structured with [Feature-Sliced Design](https://feature-sliced.design/) |
| **Desktop**   | Tauri 2 (Windows, macOS, Linux; Android planned)                                                                                                                                   |
| **Backend**   | Node.js 22, Express, TypeScript, Zod, Drizzle ORM, Socket.IO                                                                                                                       |
| **Data**      | PostgreSQL 16, Redis 7, S3-compatible object storage (SeaweedFS)                                                                                                                   |
| **Documents** | React-PDF, inside the `@school-hub/documents` engine                                                                                                                               |
| **Video**     | LiveKit                                                                                                                                                                            |
| **Quality**   | Vitest (backend, frontend and documents), ESLint, Prettier, Husky, GitHub Actions                                                                                                  |
| **Hosting**   | Render (API), Vercel (web app), GitHub Releases (desktop installers)                                                                                                               |

## Architecture

```
school-management/
├── frontend/              React web app + Tauri desktop shell (src-tauri/)
├── backend/               Express API: one module per domain (router → controller → service → schema)
├── packages/
│   └── documents/         Document engine: templates, rendering, issuing, policies, the exam grade sheet
├── docs/                  Product requirements (PRD), architecture decisions (ADR), screenshots
├── Arch/                  C4 architecture model (Structurizr DSL)
└── scripts/dev.sh         One-command local environment
```

```
 Web app (Vercel) ─┐
                   ├──►  REST API + Socket.IO (Render)  ──►  PostgreSQL · Redis · S3
 Desktop (Tauri) ──┘
```

Architecture decisions are recorded in [`docs/ADR.md`](docs/ADR.md), and the C4 model lives in [`Arch/`](Arch/README.md).

## Getting started

### Prerequisites

- **Node.js 22.13 or later**
- **pnpm 11** — `corepack enable` installs the version pinned in `package.json`
- **Docker** with Docker Compose

A ready-to-use [dev container](.devcontainer/README.md) is also available for VS Code and GitHub Codespaces.

### Run it locally

```bash
git clone https://github.com/rudney5000/school-management.git
cd school-management

# Starts PostgreSQL, Redis, SeaweedFS and LiveKit, creates .env, installs
# dependencies, builds the shared packages, creates the storage bucket and
# applies the migrations.
pnpm dev:up

# Fills the database with a demo school.
pnpm --filter @school/backend db:seed
pnpm --filter @school/backend db:seed:documents

# Starts the API (http://localhost:3000) and the web app (http://localhost:5173).
pnpm dev
```

Sign in with one of the demo accounts. They all use the password `password123`:

| Role      | Login                                           |
| --------- | ----------------------------------------------- |
| Admin     | `admin@saintjoseph.cd`                          |
| Director  | `directeur@saintjoseph.cd`                      |
| Secretary | `secretaire@saintjoseph.cd`                     |
| Treasurer | `tresorier@saintjoseph.cd`                      |
| Teacher   | `jean.muamba@saintjoseph.cd` or `+243812345678` |
| Student   | `marie.kabila@saintjoseph.cd`                   |
| Parent    | `sophie.kabila@saintjoseph.cd`                  |

`pnpm dev:down` stops the containers and keeps the data.

### Run the desktop app

The desktop app needs the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (Rust and system libraries). Then:

```bash
cd frontend
pnpm tauri dev
```

### Run the Android app

Needs the [Tauri Android prerequisites](https://v2.tauri.app/start/prerequisites/#android) (Android Studio with the SDK and NDK, JDK 17, and the four Android Rust targets). The Android project is generated, not committed:

```bash
cd frontend
pnpm tauri android init      # once
pnpm tauri android dev       # emulator or a phone plugged in over USB
```

### Tests and checks

```bash
pnpm --filter @school/backend test        # API tests (needs PostgreSQL and Redis from pnpm dev:up)
pnpm --filter @school-hub/documents test  # document engine tests
pnpm --filter @school/frontend test       # frontend logic tests
pnpm lint && pnpm typecheck && pnpm format:check
```

Backend tests wipe every table of their own database before each test and never touch the
development database. They only use a database whose name ends with `_test`
(`TEST_DATABASE_URL`, by default `school_hub_test`, which `pnpm dev:up` creates); a
`DATABASE_URL` left in the shell is ignored.

The same checks run on every pull request.

## Deployment

| What                   | Where           | How                                                                                                                                                                                                                                     |
| ---------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API**                | Render          | Deployed automatically once CI is green on `main`. Database migrations run on deploy.                                                                                                                                                   |
| **Web app**            | Vercel          | Deployed from `main`.                                                                                                                                                                                                                   |
| **Desktop installers** | GitHub Releases | Push a tag matching the version in `frontend/src-tauri/tauri.conf.json` (for example `v0.2.0`), or run the **Release desktop** workflow. The installers and the Android `.apk` are attached to a draft release, published after review. |

## Roadmap

- [ ] **Offline mode** — the school server of a campus is built and syncs back to the cloud; what is left is installing and testing it on a real school PC under Windows ([ADR-003, ADR-010, ADR-015](docs/ADR.md))
- [ ] **Subscriptions and limits per school**, for groups of campuses
- [ ] **SMS notifications and login by SMS code**, through each school's own Android SMS gateway ([ADR-005 to ADR-007](docs/ADR.md))
- [ ] **Mobile Money payments** (Airtel Money, M-Pesa, Orange Money)
- [ ] **Android app**, once the interface is fully responsive
- [ ] **Code signing** for the Windows and macOS installers
- [ ] **Automatic updates** for the desktop app

## Documentation

- [Product requirements (PRD)](docs/PRD.md)
- [Architecture decision records](docs/ADR.md)
- [Domain vocabulary](CONTEXT.md)
- [Project structure](STRUCTURE.md)
- [C4 architecture model](Arch/README.md)
- [Dev container](.devcontainer/README.md)

## License

No license has been chosen yet. Until one is added, all rights are reserved.
