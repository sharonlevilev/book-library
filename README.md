# Book Library

A web app that imports books from an S3 bucket to the machine running the backend,
and lets you browse and read them in the browser.

- **Backend:** NestJS (TypeScript). It owns the S3 connection and stores the books in a local folder.
- **Frontend:** React, Chakra UI and TanStack Query. It only talks to the backend.
- **State:** the books folder. There is no database.

## What it does

| Requirement | How |
|---|---|
| Display all books | The list shows every file in the local books folder, with a title derived from the filename and the file format. |
| Automatic updates | The server checks S3 every 60 seconds and downloads the books it does not have yet. |
| Refresh | Reloads the list from the local server. It never contacts S3. |
| Fetch | Asks the server to import from S3 now. It works when the automatic import is stopped and never restarts it. |
| Stop | Stops the automatic import, including a run in flight. Browsing, reading, Refresh and Fetch keep working. |

Beyond the requirements: the Auto import switch also turns the automatic import back on, books open in a reader
inside the app (TXT, PDF, DOCX and EPUB), and the list has a search box and pages of 20.
A title that exists in several formats is one row with a button per format.

## Run with Docker

You need Docker and the AWS credentials from the assignment email.

1. Create `server/.env` from the example and fill in the two keys:

   ```bash
   cp server/.env.example server/.env
   ```

2. Build the image:

   ```bash
   docker build -t book-library .
   ```

3. Run it:

   ```bash
   docker run --rm -p 127.0.0.1:3000:3000 --env-file server/.env -v book-library-data:/data/books book-library
   ```

4. Open http://localhost:3000.

The first import starts right away and takes about a minute for the 1070 books in the bucket.
Click **Refresh** to see them. The `book-library-data` volume keeps the books between runs.

## Run without Docker

You need Node 24 or newer, and `server/.env` as in step 1 above.

```bash
cd server && npm install && npm run build
```

```bash
cd web && npm install && npm run build
```

```bash
cd server && npm run start:prod
```

Then open http://localhost:3000. The server serves the built frontend from `web/dist`.

For development, run `npm run start:dev` in `server` and `npm run dev` in `web`,
and open http://localhost:5173. The dev server proxies `/api` to the backend.

## Tests

```bash
cd server && npm test
```

```bash
cd web && npm test
```

The server tests use a fake S3 and a temporary folder, so they need no credentials.
They cover the library API, the import logic, the Stop, Fetch and Start rules, and the configuration check.
The web tests cover the EPUB parser. The rest of the UI was checked by hand in the browser.

## Configuration

Set in `server/.env`, or as environment variables in Docker. The server reads them through Nest's
`ConfigModule` and checks them once at startup against a zod schema (`server/src/config.ts`): if a required value is missing
or a number is not valid, it refuses to start and names the variable.

| Variable | Default | Meaning |
|---|---|---|
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | none | Credentials for the bucket. Required. |
| `AWS_REGION` | `us-east-1` | Bucket region. |
| `S3_BUCKET` | `cyera-octo-dev-assignments` | Bucket to import from. |
| `POLL_SECONDS` | `60` | How often the automatic import checks S3. Must be a positive number. |
| `BOOKS_DIR` | `books` | Folder the books are stored in. |
| `PORT` | `3000` | Port the server listens on. Must be a positive number. |
| `HOST` | `127.0.0.1` | Address the server listens on. The Docker image sets `0.0.0.0`. |
| `WEB_DIR` | `../web/dist` | Built frontend to serve, if the folder exists. |

## API

| Method and path | Purpose |
|---|---|
| `GET /api/books` | List the books on the server. This is what Refresh calls. |
| `GET /api/books/:file` | Open one book. |
| `GET /api/import/status` | Whether the automatic import is on, whether an import is running, and the last result. |
| `POST /api/import` | Fetch: start a manual import. Returns at once; the import runs in the background. |
| `POST /api/import/auto/stop` | Stop the automatic import. |
| `POST /api/import/auto/start` | Start the automatic import again. |

## Structure

