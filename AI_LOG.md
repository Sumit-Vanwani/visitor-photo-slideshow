# AI Collaboration & Correction Log

This log documents key prompts used while designing and building the application, including mistakes made by the AI and how they were caught and fixed.

---

### Prompt 1: Initial Architecture & Tech Stack Design
- **Prompt:** *"Design a simple, self-contained web app for a Visitor Photo Slideshow where visitors upload photos from their phones and a Smart TV displays them immediately, including previous photos for returning visitors."*
- **AI Output:** Proposed an Express + Socket.IO + SQLite backend with a React + Vite frontend.
- **Human Decision:** Kept the Express + Socket.IO + SQLite backend, but simplified the frontend to standalone HTML/CSS/JS files inside `/public` so the app runs immediately with `npm start` without needing two separate dev servers or build pipelines.

---

### Prompt 2: Returning Visitor Identification & Privacy
- **Prompt:** *"How should I identify returning visitors without full user accounts, and how do I satisfy public display privacy requirements?"*
- **AI Output:** Suggested identifying visitors solely by their first name in the database.
- **AI Mistake #1 (Caught & Fixed):** Identifying visitors only by name creates a severe privacy bug—anyone typing a common name like "Alex" would accidentally trigger and display another stranger's private photos on the TV.
- **Fix Applied:** Added a required **4-digit PIN** alongside the visitor's name, hashed with SHA-256 (`pin_hash`), and added an explicit consent checkbox plus a `/api/visitor/photos` deletion endpoint.

---

### Prompt 3: File Upload Validation & Image Sanitization
- **Prompt:** *"Write the Multer upload route to accept up to 5 photos under 10MB each."*
- **AI Output:** Used `multer`'s `fileFilter` checking `file.mimetype` (e.g., `file.mimetype.startsWith('image/')`) and saved raw uploaded files directly to disk.
- **AI Mistake #2 (Caught & Fixed):**
  1. `file.mimetype` comes from the client's HTTP header and can be easily spoofed by renaming a `.txt` or `.exe` file to `.jpg`.
  2. Saving raw smartphone photos leaves embedded GPS coordinates (EXIF metadata) intact and preserves massive 8MB+ file sizes that slow down Smart TV browsers.
- **Fix Applied:** Switched to `multer.memoryStorage()` and passed every buffer through `sharp(file.buffer).metadata()` to inspect actual binary magic bytes, returning HTTP `415` for spoofed files, while stripping EXIF metadata and resizing to WebP before saving.

---

### Prompt 4: Handling Concurrent Uploads on the Slideshow Display
- **Prompt:** *"Write the Socket.IO listener in `display.html` to show incoming photos for 5 seconds each."*
- **AI Output:** Directly called `showSlide(data.slides[0])` inside `socket.on('slideshow:enqueue')` and overwrote `currentTimer`.
- **AI Mistake #3 (Caught & Fixed):** When two visitors uploaded photos at the same time, the second visitor's upload immediately interrupted and cut off the first visitor's photo after 1 second instead of letting it finish its 5-second slot, and dropped remaining slides in the first batch.
- **Fix Applied:** Implemented a proper FIFO `queue` array and `isPlaying` state flag in `display.html` so concurrent upload batches append cleanly to the queue and play in order for the full duration.

---

### Prompt 5: Automated Integration Testing
- **Prompt:** *"Write automated tests using Node's built-in test runner and Supertest covering consent enforcement, spoofed files, returning visitors, and photo deletion."*
- **AI Output:** Generated 5 integration tests using an isolated temporary SQLite database and temporary upload directory (`tests/app.test.js`), verifying all edge cases cleanly.
