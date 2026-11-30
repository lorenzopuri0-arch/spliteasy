import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import type { AuthRequest } from '../middleware/auth';

export const groupsRouter = Router();

async function isMember(groupId: number, userId: number): Promise<boolean> {
  const r = await pool.query(
    'SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2',
    [groupId, userId],
  );
  return (r.rowCount ?? 0) > 0;
}

// Crea un gruppo e aggiunge chi lo crea come primo membro
groupsRouter.post('/', async (req: AuthRequest, res) => {
  const parsed = z.object({ name: z.string().min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dati non validi' });
    return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const g = await client.query(
      'INSERT INTO expense_groups (name, created_by) VALUES ($1, $2) RETURNING id, name',
      [parsed.data.name, req.userId],
    );
    await client.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [
      g.rows[0].id,
      req.userId,
    ]);
    await client.query('COMMIT');
    res.status(201).json(g.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Elenco dei gruppi dell'utente
groupsRouter.get('/', async (req: AuthRequest, res) => {
  const result = await pool.query(
    `SELECT g.id, g.name FROM expense_groups g
     JOIN group_members gm ON gm.group_id = g.id
     WHERE gm.user_id = $1 ORDER BY g.id`,
    [req.userId],
  );
  res.json(result.rows);
});

// Dettaglio di un gruppo con i suoi membri
groupsRouter.get('/:id', async (req: AuthRequest, res) => {
  const groupId = Number(req.params.id);
  if (!Number.isInteger(groupId) || !(await isMember(groupId, req.userId!))) {
    res.status(404).json({ error: 'Gruppo non trovato' });
    return;
  }
  const group = await pool.query('SELECT id, name FROM expense_groups WHERE id = $1', [groupId]);
  const members = await pool.query(
    `SELECT u.id, u.name, u.email FROM group_members gm
     JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 ORDER BY u.id`,
    [groupId],
  );
  res.json({ ...group.rows[0], members: members.rows });
});

// Aggiunge un membro tramite email
groupsRouter.post('/:id/members', async (req: AuthRequest, res) => {
  const groupId = Number(req.params.id);
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dati non validi' });
    return;
  }
  if (!Number.isInteger(groupId) || !(await isMember(groupId, req.userId!))) {
    res.status(404).json({ error: 'Gruppo non trovato' });
    return;
  }
  const user = await pool.query('SELECT id FROM users WHERE email = $1', [parsed.data.email]);
  if (user.rowCount === 0) {
    res.status(404).json({ error: 'Utente non trovato' });
    return;
  }
  await pool.query(
    'INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [groupId, user.rows[0].id],
  );
  res.status(201).json({ ok: true });
});

// Elimina un gruppo (solo chi l'ha creato)
groupsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const groupId = Number(req.params.id);
  const result = await pool.query(
    'DELETE FROM expense_groups WHERE id = $1 AND created_by = $2',
    [groupId, req.userId],
  );
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Gruppo non trovato' });
    return;
  }
  res.status(204).send();
});