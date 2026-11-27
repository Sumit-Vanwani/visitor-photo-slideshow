# Design Assumptions & Gap Resolutions

Where the assignment prompt left behavioral details open, the following design decisions were made:

1. **Returning Visitor Identification (`Name + 4-Digit PIN`)**
   - **Gap:** Relying on a visitor's name alone causes collisions (e.g., two different visitors named "Rahul"), while full user registration with passwords creates too much friction at a venue entrance.
   - **Choice:** Visitors enter their **Name + a self-chosen 4-digit PIN**. Matching is performed case-insensitively on normalized names combined with a SHA-256 hash of their PIN (`LOWER(TRIM(name)) + pin_hash`).

2. **Playlist Ordering for Returning Visitors**
   - **Gap:** The prompt states the slideshow plays previous photos when a person visits again, without specifying playback order.
   - **Choice:** Newly uploaded photos play first so the visitor sees immediate feedback on the TV, immediately followed by their historical photos in chronological order with a `"From a Previous Visit"` badge.

3. **Slide Duration & Idle Behavior**
   - **Gap:** "Specific duration" was not fixed to a number.
   - **Choice:** Defaulted to **5 seconds (`5000ms`) per photo**, configurable via `SLIDE_DURATION_MS` in `.env`. When the playback queue is empty, the TV screen displays a clean welcome prompt rather than looping stale photos indefinitely.

4. **Privacy, Consent & Metadata Stripping**
   - **Gap:** Publicly displaying visitor photos introduces privacy risks (lack of consent, embedded GPS coordinates in smartphone photos, or wanting a photo taken down).
   - **Choice:**
     - Uploads are blocked server-side unless an explicit consent checkbox (`consent=true`) is checked; consent timestamps and policy versions are stored in SQLite.
     - All images are re-encoded via `sharp`, which automatically strips EXIF metadata (including GPS location and camera serial numbers).
     - Visitors can revoke consent and permanently delete all their photos anytime using their Name + 4-digit PIN.

5. **File Validation, Size Limits & Concurrent Uploads**
   - **Gap:** Unvalidated uploads risk server crashes, malicious files, or simultaneous upload collisions.
   - **Choice:**
     - **Validation:** `sharp` inspects actual binary image headers (magic bytes), rejecting renamed `.txt` or `.exe` files even if given a `.jpg` extension. Only JPEG, PNG, and WebP are accepted.
     - **Limits:** Maximum **10 MB per file** and **5 photos per batch**.
     - **Concurrency:** Uploaded files are assigned `crypto.randomUUID()` filenames so simultaneous uploads never overwrite one another, and the TV client uses a FIFO (First-In, First-Out) queue to play concurrent batches sequentially without cutting off an active slide.
