import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Clock,
  Edit2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type {
  Employee,
  EmployeeStatus,
  PaymentMethod,
  SalaryPayment,
  SalaryPaymentStatus,
} from '../types/business';
import {
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
  toLocalDateInputValue,
} from '../utils/calculations';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatPeriodLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

const DEPARTMENT_PRESETS = [
  'Operations',
  'Sales',
  'Finance',
  'Inventory',
  'Customer Service',
  'Management',
  'Logistics',
];

export const EmployeesView: React.FC = () => {
  const {
    data,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    recordSalaryPayment,
    updateSalaryPayment,
    deleteSalaryPayment,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const employees = useMemo(() => (Array.isArray(data.employees) ? data.employees : []), [data.employees]);
  const salaryPayments = useMemo(
    () => (Array.isArray(data.salaryPayments) ? data.salaryPayments : []),
    [data.salaryPayments]
  );

  const [tab, setTab] = useState<'employees' | 'salaries'>('employees');
  const [empSearch, setEmpSearch] = useState('');
  const [empStatusFilter, setEmpStatusFilter] = useState<'ALL' | EmployeeStatus>('ALL');

  const [salSearch, setSalSearch] = useState('');
  const [salPeriodFilter, setSalPeriodFilter] = useState<string>('ALL');
  const [salStatusFilter, setSalStatusFilter] = useState<'ALL' | SalaryPaymentStatus>('ALL');

  // Employee modal state
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [empError, setEmpError] = useState<string | null>(null);
  const [empFullName, setEmpFullName] = useState('');
  const [empRole, setEmpRole] = useState('');
  const [empDepartment, setEmpDepartment] = useState('Operations');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empSalary, setEmpSalary] = useState('');
  const [empMethod, setEmpMethod] = useState<PaymentMethod>('Mobile Money');
  const [empStartDate, setEmpStartDate] = useState(() => toLocalDateInputValue());
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('active');
  const [empNotes, setEmpNotes] = useState('');

  // Salary payment modal state
  const [salModalOpen, setSalModalOpen] = useState(false);
  const [editingSalary, setEditingSalary] = useState<SalaryPayment | null>(null);
  const [salError, setSalError] = useState<string | null>(null);
  const [salEmployeeId, setSalEmployeeId] = useState('');
  const [salPeriod, setSalPeriod] = useState(() => getCurrentPeriod());
  const [salAmount, setSalAmount] = useState('');
  const [salBonus, setSalBonus] = useState('0');
  const [salDeductions, setSalDeductions] = useState('0');
  const [salDate, setSalDate] = useState(() => toLocalDateInputValue());
  const [salMethod, setSalMethod] = useState<PaymentMethod>('Mobile Money');
  const [salStatus, setSalStatus] = useState<SalaryPaymentStatus>('paid');
  const [salReference, setSalReference] = useState('');
  const [salNotes, setSalNotes] = useState('');
  const [salRecordExpense, setSalRecordExpense] = useState(true);

  // Delete confirmations
  const [deleteEmpTarget, setDeleteEmpTarget] = useState<Employee | null>(null);
  const [deleteSalTarget, setDeleteSalTarget] = useState<SalaryPayment | null>(null);

  const currentPeriod = getCurrentPeriod();

  const summary = useMemo(() => {
    const activeEmployees = employees.filter((e) => e.status === 'active');
    const monthlyCommitment = activeEmployees.reduce(
      (sum, e) => sum + Number(e.monthlySalary || 0),
      0
    );
    const periodPayments = salaryPayments.filter((p) => p.payPeriod === currentPeriod);
    const paidThisMonth = periodPayments
      .filter((p) => p.status === 'paid' || p.status === 'partial')
      .reduce((sum, p) => sum + Number(p.netAmount || 0), 0);
    const pendingThisMonth = periodPayments
      .filter((p) => p.status === 'pending')
      .reduce((sum, p) => sum + Number(p.netAmount || 0), 0);

    const paidEmployeeIds = new Set(
      periodPayments
        .filter((p) => p.status === 'paid')
        .map((p) => p.employeeId)
    );
    const pendingEmployeeIds = new Set(
      periodPayments
        .filter((p) => p.status === 'pending' || p.status === 'partial')
        .map((p) => p.employeeId)
    );

    return {
      activeCount: activeEmployees.length,
      totalCount: employees.length,
      monthlyCommitment,
      paidThisMonth,
      pendingThisMonth,
      paidCount: paidEmployeeIds.size,
      paidEmployeeIds,
      pendingEmployeeIds,
    };
  }, [employees, salaryPayments, currentPeriod]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([currentPeriod]);
    for (const p of salaryPayments) {
      if (p.payPeriod) set.add(p.payPeriod);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [salaryPayments, currentPeriod]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (empStatusFilter !== 'ALL' && e.status !== empStatusFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q)
      );
    });
  }, [employees, empSearch, empStatusFilter]);

  const filteredSalaries = useMemo(() => {
    const q = salSearch.trim().toLowerCase();
    return salaryPayments.filter((p) => {
      if (salPeriodFilter !== 'ALL' && p.payPeriod !== salPeriodFilter) return false;
      if (salStatusFilter !== 'ALL' && p.status !== salStatusFilter) return false;
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.payPeriod.toLowerCase().includes(q) ||
        (p.reference || '').toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [salaryPayments, salSearch, salPeriodFilter, salStatusFilter]);

  const filteredSalariesTotal = useMemo(
    () => filteredSalaries.reduce((sum, p) => sum + Number(p.netAmount || 0), 0),
    [filteredSalaries]
  );

  // Employee modal handlers
  const openCreateEmployee = () => {
    setEditingEmployee(null);
    setEmpError(null);
    setEmpFullName('');
    setEmpRole('');
    setEmpDepartment('Operations');
    setEmpPhone('');
    setEmpEmail('');
    setEmpSalary('');
    setEmpMethod('Mobile Money');
    setEmpStartDate(toLocalDateInputValue());
    setEmpStatus('active');
    setEmpNotes('');
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpError(null);
    setEmpFullName(emp.fullName);
    setEmpRole(emp.role);
    setEmpDepartment(emp.department || 'Operations');
    setEmpPhone(emp.phone || '');
    setEmpEmail(emp.email || '');
    setEmpSalary(String(emp.monthlySalary));
    setEmpMethod(emp.paymentMethod);
    setEmpStartDate(toLocalDateInputValue(new Date(emp.startDate)));
    setEmpStatus(emp.status);
    setEmpNotes(emp.notes || '');
    setEmpModalOpen(true);
  };

  const handleEmployeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError(null);
    const salaryNum = Number(empSalary);
    if (!empFullName.trim()) {
      setEmpError('Employee full name is required.');
      return;
    }
    if (!empRole.trim()) {
      setEmpError('Role / title is required.');
      return;
    }
    if (!Number.isFinite(salaryNum) || salaryNum < 0) {
      setEmpError('Enter a valid monthly salary amount.');
      return;
    }

    const startDateIso = new Date(`${empStartDate}T12:00:00`).toISOString();
    if (editingEmployee) {
      const res = updateEmployee(editingEmployee.id, {
        fullName: empFullName,
        role: empRole,
        department: empDepartment,
        phone: empPhone,
        email: empEmail,
        monthlySalary: salaryNum,
        paymentMethod: empMethod,
        startDate: startDateIso,
        status: empStatus,
        notes: empNotes,
      });
      if (!res.ok) {
        setEmpError(res.error || 'Could not update employee.');
        return;
      }
    } else {
      const res = addEmployee({
        fullName: empFullName,
        role: empRole,
        department: empDepartment,
        phone: empPhone,
        email: empEmail,
        monthlySalary: salaryNum,
        paymentMethod: empMethod,
        startDate: startDateIso,
        status: empStatus,
        notes: empNotes,
      });
      if (!res.ok) {
        setEmpError(res.error || 'Could not add employee.');
        return;
      }
    }
    setEmpModalOpen(false);
  };

  // Salary modal handlers
  const openCreateSalary = (preselectedEmployee?: Employee) => {
    const target =
      preselectedEmployee || employees.find((e) => e.status === 'active') || employees[0];
    setEditingSalary(null);
    setSalError(null);
    setSalEmployeeId(target?.id || '');
    setSalPeriod(currentPeriod);
    setSalAmount(target ? String(target.monthlySalary) : '');
    setSalBonus('0');
    setSalDeductions('0');
    setSalDate(toLocalDateInputValue());
    setSalMethod(target?.paymentMethod || 'Mobile Money');
    setSalStatus('paid');
    setSalReference('');
    setSalNotes('');
    setSalRecordExpense(true);
    setSalModalOpen(true);
  };

  const openEditSalary = (payment: SalaryPayment) => {
    setEditingSalary(payment);
    setSalError(null);
    setSalEmployeeId(payment.employeeId);
    setSalPeriod(payment.payPeriod);
    setSalAmount(String(payment.amount));
    setSalBonus(String(payment.bonus || 0));
    setSalDeductions(String(payment.deductions || 0));
    setSalDate(toLocalDateInputValue(new Date(payment.paymentDate)));
    setSalMethod(payment.paymentMethod);
    setSalStatus(payment.status);
    setSalReference(payment.reference || '');
    setSalNotes(payment.notes || '');
    setSalRecordExpense(false);
    setSalModalOpen(true);
  };

  const handleSalaryEmployeeChange = (nextId: string) => {
    setSalEmployeeId(nextId);
    const emp = employees.find((e) => e.id === nextId);
    if (emp) {
      setSalAmount(String(emp.monthlySalary));
      setSalMethod(emp.paymentMethod);
    }
  };

  const computedNetPay = useMemo(() => {
    const base = Number(salAmount || 0);
    const bonus = Number(salBonus || 0);
    const ded = Number(salDeductions || 0);
    if (!Number.isFinite(base) || !Number.isFinite(bonus) || !Number.isFinite(ded)) return 0;
    return Math.max(0, base + bonus - ded);
  }, [salAmount, salBonus, salDeductions]);

  const handleSalarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSalError(null);
    const paymentDateIso = new Date(`${salDate}T12:00:00`).toISOString();

    if (editingSalary) {
      const res = updateSalaryPayment(editingSalary.id, {
        payPeriod: salPeriod,
        amount: Number(salAmount || 0),
        bonus: Number(salBonus || 0),
        deductions: Number(salDeductions || 0),
        paymentDate: paymentDateIso,
        paymentMethod: salMethod,
        status: salStatus,
        reference: salReference,
        notes: salNotes,
      });
      if (!res.ok) {
        setSalError(res.error || 'Could not update salary payment.');
        return;
      }
    } else {
      const res = recordSalaryPayment(
        {
          employeeId: salEmployeeId,
          payPeriod: salPeriod,
          amount: Number(salAmount || 0),
          bonus: Number(salBonus || 0),
          deductions: Number(salDeductions || 0),
          paymentDate: paymentDateIso,
          paymentMethod: salMethod,
          status: salStatus,
          reference: salReference,
          notes: salNotes,
        },
        salRecordExpense
      );
      if (!res.ok) {
        setSalError(res.error || 'Could not record salary payment.');
        return;
      }
    }
    setSalModalOpen(false);
    setTab('salaries');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
            Team & Payroll
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Employees & Salaries
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Manage staff profiles, monthly salaries, and payroll payouts synced across devices in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openCreateSalary()}
            disabled={employees.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#090909] transition-colors hover:bg-[#c59f2e] disabled:opacity-50"
          >
            <Banknote className="h-4 w-4" />
            <span>Pay Salary</span>
          </button>
          <button
            type="button"
            onClick={openCreateEmployee}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#090909] dark:bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#FFFFFF] dark:text-[#090909] transition-colors hover:bg-[#090909]/85 dark:hover:bg-[#FFFFFF]/85"
          >
            <Plus className="h-4 w-4 text-[#D4AF37]" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Active Employees
            </p>
            <Users className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {summary.activeCount}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {summary.totalCount} total staff on record
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Monthly Payroll
            </p>
            <Banknote className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(summary.monthlyCommitment, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Active salary commitment
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Paid ({formatPeriodLabel(currentPeriod)})
            </p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(summary.paidThisMonth, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {summary.paidCount} of {summary.activeCount} active paid
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Pending Payroll
            </p>
            <Clock className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(summary.pendingThisMonth, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Scheduled unpaid for {formatPeriodLabel(currentPeriod)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/12">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('employees')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              tab === 'employees'
                ? 'border-[#D4AF37] text-[#090909] dark:text-[#FFFFFF]'
                : 'border-transparent text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            Employees ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('salaries')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              tab === 'salaries'
                ? 'border-[#D4AF37] text-[#090909] dark:text-[#FFFFFF]'
                : 'border-transparent text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            Salary Payments ({salaryPayments.length})
          </button>
        </div>
      </div>

      {/* EMPLOYEES TAB */}
      {tab === 'employees' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, role, department, or phone..."
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] pl-9 pr-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              {(['ALL', 'active', 'inactive'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setEmpStatusFilter(statusKey)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    empStatusFilter === statusKey
                      ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#FFFFFF] dark:text-[#090909]'
                      : 'border border-[#090909]/15 dark:border-[#FFFFFF]/15 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37]'
                  }`}
                >
                  {statusKey === 'ALL' ? 'All' : statusKey === 'active' ? 'Active' : 'Inactive'}
                </button>
              ))}
            </div>
          </div>

          {filteredEmployees.length === 0 ? (
            <EmptyState
              icon={Users}
              title={employees.length === 0 ? 'No employees added yet' : 'No matching employees'}
              description={
                employees.length === 0
                  ? 'Add your team members with their monthly salaries to track payroll and sync expenses automatically.'
                  : 'Adjust your search or status filter to view other staff members.'
              }
              actionLabel={employees.length === 0 ? 'Add First Employee' : undefined}
              onAction={employees.length === 0 ? openCreateEmployee : undefined}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#FFFFFF]/[0.04] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3 text-right">Monthly Salary</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">{formatPeriodLabel(currentPeriod)}</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                    {filteredEmployees.map((emp) => {
                      const isPaidThisMonth = summary.paidEmployeeIds.has(emp.id);
                      const isPendingThisMonth =
                        !isPaidThisMonth && summary.pendingEmployeeIds.has(emp.id);
                      return (
                        <tr
                          key={emp.id}
                          className="hover:bg-[#090909]/[0.02] dark:hover:bg-[#FFFFFF]/[0.03] transition-colors"
                        >
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                              {emp.fullName}
                            </p>
                            <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {emp.role} · Started {formatDate(emp.startDate, dateFormat)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                            {emp.department}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                            <p className="font-mono">{emp.phone || '—'}</p>
                            {emp.email && (
                              <p className="text-[#090909]/50 dark:text-[#FFFFFF]/50">{emp.email}</p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                            {formatCurrency(emp.monthlySalary, currency)}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                            {emp.paymentMethod}
                          </td>
                          <td className="px-4 py-3.5">
                            {emp.status === 'inactive' ? (
                              <span className="text-xs text-[#090909]/40 dark:text-[#FFFFFF]/40">—</span>
                            ) : isPaidThisMonth ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Paid
                              </span>
                            ) : isPendingThisMonth ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#D4AF37]/15 px-2 py-0.5 text-[11px] font-semibold text-[#9a7b16] dark:text-[#D4AF37]">
                                Pending
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                                Unpaid
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                emp.status === 'active'
                                  ? 'bg-[#090909] dark:bg-[#FFFFFF]/12 text-[#FFFFFF]'
                                  : 'bg-[#090909]/10 dark:bg-[#FFFFFF]/10 text-[#090909]/55 dark:text-[#FFFFFF]/50'
                              }`}
                            >
                              {emp.status === 'active' ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openCreateSalary(emp)}
                                title="Pay Salary"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-xs font-semibold text-[#090909] hover:bg-[#c59f2e]"
                              >
                                <Banknote className="h-3.5 w-3.5" />
                                <span>Pay</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditEmployee(emp)}
                                title="Edit Employee"
                                className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/15 p-1.5 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateEmployee(emp.id, {
                                    status: emp.status === 'active' ? 'inactive' : 'active',
                                  })
                                }
                                title={emp.status === 'active' ? 'Mark Inactive' : 'Reactivate'}
                                className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/15 p-1.5 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                              >
                                {emp.status === 'active' ? (
                                  <UserMinus className="h-3.5 w-3.5" />
                                ) : (
                                  <UserCheck className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteEmpTarget(emp)}
                                title="Delete Employee"
                                className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/15 p-1.5 text-rose-600 dark:text-rose-400 hover:border-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SALARY PAYMENTS TAB */}
      {tab === 'salaries' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
                <input
                  type="text"
                  value={salSearch}
                  onChange={(e) => setSalSearch(e.target.value)}
                  placeholder="Search employee, reference, or period..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] pl-9 pr-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <select
                value={salPeriodFilter}
                onChange={(e) => setSalPeriodFilter(e.target.value)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Months</option>
                {availablePeriods.map((period) => (
                  <option key={period} value={period}>
                    {formatPeriodLabel(period)}
                  </option>
                ))}
              </select>

              <select
                value={salStatusFilter}
                onChange={(e) => setSalStatusFilter(e.target.value as 'ALL' | SalaryPaymentStatus)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
              </select>
            </div>

            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-[#090909]/55 dark:text-[#FFFFFF]/55">
                Filtered Total
              </p>
              <p className="font-mono text-base font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                {formatCurrency(filteredSalariesTotal, currency)}
              </p>
            </div>
          </div>

          {filteredSalaries.length === 0 ? (
            <EmptyState
              icon={Banknote}
              title={
                salaryPayments.length === 0 ? 'No salary payments recorded yet' : 'No matching payouts'
              }
              description={
                salaryPayments.length === 0
                  ? 'Record employee salaries to track payroll history and automatically sync with operating expenses.'
                  : 'Try clearing your month, status, or search filter.'
              }
              actionLabel={
                salaryPayments.length === 0 && employees.length > 0 ? 'Record First Payment' : undefined
              }
              onAction={
                salaryPayments.length === 0 && employees.length > 0
                  ? () => openCreateSalary()
                  : undefined
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#FFFFFF]/[0.04] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Pay Period</th>
                      <th className="px-4 py-3 text-right">Base</th>
                      <th className="px-4 py-3 text-right">Bonus</th>
                      <th className="px-4 py-3 text-right">Deductions</th>
                      <th className="px-4 py-3 text-right">Net Paid</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                    {filteredSalaries.map((p) => (
                      <tr
                        key={p.id}
                        className="hover:bg-[#090909]/[0.02] dark:hover:bg-[#FFFFFF]/[0.03] transition-colors"
                      >
                        <td className="px-4 py-3.5 text-xs font-mono text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {formatDate(p.paymentDate, dateFormat)}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                            {p.employeeName}
                          </p>
                          <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            {p.role}
                            {p.reference ? ` · Ref: ${p.reference}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF]">
                          {formatPeriodLabel(p.payPeriod)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#090909]/80 dark:text-[#FFFFFF]/80">
                          {formatCurrency(p.amount, currency)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                          {p.bonus ? `+${formatCurrency(p.bonus, currency)}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-rose-600 dark:text-rose-400">
                          {p.deductions ? `-${formatCurrency(p.deductions, currency)}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                          {formatCurrency(p.netAmount, currency)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {p.paymentMethod}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                              p.status === 'paid'
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : p.status === 'partial'
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'bg-[#D4AF37]/15 text-[#9a7b16] dark:text-[#D4AF37]'
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            {p.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => updateSalaryPayment(p.id, { status: 'paid' })}
                                title="Mark as Paid"
                                className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                Mark Paid
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditSalary(p)}
                              title="Edit Payment"
                              className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/15 p-1.5 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteSalTarget(p)}
                              title="Delete Payment"
                              className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/15 p-1.5 text-rose-600 dark:text-rose-400 hover:border-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/70 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                  {editingEmployee ? 'Edit Employee' : 'Add Employee'}
                </h2>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  Staff profile and monthly salary synced in real time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/50 dark:text-[#FFFFFF]/50 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEmployeeSubmit} className="mt-5 space-y-4">
              {empError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {empError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={empFullName}
                    onChange={(e) => setEmpFullName(e.target.value)}
                    placeholder="e.g. Jean Claude Habimana"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Role / Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value)}
                    placeholder="e.g. Cashier, Accountant"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Department
                  </label>
                  <input
                    type="text"
                    list="dept-presets"
                    value={empDepartment}
                    onChange={(e) => setEmpDepartment(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <datalist id="dept-presets">
                    {DEPARTMENT_PRESETS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    placeholder="+2507..."
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    value={empEmail}
                    onChange={(e) => setEmpEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Monthly Salary ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={empSalary}
                    onChange={(e) => setEmpSalary(e.target.value)}
                    placeholder="250000"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Payment Method
                  </label>
                  <select
                    value={empMethod}
                    onChange={(e) => setEmpMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={empStartDate}
                    onChange={(e) => setEmpStartDate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Status
                  </label>
                  <select
                    value={empStatus}
                    onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={empNotes}
                    onChange={(e) => setEmpNotes(e.target.value)}
                    placeholder="Contract notes, bank/MoMo details..."
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#090909]/10 dark:border-[#FFFFFF]/10">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-sm font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#090909] hover:bg-[#c59f2e]"
                >
                  {editingEmployee ? 'Save Changes' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record / Edit Salary Payment Modal */}
      {salModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/70 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                  {editingSalary ? 'Edit Salary Payment' : 'Record Salary Payment'}
                </h2>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  Calculate net pay and keep payroll & expenses aligned automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSalModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/50 dark:text-[#FFFFFF]/50 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSalarySubmit} className="mt-5 space-y-4">
              {salError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {salError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Employee *
                  </label>
                  <select
                    required
                    disabled={Boolean(editingSalary)}
                    value={salEmployeeId}
                    onChange={(e) => handleSalaryEmployeeChange(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  >
                    <option value="">Select employee...</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName} — {e.role} ({formatCurrency(e.monthlySalary, currency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Pay Period *
                  </label>
                  <input
                    type="month"
                    required
                    value={salPeriod}
                    onChange={(e) => setSalPeriod(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={salDate}
                    onChange={(e) => setSalDate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Base Salary ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={salAmount}
                    onChange={(e) => setSalAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Bonus ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={salBonus}
                    onChange={(e) => setSalBonus(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Deductions ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={salDeductions}
                    onChange={(e) => setSalDeductions(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="flex flex-col justify-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9a7b16] dark:text-[#D4AF37]">
                    Net Payout
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(computedNetPay, currency)}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Payment Method
                  </label>
                  <select
                    value={salMethod}
                    onChange={(e) => setSalMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Payment Status
                  </label>
                  <select
                    value={salStatus}
                    onChange={(e) => setSalStatus(e.target.value as SalaryPaymentStatus)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="partial">Partial</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Reference / Receipt ID (optional)
                  </label>
                  <input
                    type="text"
                    value={salReference}
                    onChange={(e) => setSalReference(e.target.value)}
                    placeholder="e.g. MoMo TXN ID or bank slip"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={salNotes}
                    onChange={(e) => setSalNotes(e.target.value)}
                    placeholder="Advance adjustment, overtime details..."
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                {!editingSalary && (salStatus === 'paid' || salStatus === 'partial') && (
                  <label className="sm:col-span-2 flex items-center gap-2.5 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#FFFFFF]/[0.03] px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={salRecordExpense}
                      onChange={(e) => setSalRecordExpense(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#D4AF37]"
                    />
                    <span>Also record as Salaries operating expense in Reports & Income Statement</span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#090909]/10 dark:border-[#FFFFFF]/10">
                <button
                  type="button"
                  onClick={() => setSalModalOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-sm font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#090909] hover:bg-[#c59f2e]"
                >
                  {editingSalary ? 'Save Payment' : 'Record Salary Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmations */}
      <ConfirmModal
        open={Boolean(deleteEmpTarget)}
        title="Remove Employee"
        message={
          deleteEmpTarget
            ? `Remove ${deleteEmpTarget.fullName} from your active staff directory? Past salary payment records will remain intact for accounting.`
            : ''
        }
        confirmLabel="Remove Employee"
        onCancel={() => setDeleteEmpTarget(null)}
        onConfirm={() => {
          if (deleteEmpTarget) {
            deleteEmployee(deleteEmpTarget.id);
          }
          setDeleteEmpTarget(null);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteSalTarget)}
        title="Delete Salary Payment"
        message={
          deleteSalTarget
            ? deleteSalTarget.expenseId
              ? `Delete salary payment ${deleteSalTarget.id} for ${deleteSalTarget.employeeName} (${formatCurrency(deleteSalTarget.netAmount, currency)})? The linked Salaries operating expense will also be removed.`
              : `Delete salary payment ${deleteSalTarget.id} for ${deleteSalTarget.employeeName} (${formatCurrency(deleteSalTarget.netAmount, currency)})?`
            : ''
        }
        confirmLabel="Delete Payment"
        onCancel={() => setDeleteSalTarget(null)}
        onConfirm={() => {
          if (deleteSalTarget) {
            deleteSalaryPayment(deleteSalTarget.id, Boolean(deleteSalTarget.expenseId));
          }
          setDeleteSalTarget(null);
        }}
      />
    </div>
  );
};
