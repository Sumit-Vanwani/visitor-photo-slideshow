# Visitor Photo Slideshow

A real-time web application where event or venue visitors upload their photos from a phone or laptop and immediately see them displayed on a Smart TV or monitor slideshow. If a visitor returns later, the slideshow automatically plays their newly uploaded photos alongside memories from their previous visits.

## Tech Stack
- **Backend:** Node.js, Express, Socket.IO
- **Image Processing & Validation:** `multer` (memory buffer limits) + `sharp` (binary header verification, EXIF/GPS stripping, WebP conversion)
- **Database:** SQLite (`better-sqlite3`)
- **Frontend:** Vanilla HTML5, CSS3, and JavaScript (zero build step required for Smart TV browser compatibility)
- **Testing:** Node.js native test runner (`node --test`) + `supertest`

## Setup & Run Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` (optional—defaults work out of the box):
   ```bash
   cp .env.example .env
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

4. **Open the application:**
   - **Visitor Upload Form (Phone/Laptop):** `http://localhost:3000/`
   - **Smart TV / Monitor Slideshow Display:** `http://localhost:3000/display.html`

## Running Automated Tests
```bash
npm test
```
