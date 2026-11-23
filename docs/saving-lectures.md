# Saving classes, lectures, figures and favorites

How the app keeps a student's work in the database once they sign in.

## Who writes what

| Data | Written by | How | Table |
|---|---|---|---|
| Classes (add, delete) | Browser, signed-in student | `features/saved/databaseData.ts`, under row-level security | `classes` |
| A lecture | Server, when a signed-in student starts listening in a class | `server/lectureRecorder.ts` → `server/lectureStore.ts` | `lecture_sessions` |
| Each figure | Server, as soon as it's validated and sent to the page | same | `visuals` |
| Favorites (stars) | Browser, signed-in student | `setFavorite` in `databaseData.ts` | `visuals.is_favorite` |
| Transcript text, audio | **Nobody.** Never saved. | | |

The database only lets the server create lectures and figures, so a student can't fake them. Students can change two things: their classes, and the `is_favorite` flag on their own figures. The migration `20261116180000_visual_favorites.sql` adds that flag and its permission. `supabase/tests/rls_test.sql` checks the permission.

## The flow

1. **The browser starts a lecture.** When the lecture page opens, it connects to the server and sends `session.start`. That message includes the student's access token and the class id (`classId`), which come from `AppData.credentials(classId)`.
2. **The server checks before saving anything** (`lectureRecorder.ts`):
   - the token belongs to a real user;
   - the class is theirs;
   - they're under the free-tier cap (`can_start_session`).

   If every check passes, it creates the `lecture_sessions` row. Figures that arrive while the checks run are held, then saved.
3. **The server saves figures as they come.**
   - Every figure the pipeline sends to the page is also upserted into `visuals`.
   - The row id is the uuid in the figure's id (`vis-<uuid>`).
   - `model_version` stores `"demo"` or `"model"`, so a saved placeholder stays labelled as one.
4. **The page shows whether it's saving.** The server reports `saving: true/false` in `session.status`.
   - When it isn't saving, it sends a short reason, such as "sign in again" or "free hours used up". The page shows that reason to a signed-in student.
   - A database problem never stops the live lecture; it only means that lecture isn't saved.
5. **The lecture is marked complete when it ends.** When the session closes, the row gets `ended_at`, `duration_ms` and status `complete`.
6. **Reopening a class shows its history.** The page loads every saved figure from that class's earlier lectures, with their stars, and puts them before any new ones.

## Running it

- **Server.** Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `.env`. The older name `SUPABASE_SERVICE_ROLE_KEY` also works. Without them the server logs "lectures are not saved" and runs as before.
- **Browser.** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key) for the **same** project as the server. If the browser and server point at different projects, the server can't verify the student's login and won't save. Without these, sign-in is off and the app uses this browser's storage.
- **Local or hosted.** The keys `npx supabase start` prints are the same default keys on every machine and only work with that local database (needs Docker). The hosted project has its own keys: Dashboard → Project Settings → API Keys.
- **Migrations.** Run `npx supabase db push` against the hosted project so it has every table, including `visuals.is_favorite`.

## How sign-in picks the data source

`AppDataProvider` (`features/saved/AppDataProvider.tsx`) sits inside `AuthProvider` in `main.tsx`.

- **Signed in:** the student's account (`createDatabaseData`). It keeps the latest access token, which Supabase refreshes about hourly, and hands it to the live socket on each connect.
- **Signed out, or Supabase not set up:** `deviceData`, this browser's storage. Tests get this too.

The dashboard, the lecture page, the live socket and favorites all read from `useData()`.

## Not done yet

- **Recording-policy consent.** The page still sends `policyAck: true` without asking the student first; see the TODO in `liveConnection.ts`.
- **Usage metering.** The server checks the cap, but nothing writes `usage_ledger` yet, because that needs speech-to-text seconds from the server.
- **Lecture notes.** `lecture_notes` isn't filled; that needs the notes protocol field.
- **Moving classes made before sign-in.** Classes made in this browser before sign-in aren't copied into the account.
