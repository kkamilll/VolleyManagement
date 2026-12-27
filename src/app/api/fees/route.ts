import { NextResponse } from 'next/server';
import { getEffectiveDatabaseAsync, getActiveSeasonIdFromRequest, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getServerUser, hasPermission } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { addPendingPayment } from '@/lib/members';
import { Fee, FeeType } from '@/lib/types';

const INVALID_AMOUNT = 'Kwota musi być liczbą większą od zera (maks. 100 000 zł)';

/** Kwota w złotych zaokrąglona do groszy albo null, gdy jest nieprawidłowa. */
function parseAmount(value: unknown): number | null {
  const amount = Math.round(Number(String(value).replace(',', '.')) * 100) / 100;
  return Number.isFinite(amount) && amount > 0 && amount <= 100_000 ? amount : null;
}

export async function GET(request: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }
  const seasonId = getActiveSeasonIdFromRequest(request);
  const db = await getEffectiveDatabaseAsync(seasonId);

  const sortedFees = [...db.fees].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  let totalCollected = 0;
  let totalPending = 0;
  let totalOverdue = 0;
  let totalOverpayments = 0;

  db.payments.forEach(p => {
    if (p.status === 'OPLACONE') {
      totalCollected += p.amount;
      if (p.overpayment) {
        totalOverpayments += p.overpayment;
      }
    } else if (p.status === 'OCZEKUJE') {
      totalPending += p.amount;
    } else if (p.status === 'ZALEGLE') {
      totalOverdue += p.amount;
    }
  });

  const rawExpenses = db.treasuryExpenses || [];
  const transactions = rawExpenses.map(t => ({
    ...t,
    type: t.type || 'EXPENSE'
  }));

  const totalExpenses = transactions
    .filter(t => t.type === 'EXPENSE')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const totalIncomes = transactions
    .filter(t => t.type === 'INCOME')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const totalRevenues = totalCollected + totalIncomes;
  const netBalance = totalRevenues - totalExpenses;
  const treasuryBalance = totalOverpayments + totalIncomes - totalExpenses;

  const userPayments = db.payments.filter(p => p.userId === user.id);
  const userOverpayments = userPayments
    .filter(p => p.status === 'OPLACONE')
    .reduce((acc, p) => acc + (p.overpayment || 0), 0);

  return NextResponse.json({
    fees: sortedFees,
    payments: db.payments,
    userPayments,
    treasury: {
      totalOverpayments,
      totalExpenses,
      totalIncomes,
      totalRevenues,
      netBalance,
      balance: treasuryBalance,
      expenses: transactions,
      transactions,
      userOverpayments
    },
    summary: {
      totalCollected,
      totalPending,
      totalOverdue,
      totalIncomes,
      totalRevenues,
      totalExpenses,
      netBalance,
      totalExpected: totalCollected + totalPending + totalOverdue,
      paymentsCount: db.payments.length,
      paidCount: db.payments.filter(p => p.status === 'OPLACONE').length
    }
  });
}

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const body = await request.json();

    if (body.action === 'ADD_TRANSACTION' || body.action === 'ADD_EXPENSE') {
      const canManage = hasPermission(user, 'canManageFees');
      if (!canManage) {
        return NextResponse.json({ error: 'Brak uprawnień do zarządzania finansami (wymagane uprawnienia Zarządu)' }, { status: 403 });
      }
      const { title, amount, category, description, type, date } = body;
      if (!title || !amount) {
        return NextResponse.json({ error: 'Podaj cel / źródło oraz kwotę transakcji' }, { status: 400 });
      }
      const parsedAmount = parseAmount(amount);
      if (!parsedAmount) {
        return NextResponse.json({ error: INVALID_AMOUNT }, { status: 400 });
      }
      const db = await readDatabaseAsync();
      if (!db.treasuryExpenses) db.treasuryExpenses = [];
      const newTransaction = {
        id: `tex_${Date.now()}`,
        type: type === 'INCOME' ? ('INCOME' as const) : ('EXPENSE' as const),
        title: title.trim(),
        amount: parsedAmount,
        date: date || new Date().toISOString().slice(0, 10),
        category: category || (type === 'INCOME' ? 'SPONSOR' : 'SPRZET'),
        description: description ? description.trim() : '',
        createdByName: `${user.name} (${user.role === 'KIEROWNIK' ? 'Kierownik' : user.isCaptain ? 'Kapitan' : user.role === 'TRENER' ? 'Trener' : 'Zarząd'})`
      };
      db.treasuryExpenses.unshift(newTransaction);
      await writeDatabaseAsync(db);
      return NextResponse.json({
        success: true,
        transaction: newTransaction,
        expense: newTransaction,
        message: `Zarejestrowano ${newTransaction.type === 'INCOME' ? 'przychód' : 'wydatek'}: ${newTransaction.title} (${newTransaction.amount} zł)`
      });
    }

    if (!hasPermission(user, 'canManageFees')) {
      return NextResponse.json({ error: 'Tylko Kierownik drużyny lub uprawniona osoba może zarządzać i tworzyć składki' }, { status: 403 });
    }

    const { title, amount, dueDate, type, description } = body;

    if (!title || !amount || !dueDate) {
      return NextResponse.json({ error: 'Uzupełnij tytuł, kwotę oraz termin płatności' }, { status: 400 });
    }
    const parsedAmount = parseAmount(amount);
    if (!parsedAmount) {
      return NextResponse.json({ error: INVALID_AMOUNT }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const newFee: Fee = {
      id: `fee_${Date.now()}`,
      title: title.trim(),
      amount: parsedAmount,
      dueDate,
      type: (type as FeeType) || 'MIESIECZNA',
      description: description ? description.trim() : '',
      createdById: user.id,
      createdByName: user.name,
      createdAt: new Date().toISOString()
    };

    db.fees.push(newFee);

    const players = db.users.filter(u => u.role === 'ZAWODNIK');
    players.forEach(player => addPendingPayment(db, newFee, player, `Składka: ${newFee.title}`));

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      fee: newFee,
      message: `Nowa składka "${newFee.title}" na kwotę ${newFee.amount} zł została utworzona dla ${players.length} zawodników!`
    });
  } catch (error) {
    console.error('Create fee error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas dodawania składki' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    const canManage = hasPermission(user, 'canManageFees');
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do usuwania operacji finansowych' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const transactionId = searchParams.get('transactionId');
    if (transactionId) {
      const db = await readDatabaseAsync();
      if (db.treasuryExpenses) {
        db.treasuryExpenses = db.treasuryExpenses.filter(t => t.id !== transactionId);
        await writeDatabaseAsync(db);
      }
      return NextResponse.json({ success: true, message: 'Wpis z księgi wydatków/przychodów został usunięty' });
    }

    const paymentId = searchParams.get('paymentId');
    if (paymentId) {
      const db = await readDatabaseAsync();
      const payment = db.payments.find(p => p.id === paymentId);
      if (!payment) {
        return NextResponse.json({ error: 'Nie znaleziono płatności' }, { status: 404 });
      }
      payment.status = 'OCZEKUJE';
      delete payment.paidAt;
      delete payment.paymentMethod;
      delete payment.transactionId;
      delete payment.verifiedByManager;
      delete payment.overpayment;
      delete payment.splitTarget;
      if (payment.baseAmount) {
        payment.amount = payment.baseAmount;
      }
      await writeDatabaseAsync(db);
      return NextResponse.json({ success: true, message: `Status wpłaty dla zawodnika ${payment.userName} został cofnięty (oczekuje na wpłatę).` });
    }

    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Brak ID składki, wpłaty lub transakcji' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    db.fees = db.fees.filter(f => f.id !== id);
    db.payments = db.payments.filter(p => p.feeId !== id);
    await writeDatabaseAsync(db);

    return NextResponse.json({ success: true, message: 'Składka oraz powiązane płatności zostały usunięte' });
  } catch (error) {
    return NextResponse.json({ error: 'Błąd podczas usuwania' }, { status: 500 });
  }
}