```
server/src/
  config.ts         the environment variables: defaults and startup validation
  books/            the library: reads the local folder only
    books.controller.ts
    books.service.ts
    book-file.pipe.ts           rejects a filename that is not a plain book file (404)
  import/           the importer: S3 to the local folder
    import.controller.ts
    s3/s3.service.ts            the only code that talks to AWS
    importer/import.service.ts  finds missing books and downloads them, one run at a time
    auto/auto-import.service.ts the timer (Nest scheduler registry); Stop and Start live here
web/src/
  App.tsx           the library screen
  Reader.tsx        the in-app reader
  epub.ts           EPUB to HTML
  api.ts            calls to the backend
```

The library module does not know the importer exists, so Refresh cannot reach S3.
Fetch calls the import service directly and never touches the timer, so it cannot restart the automatic import.

## Design notes

### Caching opened books

- Each opened book is cached in the browser under its own React Query key, `['book', file]`.
- `staleTime` is 5 minutes: reopening a book in that window does not call the server.
- `gcTime` is 10 minutes: a book nobody is reading is dropped from memory after that.
- The cache is bounded by time, not by size. That is enough here because the books are small
  (4–18 KB each, 4.5 MB for the whole bucket).
- If books were much heavier, I would consider lowering `gcTime` (for example to 1 minute),
  or not keeping the content in memory at all and letting the browser stream the file.
- PDFs are loaded by the browser itself, so they sit in the browser's HTTP cache
  (the server sends `Cache-Control: max-age=3600`), not in React Query.

### Stop, Fetch and the automatic import

- The automatic import polls S3 every `POLL_SECONDS` (default 60). The task allows a delay, so polling is enough.
- Stop removes the timer from Nest's `SchedulerRegistry` and aborts an automatic run that is in flight. Downloads in progress are cut,
  their temporary files are removed, and those books come down on the next fetch.
- Fetch never goes through the timer, so it works after Stop and does not restart the automatic import.
- Start turns the automatic import back on. It is the only thing that does.
- The bucket is read one listing page (up to 1000 keys) at a time. The missing books of a page are
  downloaded before the next page is requested, so memory does not grow with the bucket,
  and Stop also takes effect between pages.
- No position is stored anywhere. Every run downloads what is in S3 and not on disk, so after
  Stop, a manual fetch or a server restart the next run continues from whatever is still missing.
- A fetch requested while an automatic run is in flight waits for it and then does a full run of its own,
  so Stop can never leave a manual fetch half done.
- Only one import runs at a time, and each S3 connection has a timeout, so a stalled download
  cannot block later imports.

### Security

- Books come from outside, so the server treats them as untrusted files.
- Only `.txt` and `.pdf` are shown by the browser. Every other type is sent as a download with
  `X-Content-Type-Options: nosniff`, so an `.html` or `.svg` in the bucket cannot run script on the app's origin.
- DOCX and EPUB are converted in the browser and shown in a sandboxed frame: no scripts, no access
  to the app, and a content security policy that blocks network requests (no tracking images).
- A pipe checks the filename in the request before the controller runs: anything that is not a plain
  book filename, or is not in the books folder, is a 404.
- The API has no authentication, so the server listens on `127.0.0.1` only (`HOST` overrides it).
- AWS credentials live in `server/.env`, which is not committed, and never reach the browser.

### What I would do at a larger scale

- **Many more books:** the import already works page by page, so its memory stays flat. Two costs still grow
  with the library: every poll walks the whole bucket, and every run reads the whole local folder to know
  what it has. S3 event notifications to a queue would remove the first, and an index of imported keys the second.
  Paginate the library API (limit + cursor) instead of returning the full list.
- **Much larger books:** read text in ranges and render only the visible part, and lower `gcTime`.
- **Hostile archives:** check the unpacked size of an EPUB before unzipping (zip bomb), or convert on the server.
- **Books that change in S3:** keep the S3 key and ETag per book (a small table) and re-download on change.
  Today a book is identified by its filename and is downloaded once.
