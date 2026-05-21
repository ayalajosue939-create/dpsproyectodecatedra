const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { randomUUID } = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

const dbPath = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(dbPath);

function uid() {
  return randomUUID();
}

function runAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function allAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

async function initializeDatabase() {
  await runAsync(`CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );`);

  await runAsync(`CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    classId TEXT NOT NULL,
    name TEXT NOT NULL,
    FOREIGN KEY(classId) REFERENCES classes(id)
  );`);

  await runAsync(`CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    classId TEXT NOT NULL,
    studentId TEXT NOT NULL,
    date TEXT NOT NULL,
    present INTEGER NOT NULL,
    FOREIGN KEY(classId) REFERENCES classes(id),
    FOREIGN KEY(studentId) REFERENCES students(id)
  );`);

  await runAsync(`CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    classId TEXT,
    studentId TEXT,
    title TEXT NOT NULL,
    description TEXT,
    date TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );`);
}

app.get('/classes', async (req, res) => {
  try {
    const classes = await allAsync('SELECT * FROM classes ORDER BY rowid DESC');
    const fullClasses = await Promise.all(
      classes.map(async (cls) => {
        const students = await allAsync('SELECT * FROM students WHERE classId = ?', [cls.id]);
        const attendance = await allAsync('SELECT date, COUNT(*) AS count FROM attendance WHERE classId = ? GROUP BY date ORDER BY date DESC', [cls.id]);
        return { ...cls, students, attendance };
      })
    );
    res.json({ classes: fullClasses });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo obtener las clases' });
  }
});

app.get('/classes/:id', async (req, res) => {
  try {
    const cls = await getAsync('SELECT * FROM classes WHERE id = ?', [req.params.id]);
    if (!cls) return res.status(404).json({ error: 'Clase no encontrada' });
    const students = await allAsync('SELECT * FROM students WHERE classId = ?', [cls.id]);
    const attendance = await allAsync('SELECT * FROM attendance WHERE classId = ?', [cls.id]);
    res.json({ ...cls, students, attendance });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo obtener la clase' });
  }
});

app.post('/classes', async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nombre de clase requerido' });
  const id = uid();
  try {
    await runAsync('INSERT INTO classes (id, name) VALUES (?, ?)', [id, name.trim()]);
    res.json({ id, name: name.trim(), students: [], attendance: [] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo crear la clase' });
  }
});

app.post('/classes/:id/students', async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nombre de alumno requerido' });
  const cls = await getAsync('SELECT * FROM classes WHERE id = ?', [req.params.id]);
  if (!cls) return res.status(404).json({ error: 'Clase no encontrada' });
  const id = uid();
  try {
    await runAsync('INSERT INTO students (id, classId, name) VALUES (?, ?, ?)', [id, cls.id, name.trim()]);
    res.json({ id, classId: cls.id, name: name.trim() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo agregar alumno' });
  }
});

app.post('/classes/:id/attendance', async (req, res) => {
  const { studentId, date, present } = req.body;
  if (!studentId || !date || typeof present !== 'boolean') return res.status(400).json({ error: 'studentId, date y present son requeridos' });
  const cls = await getAsync('SELECT * FROM classes WHERE id = ?', [req.params.id]);
  if (!cls) return res.status(404).json({ error: 'Clase no encontrada' });
  const student = await getAsync('SELECT * FROM students WHERE id = ? AND classId = ?', [studentId, cls.id]);
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
  const existing = await getAsync('SELECT * FROM attendance WHERE classId = ? AND studentId = ? AND date = ?', [cls.id, studentId, date]);
  const recordId = existing ? existing.id : uid();
  try {
    if (existing) {
      await runAsync('UPDATE attendance SET present = ? WHERE id = ?', [present ? 1 : 0, recordId]);
    } else {
      await runAsync('INSERT INTO attendance (id, classId, studentId, date, present) VALUES (?, ?, ?, ?, ?)', [recordId, cls.id, studentId, date, present ? 1 : 0]);
    }
    const attendance = await allAsync('SELECT studentId, present FROM attendance WHERE classId = ? AND date = ?', [cls.id, date]);
    const records = attendance.reduce((map, row) => ({ ...map, [row.studentId]: Boolean(row.present) }), {});
    res.json({ date, records });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar la asistencia' });
  }
});

app.get('/classes/:id/attendance', async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  try {
    const attendance = await allAsync('SELECT studentId, present FROM attendance WHERE classId = ? AND date = ?', [req.params.id, date]);
    const records = attendance.reduce((map, row) => ({ ...map, [row.studentId]: Boolean(row.present) }), {});
    res.json({ date, records });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo obtener la asistencia' });
  }
});

app.get('/classes/:id/history', async (req, res) => {
  try {
    const rows = await allAsync('SELECT date, COUNT(*) AS count FROM attendance WHERE classId = ? GROUP BY date ORDER BY date DESC', [req.params.id]);
    res.json({ dates: rows.map((row) => ({ date: row.date, count: row.count })) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo obtener el historial' });
  }
});

app.post('/events', async (req, res) => {
  const { classId, studentId, title, description, date } = req.body;
  if (!title || !title.trim() || !date) return res.status(400).json({ error: 'Título y fecha son requeridos' });
  const id = uid();
  try {
    await runAsync(
      'INSERT INTO events (id, classId, studentId, title, description, date, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, classId || null, studentId || null, title.trim(), description?.trim() || '', date, new Date().toISOString()]
    );
    const event = { id, classId: classId || null, studentId: studentId || null, title: title.trim(), description: description?.trim() || '', date, createdAt: new Date().toISOString() };
    res.json(event);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar el evento' });
  }
});

app.get('/events', async (req, res) => {
  try {
    const events = await allAsync('SELECT * FROM events ORDER BY date DESC, createdAt DESC');
    res.json({ events });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo obtener los eventos' });
  }
});

const port = process.env.PORT || 3000;
initializeDatabase()
  .then(() => {
    const server = app.listen(port, () => {
      console.log(`Backend iniciado en http://localhost:${port}`);
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Error: el puerto ${port} ya está en uso. Detén el proceso que lo usa o cambia PORT.`);
      } else {
        console.error('Error del servidor:', err);
      }
      process.exit(1);
    });
  })
  .catch((error) => {
    console.error('No se pudo inicializar la base de datos', error);
    process.exit(1);
  });
