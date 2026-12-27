import { NextResponse } from 'next/server';
import { readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getServerUser, hasPermission } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { PaymentMethod } from '@/lib/types';

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request, 'Rejestracja wpłat w zarchiwizowanym sezonie jest zablokowana.');
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const body = await request.json();
    const { paymentId, method, blikCode, note, customAmount, splitTarget } = body;

    if (!paymentId) {
      return NextResponse.json({ error: 'Brak ID płatności' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const payment = db.payments.find(p => p.id === paymentId);

    if (!payment) {
      return NextResponse.json({ error: 'Płatność nie została znaleziona' }, { status: 404 });
    }

    const isOwner = payment.userId === user.id;
    const canManage = hasPermission(user, 'canManageFees');
    if (!isOwner && !canManage) {
      return NextResponse.json({ error: 'Nie masz uprawnień do opłacenia tej składki' }, { status: 403 });
    }

    if (payment.status === 'OPLACONE' && !canManage) {
      return NextResponse.json({ error: 'Ta składka jest już opłacona.' }, { status: 400 });
    }

    const ALLOWED_METHODS: PaymentMethod[] = ['BLIK', 'PRZELEW', 'KARTA', 'GOTOWKA'];
    const paymentMethod: PaymentMethod = method || 'BLIK';
    if (!ALLOWED_METHODS.includes(paymentMethod)) {
      return NextResponse.json({ error: 'Nieobsługiwana metoda płatności' }, { status: 400 });
    }
    let transactionId = '';

    if (paymentMethod === 'BLIK') {
      if (!/^\d{6}$/.test(String(blikCode ?? '').replace(/\s+/g, ''))) {
        return NextResponse.json({ error: 'Podaj poprawny 6-cyfrowy kod BLIK' }, { status: 400 });
      }
      transactionId = `BLK-${Math.floor(100000 + Math.random() * 900000)}`;
    } else if (paymentMethod === 'KARTA') {
      transactionId = `CRD-${Date.now().toString().slice(-8)}`;
    } else if (paymentMethod === 'PRZELEW') {
      transactionId = `PRZ-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    } else {
      transactionId = `GOT-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const originalFeeAmount = payment.baseAmount || payment.amount;
    const parsedCustom = Number(customAmount);
    const requestedAmount = customAmount !== undefined && Number.isFinite(parsedCustom) && parsedCustom > 0 ? Math.round(parsedCustom * 100) / 100 : originalFeeAmount;
    if (requestedAmount > 100000) {
      return NextResponse.json({ error: 'Kwota wpłaty jest zbyt wysoka.' }, { status: 400 });
    }

    if (!canManage && requestedAmount < originalFeeAmount) {
      return NextResponse.json({ 
        error: `Kwota wpłaty (${requestedAmount} zł) nie może być niższa niż wymagana składka (${originalFeeAmount} zł). Skontaktuj się ze sztabem w celu indywidualnego rozliczenia.` 
      }, { status: 400 });
    }

    const finalAmount = requestedAmount;
    
    payment.baseAmount = originalFeeAmount;
    payment.amount = finalAmount;
    if (finalAmount > originalFeeAmount) {
      payment.overpayment = Math.round((finalAmount - originalFeeAmount) * 100) / 100;
      payment.splitTarget = splitTarget || 'FUNDUSZ_DRUZYNY';
    } else {
      // Korekta wpłaty przez kierownika nie może zostawić starej nadpłaty w skarbcu
      delete payment.overpayment;
      delete payment.splitTarget;
    }

    payment.status = 'OPLACONE';
    payment.paidAt = new Date().toISOString();
    payment.paymentMethod = paymentMethod;
    payment.transactionId = transactionId;
    payment.verifiedByManager = canManage;
    if (note) {
      payment.note = String(note).slice(0, 500);
    }

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      payment,
      transactionId,
      message: payment.overpayment && payment.overpayment > 0 
        ? `Płatność na kwotę ${payment.amount} zł (${paymentMethod}) zrealizowana! Nadpłata ${payment.overpayment} zł została zasilona do wspólnego skarbca drużyny.`
        : `Płatność na kwotę ${payment.amount} zł (${paymentMethod}) została pomyślnie zrealizowana!`,
    });
  } catch (error) {
    console.error('Payment error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas przetwarzania płatności' }, { status: 500 });
  }
}

