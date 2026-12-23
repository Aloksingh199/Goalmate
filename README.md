# GoalMate — AI-Powered Goal Tracking & Motivation Platform

**Tagline:** *Dream It. Plan It. Achieve It.*

GoalMate is a full-stack goal tracking, daily task execution, progress analytics, custom browser reminder, and Groq AI motivation platform built with **HTML/CSS/JavaScript**, **Node.js + Express.js**, **MongoDB Atlas + Mongoose**, **Groq API**, **Chart.js**, and the **Web Notifications API**.

---

## Project Structure

```
tracker/
├── .env.example
├── package.json
├── public/
│   ├── index.html              # Sign-in & account creation (unique username + password)
│   ├── dashboard.html          # Protected GoalMate workspace
│   ├── css/styles.css          # Responsive SaaS UI design system
│   └── js/
│       ├── auth-page.js        # Username/password sign-in & registration handlers
│       ├── api.js              # REST API client (session cookie auth)
│       ├── charts.js           # Chart.js weekly, monthly & category visualizations
│       ├── notifications.js    # Web Notifications API & reminder scheduler
│       └── dashboard.js        # Interactive dashboard state & CRUD handlers
├── src/
│   ├── app.js                  # Express app, Helmet CSP, CORS, rate limiting, routes
│   ├── server.js               # Server entry point
│   ├── config/
│   │   ├── env.js              # Environment variable loader
│   │   └── db.js               # MongoDB Atlas Mongoose connection
│   ├── middleware/
│   │   ├── auth.js             # Session verification middleware
│   │   ├── validate.js         # Zod request & ObjectId validation
│   │   └── errorHandler.js     # Centralized JSON error responses
│   ├── models/                 # Mongoose schemas (User, Session, Goal, Task, Reminder, Progress, ChatHistory)
│   ├── routes/                 # REST API endpoints (auth, users, goals, tasks, progress, reminders, ai)
│   ├── utils/auth.js           # scrypt password hashing & session/cookie helpers
│   └── services/               # Progress sync, analytics builder, Groq AI, daily quotes
└── tests/
    └── api.test.js             # Automated integration tests (node:test + supertest + MongoMemoryServer)
```

---

## Setup & Configuration

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```

3. **Configure services in `.env`:**
   - **MongoDB Atlas:** Set `MONGODB_URI` to your Atlas connection string.
   - **Groq API:** Set `GROQ_API_KEY` (and optional `GROQ_MODEL`, defaults to `openai/gpt-oss-120b`) — kept strictly on the backend.

4. **Run the application:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5000` in your browser.

5. **Run automated tests:**
   ```bash
   npm test
   ```

---

## API Overview

- `GET /api/health` — Health & database status
- `GET /api/public-config` — Public app configuration (auth mode, Groq availability)
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` — Unique username & password authentication
- `GET /api/dashboard` — Aggregated overview, quote, analytics, goals, tasks & reminders
- `GET / PUT / DELETE /api/users/me` — User profile management
- `GET / POST /api/goals`, `GET / PUT / DELETE /api/goals/:id` — Goal CRUD
- `GET / POST /api/tasks`, `PUT / DELETE /api/tasks/:id`, `PATCH /api/tasks/:id/toggle` — Task checklist & automatic goal progress sync
- `GET /api/progress` — Weekly, monthly, and category analytics
- `GET / POST /api/reminders`, `PUT / DELETE /api/reminders/:id`, `PATCH /api/reminders/:id/toggle`, `PATCH /api/reminders/:id/notified` — Reminder management
- `GET /api/ai/quote`, `GET / DELETE /api/ai/history`, `POST /api/ai/motivate` — Daily quotes & Groq AI coaching
