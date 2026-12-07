import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_key';

app.use(cors());
app.use(express.json());

interface AuthRequest extends Request {
  userId?: number;
}

const authenticate = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token mancante o formato non valido' });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: number };
    req.userId = decoded.userId;
    next();
  } catch {
    res.status(401).json({ error: 'Token non valido o scaduto' });
  }
};

// --- AUTH ROUTES ---

app.post('/auth/register', async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;
  if (!email || !password || password.length < 6) {
    res.status(400).json({ error: 'Email valida e password di almeno 6 caratteri richieste' });
    return;
  }

  try {
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      res.status(409).json({ error: 'Email già registrata' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email, password: hashedPassword },
      select: { id: true, email: true, createdAt: true },
    });

    res.status(201).json({ message: 'Utente registrato', user });
  } catch {
    res.status(500).json({ error: 'Errore interno durante la registrazione' });
  }
});

app.post('/auth/login', async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: 'Email e password obbligatorie' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      res.status(401).json({ error: 'Credenziali non valide' });
      return;
    }

    const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token });
  } catch {
    res.status(500).json({ error: 'Errore interno durante il login' });
  }
});

// --- PROJECT ROUTES (Protette + Ownership Check) ---

app.post('/projects', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const { title, description } = req.body;
  if (!title) {
    res.status(400).json({ error: 'Il titolo del progetto è obbligatorio' });
    return;
  }

  try {
    const project = await prisma.project.create({
      data: {
        title,
        description,
        userId: req.userId!,
      },
    });
    res.status(201).json(project);
  } catch {
    res.status(500).json({ error: 'Errore nella creazione del progetto' });
  }
});

app.get('/projects', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const projects = await prisma.project.findMany({
      where: { userId: req.userId },
      include: {
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(projects);
  } catch {
    res.status(500).json({ error: 'Errore nel recupero dei progetti' });
  }
});

// --- TASK ROUTES (Relazione 1-a-N + Filtri + Permessi) ---

app.post('/projects/:projectId/tasks', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const projectId = Number(req.params.projectId);
  const { title, description, status, priority } = req.body;

  if (!title) {
    res.status(400).json({ error: 'Il titolo del task è obbligatorio' });
    return;
  }

  try {
    const project = await prisma.project.findFirst({
      where: { id: projectId, userId: req.userId },
    });

    if (!project) {
      res.status(404).json({ error: 'Progetto non trovato o accesso negato' });
      return;
    }

    const task = await prisma.task.create({
      data: {
        title,
        description,
        status: status || 'TODO',
        priority: priority || 'MEDIUM',
        projectId,
      },
    });

    res.status(201).json(task);
  } catch {
    res.status(500).json({ error: 'Errore nella creazione del task' });
  }
});

app.get('/projects/:projectId/tasks', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const projectId = Number(req.params.projectId);
  const { status, priority } = req.query;

  try {
    const project = await prisma.project.findFirst({
      where: { id: projectId, userId: req.userId },
    });

    if (!project) {
      res.status(404).json({ error: 'Progetto non trovato o accesso negato' });
      return;
    }

    const tasks = await prisma.task.findMany({
      where: {
        projectId,
        ...(status ? { status: String(status) } : {}),
        ...(priority ? { priority: String(priority) } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(tasks);
  } catch {
    res.status(500).json({ error: 'Errore nel recupero dei task' });
  }
});

app.patch('/tasks/:id', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const taskId = Number(req.params.id);
  const { title, description, status, priority } = req.body;

  try {
    const existingTask = await prisma.task.findFirst({
      where: {
        id: taskId,
        project: { userId: req.userId },
      },
    });

    if (!existingTask) {
      res.status(404).json({ error: 'Task non trovato o accesso negato' });
      return;
    }

    const updatedTask = await prisma.task.update({
      where: { id: taskId },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(priority !== undefined ? { priority } : {}),
      },
    });

    res.json(updatedTask);
  } catch {
    res.status(500).json({ error: 'Errore nell\'aggiornamento del task' });
  }
});

app.delete('/tasks/:id', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const taskId = Number(req.params.id);

  try {
    const existingTask = await prisma.task.findFirst({
      where: {
        id: taskId,
        project: { userId: req.userId },
      },
    });

    if (!existingTask) {
      res.status(404).json({ error: 'Task non trovato o accesso negato' });
      return;
    }

    await prisma.task.delete({ where: { id: taskId } });
    res.status(204).send();
  } catch {
    res.status(500).json({ error: 'Errore nell\'eliminazione del task' });
  }
});

app.listen(PORT, () => {
  console.log(`Task Manager API in ascolto su http://localhost:${PORT}`);
});