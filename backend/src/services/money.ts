export interface Share {
  userId: number;
  shareCents: number;
}

export interface ExpenseInput {
  paidBy: number;
  amountCents: number;
  shares: Share[];
}

export interface Transfer {
  from: number;
  to: number;
  amountCents: number;
}

// Divide un importo in parti uguali. I centesimi che avanzano vanno ai primi.
export function splitEqually(totalCents: number, userIds: number[]): Share[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error('Importo non valido');
  }
  if (userIds.length === 0) {
    throw new Error('Serve almeno un partecipante');
  }
  const base = Math.floor(totalCents / userIds.length);
  const remainder = totalCents % userIds.length;
  return userIds.map((userId, i) => ({
    userId,
    shareCents: base + (i < remainder ? 1 : 0),
  }));
}

// Saldo di ogni utente = quanto ha pagato meno quanto deve.
// Positivo: deve ricevere. Negativo: deve dare.
export function computeBalances(expenses: ExpenseInput[]): Map<number, number> {
  const balances = new Map<number, number>();
  const add = (userId: number, delta: number) =>
    balances.set(userId, (balances.get(userId) ?? 0) + delta);
  for (const e of expenses) {
    add(e.paidBy, e.amountCents);
    for (const s of e.shares) {
      add(s.userId, -s.shareCents);
    }
  }
  return balances;
}

// Trasforma i saldi in una lista di pagamenti: chi deve dare paga chi deve ricevere.
export function simplifyDebts(balances: Map<number, number>): Transfer[] {
  const creditors: { userId: number; amount: number }[] = [];
  const debtors: { userId: number; amount: number }[] = [];
  for (const [userId, balance] of balances) {
    if (balance > 0) creditors.push({ userId, amount: balance });
    if (balance < 0) debtors.push({ userId, amount: -balance });
  }
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount);
    transfers.push({ from: debtors[i].userId, to: creditors[j].userId, amountCents: amount });
    debtors[i].amount -= amount;
    creditors[j].amount -= amount;
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }
  return transfers;
}