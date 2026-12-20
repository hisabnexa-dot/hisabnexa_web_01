import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Expense, ExpenseCategory, Language, PaymentMethod } from '../types';
import {
  EXPENSE_CATEGORIES,
  formatCount,
  formatExpenseCategory,
  formatMoney,
  formatMonthLabel,
  getTodayISO,
} from '../data/translations';
import { ensureUuid, generateUuid } from '../services/supabaseService';

interface MonthlyExpensesViewProps {
  lang: Language;
  expenses: Expense[];
  onBack: () => void;
  onSaveExpense: (expense: Expense) => Promise<void> | void;
  onDeleteExpense: (id: string) => Promise<void> | void;
  isOwner: boolean;
  initialOpenAdd?: boolean;
  onConsumeInitialOpenAdd?: () => void;
}

const PAGE_SIZE = 25;

export const MonthlyExpensesView: React.FC<MonthlyExpensesViewProps> = ({
  lang,
  expenses,
  onBack,
  onSaveExpense,
  onDeleteExpense,
  isOwner,
  initialOpenAdd = false,
  onConsumeInitialOpenAdd,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayISO().slice(0, 7));
  const [dateFilter, setDateFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Add / Edit / View Expense Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseDate, setExpenseDate] = useState(getTodayISO());
  const [expenseName, setExpenseName] = useState('');
  const [expenseCat, setExpenseCat] = useState<ExpenseCategory>('other');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expensePayment, setExpensePayment] = useState<PaymentMethod>('CASH');

  const openAddModal = () => {
    setEditingExpense(null);
    setExpenseDate(getTodayISO());
    setExpenseName('');
    setExpenseCat('other');
    setExpenseDesc('');
    setExpenseAmount('');
    setExpensePayment('CASH');
    setModalOpen(true);
  };

  useEffect(() => {
    if (initialOpenAdd) {
      openAddModal();
      onConsumeInitialOpenAdd?.();
    }
  }, [initialOpenAdd, onConsumeInitialOpenAdd]);

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setExpenseDate(exp.expenseDate);
    setExpenseName(exp.name);
    setExpenseCat(exp.category);
    setExpenseDesc(exp.description || '');
    setExpenseAmount(String(exp.amount));
    setExpensePayment(exp.paymentMethod || 'CASH');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expenseAmount) || 0;
    if (!expenseName.trim() || amt <= 0) return;

    const saved: Expense = {
      id: editingExpense ? ensureUuid(editingExpense.id) : generateUuid(),
      expenseDate: expenseDate || getTodayISO(),
      name: expenseName.trim(),
      category: expenseCat,
      description: expenseDesc.trim(),
      amount: amt,
      paymentMethod: expensePayment,
      createdAt: editingExpense?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await onSaveExpense(saved);
    setModalOpen(false);
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    setDateFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const monthlyExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.expenseDate.startsWith(selectedMonth))
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    [expenses, selectedMonth]
  );

  const dailySummary = useMemo(() => {
    const map = new Map<string, { date: string; count: number; total: number }>();
    monthlyExpenses.forEach((e) => {
      const existing = map.get(e.expenseDate);
      if (existing) {
        existing.count += 1;
        existing.total += e.amount;
      } else {
        map.set(e.expenseDate, { date: e.expenseDate, count: 1, total: e.amount });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [monthlyExpenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthlyExpenses.filter((e) => {
      if (dateFilter && e.expenseDate !== dateFilter) return false;
      if (fromDate && e.expenseDate < fromDate) return false;
      if (toDate && e.expenseDate > toDate) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (q) {
        const hay = `${e.name} ${e.description || ''} ${formatExpenseCategory(e.category, lang)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthlyExpenses, dateFilter, fromDate, toDate, categoryFilter, search, lang]);

  const totals = useMemo(() => {
    const todayIso = getTodayISO();
    const totalAmount = filtered.reduce((s, e) => s + e.amount, 0);
    const todayAmount = monthlyExpenses
      .filter((e) => e.expenseDate === todayIso)
      .reduce((s, e) => s + e.amount, 0);
    return {
      totalAmount,
      todayAmount,
      count: filtered.length,
    };
  }, [filtered, monthlyExpenses]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-full bg-white border border-[#EFE3E4] hover:bg-[#FAF0F1] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#1F1214]" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-[#1F1214]">
              {lang === 'bn' ? 'মাসিক খরচের বিস্তারিত হিসাব' : 'Monthly Expenses Details'}
            </h2>
            <p className="text-xs text-[#7D6669]">{formatMonthLabel(selectedMonth, lang)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-white border border-[#EFE3E4] rounded-xl px-2 py-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg hover:bg-[#FAF0F1] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedMonth(e.target.value);
                  setDateFilter('');
                  setFromDate('');
                  setToDate('');
                  setPage(1);
                }
              }}
              className="text-sm font-bold text-[#1F1214] bg-transparent focus:outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg hover:bg-[#FAF0F1] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নতুন খরচ যোগ' : 'Add Expense'}</span>
          </button>
        </div>
      </div>

      {/* Top Monthly Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মাসিক মোট খরচ' : 'Total Monthly Expenses'}
          </div>
          <div className="text-2xl font-extrabold text-[#8C0D18] tabular-nums mt-1">
            {formatMoney(totals.totalAmount, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'আজকের খরচ' : "Today's Expenses"}
          </div>
          <div className="text-2xl font-extrabold text-[#1F1214] tabular-nums mt-1">
            {formatMoney(totals.todayAmount, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট খরচের এন্ট্রি' : 'Expense Entries'}
          </div>
          <div className="text-2xl font-extrabold text-[#1F1214] tabular-nums mt-1">
            {formatCount(totals.count, lang)}
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'সার্চ (নাম বা বিবরণ)' : 'Search (Name or description)'}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'খরচের নাম লিখুন...' : 'Search expense...'}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as any);
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
          >
            <option value="all">{lang === 'bn' ? 'সব ক্যাটাগরি' : 'All Categories'}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'bn' ? c.bn : c.en}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'তারিখ হতে' : 'From Date'}
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
          />
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
              {lang === 'bn' ? 'তারিখ পর্যন্ত' : 'To Date'}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
            />
          </div>
          {(dateFilter || fromDate || toDate || categoryFilter !== 'all' || search) && (
            <button
              type="button"
              onClick={() => {
                setDateFilter('');
                setFromDate('');
                setToDate('');
                setCategoryFilter('all');
                setSearch('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-[#E7D7D8] text-xs font-bold text-[#8C0D18] hover:bg-[#FDF0F1] cursor-pointer"
            >
              {lang === 'bn' ? 'রিসেট' : 'Reset'}
            </button>
          )}
        </div>
      </section>

      {/* Daily Expense Summary */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFE3E4] flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-[#1F1214]">
            <Calendar className="w-4 h-4 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'দৈনিক খরচের সারসংক্ষেপ' : 'Daily Expense Breakdown'}</span>
          </div>
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs font-bold text-[#8C0D18] underline cursor-pointer"
            >
              {lang === 'bn' ? 'সব দিন দেখুন' : 'Show All Days'}
            </button>
          )}
        </div>
        {dailySummary.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#7D6669]">
            {lang === 'bn' ? 'এই মাসে কোনো খরচ রেকর্ড করা হয়নি।' : 'No expenses recorded this month.'}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold">
                <tr>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-4 text-center">{lang === 'bn' ? 'এন্ট্রি' : 'Entries'}</th>
                  <th className="py-2.5 px-4 text-right">{lang === 'bn' ? 'মোট খরচ' : 'Total Expense'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {dailySummary.map((d) => (
                  <tr
                    key={d.date}
                    onClick={() => {
                      setDateFilter(dateFilter === d.date ? '' : d.date);
                      setPage(1);
                    }}
                    className={`cursor-pointer transition-colors ${
                      dateFilter === d.date ? 'bg-[#FDF0F1]' : 'hover:bg-[#FAF5F5]'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono-num font-bold text-[#1F1214]">{d.date}</td>
                    <td className="py-2.5 px-4 text-center tabular-nums">
                      {formatCount(d.count, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-extrabold text-[#8C0D18] tabular-nums">
                      {formatMoney(d.total, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Every Expense Table */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        {paged.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-[#7D6669]">
              {lang === 'bn' ? 'কোনো খরচের রেকর্ড পাওয়া যায়নি।' : 'No expense records found.'}
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-[#8C0D18] text-white text-xs font-bold cursor-pointer"
            >
              + {lang === 'bn' ? 'নতুন খরচ যোগ করুন' : 'Add Expense'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-4">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'খরচের নাম' : 'Expense Name'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'বিবরণ' : 'Description'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'পরিমাণ' : 'Amount'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {paged.map((exp) => (
                  <tr
                    key={exp.id}
                    onClick={() => openEditModal(exp)}
                    className="hover:bg-[#FCF8F8] cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono-num text-xs text-[#4B393B]">
                      {exp.expenseDate}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#1F1214]">{exp.name}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#8C0D18]">
                      {formatExpenseCategory(exp.category, lang)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#7D6669] max-w-[260px] truncate">
                      {exp.description || '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-[#1F1214] tabular-nums">
                      {formatMoney(exp.amount, lang)}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="p-2 rounded-lg hover:bg-[#FDF0F1] text-[#4B393B] hover:text-[#8C0D18] cursor-pointer"
                          title={lang === 'bn' ? 'সম্পাদনা' : 'Edit'}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(exp.id)}
                            className="p-2 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
                            title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#EFE3E4] flex items-center justify-between text-xs">
            <span className="text-[#7D6669]">
              {lang === 'bn'
                ? `পৃষ্ঠা ${formatCount(safePage, lang)} / ${formatCount(totalPages, lang)}`
                : `Page ${safePage} of ${totalPages}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                {lang === 'bn' ? 'পূর্ববর্তী' : 'Prev'}
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                {lang === 'bn' ? 'পরবর্তী' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl border border-[#EFE3E4] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#8C0D18] text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingExpense
                  ? lang === 'bn'
                    ? 'খরচ সম্পাদনা করুন'
                    : 'Edit Expense'
                  : lang === 'bn'
                  ? 'নতুন খরচ যোগ করুন'
                  : 'Add New Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'তারিখ *' : 'Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'খরচের নাম *' : 'Expense Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={expenseName}
                  onChange={(e) => setExpenseName(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: দোকান ভাড়া, বিদ্যুৎ বিল...' : 'e.g. Shop rent, utility bill'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
                  </label>
                  <select
                    value={expenseCat}
                    onChange={(e) => setExpenseCat(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'bn' ? c.bn : c.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'টাকার পরিমাণ (৳) *' : 'Amount (৳) *'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'বিবরণ (ঐচ্ছিক)' : 'Description (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={expenseDesc}
                  onChange={(e) => setExpenseDesc(e.target.value)}
                  placeholder={lang === 'bn' ? 'খরচের সংক্ষিপ্ত নোট...' : 'Short note...'}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'] as PaymentMethod[]).map((pm) => (
                    <button
                      type="button"
                      key={pm}
                      onClick={() => setExpensePayment(pm)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                        expensePayment === pm
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-white text-[#4B393B] border-[#E7D7D8]'
                      }`}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#E7D7D8] text-sm font-bold text-[#8C0D18] cursor-pointer"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-[#8C0D18] text-white text-sm font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'সেভ করুন' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
