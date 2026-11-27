# System Architecture

## 1. Tech Stack & Rationale
- **Node.js + Express:** Lightweight, event-driven HTTP server ideal for handling concurrent multipart file uploads and serving static client assets from a single deployable service.
- **Socket.IO:** Provides low-latency, bidirectional WebSocket communication so the Smart TV display receives new photo playlists the instant an upload finishes, without polling.
- **SQLite (`better-sqlite3`):** Zero-configuration relational database requiring no external database daemon, ensuring easy local grading and atomic transactions.
- **Sharp + Multer:** Keeps uploads in memory briefly to verify true image headers, strip sensitive EXIF metadata, resize oversized phone camera photos to 1080p max, and save optimized `.webp` files.
- **Zero-Build HTML/JS Frontend:** Runs directly in any modern desktop or Smart TV browser without heavy client-side frameworks.

## 2. Data Model

```sql
+-----------------------------------+       +-----------------------------------+
|             visitors              |       |              photos               |
+-----------------------------------+       +-----------------------------------+
| id (INTEGER, PK, AUTOINCREMENT)   |<---+  | id (INTEGER, PK, AUTOINCREMENT)   |
| name (TEXT, NOT NULL)             |    +--| visitor_id (INTEGER, FK)          |
| normalized_name (TEXT, NOT NULL)  |       | filename (TEXT, NOT NULL)         |
| pin_hash (TEXT, NOT NULL)         |       | uploaded_at (TEXT, ISO-8601)      |
| consent_given_at (TEXT, ISO-8601) |       +-----------------------------------+
| consent_version (TEXT, NOT NULL)  |
| UNIQUE(normalized_name, pin_hash) |
+-----------------------------------+
```

## 3. System Flow Diagram

```text
+-----------------------+         POST /api/upload          +-------------------------+
|   Visitor Device      |  (Name, PIN, Consent, Photos)     |     Express Server      |
|   (public/index.html) | --------------------------------> |       (server.js)       |
+-----------------------+                                   +-------------------------+
                                                                 |               |
                                          1. Validate MIME &     |               | 2. Query/Insert
                                             Strip EXIF (Sharp)  |               |    Visitor + History
                                                                 v               v
                                                        +---------------+ +---------------+
                                                        |   /uploads    | |  SQLite DB    |
                                                        | (.webp files) | | (slideshow.db)|
                                                        +---------------+ +---------------+
                                                                 |               |
                                                                 +-------+-------+
                                                                         |
                                                         3. Emit 'slideshow:enqueue'
                                                                  via Socket.IO
                                                                         |
                                                                         v
+-----------------------+      FIFO Queue Playback          +-------------------------+
|   Smart TV Screen     | <-------------------------------- |   Socket.IO Client      |
| (public/display.html) |    (5s per slide + Banner)        |   (display.html)        |
+-----------------------+                                   +-------------------------+
```
