# PF (C) Lab — Semester Project Pairing & Review Portal

## Running Locally on Your PC

1. **Install Node.js 22+** and **PostgreSQL**.
2. **Download / unzip this project folder** onto your PC and open a terminal inside the folder.
3. **Install dependencies:**
   ```bash
   npm install
   ```
4. **Create a `.env` file** in the project root with your PostgreSQL credentials and instructor password:
   ```env
   SQL_HOST=localhost
   SQL_DB_NAME=pf_lab
   SQL_USER=postgres
   SQL_PASSWORD=your_postgres_password
   SQL_ADMIN_USER=postgres
   SQL_ADMIN_PASSWORD=your_postgres_password
   INSTRUCTOR_PASSWORD=your_instructor_password
   ```
5. **Create the database and push the schema:**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
6. **Start the app:**
   - Development: `npm run dev`
   - Production: `npm run build && npm start`
7. Open `http://localhost:3000` in your browser.
