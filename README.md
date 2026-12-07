# Task Manager REST API

Relational RESTful backend service built with Node.js, TypeScript, Express, and Prisma ORM. Implements hierarchical data modeling (`User` -> `Project` -> `Task`), stateless JWT authentication, resource ownership checks, and dynamic query filtering.

## Tech Stack
- **Runtime & Language:** Node.js, TypeScript
- **Framework:** Express.js
- **Database & ORM:** SQLite, Prisma ORM (1-to-N relational schema with cascade deletes)
- **Security:** `bcrypt` password hashing, `jsonwebtoken` (JWT) Bearer middleware

## Database Schema
- **User** (`1:N` with Project): Authenticated account owner.
- **Project** (`1:N` with Task): Workspace container scoped to a single `userId`.
- **Task**: Actionable item scoped to a `projectId` with `status` (`TODO`, `IN_PROGRESS`, `DONE`) and `priority` (`LOW`, `MEDIUM`, `HIGH`).

## API Endpoints

### Authentication
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/auth/register` | Register a new user account |
| `POST` | `/auth/login` | Authenticate and receive a JWT |

### Projects (Protected)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/projects` | Create a new project for the authenticated user |
| `GET` | `/projects` | List all projects owned by the user with task counts |

### Tasks (Protected + Ownership Verified)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/projects/:projectId/tasks` | Create a task inside an owned project |
| `GET` | `/projects/:projectId/tasks` | List tasks (supports `?status=` and `?priority=` query filters) |
| `PATCH` | `/tasks/:id` | Update task status, priority, or details |
| `DELETE` | `/tasks/:id` | Delete an owned task |

## Local Setup

```bash
git clone https://github.com/andreafoggiato/task-manager-api.git
cd task-manager-api
npm install
npx prisma migrate dev
npx tsx watch src/index.ts
```
