-- Supabase Schema for Personal Finance Dashboard
-- Run this in your Supabase SQL Editor (supabase.com > your project > SQL Editor)

-- Transactions table
CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    amount DECIMAL(12,2) NOT NULL,
    description TEXT,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    account TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Payslips table
CREATE TABLE IF NOT EXISTS payslips (
    id TEXT PRIMARY KEY,
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    year INTEGER NOT NULL,
    basic_salary DECIMAL(12,2) DEFAULT 0,
    incentive DECIMAL(12,2) DEFAULT 0,
    performance_pay DECIMAL(12,2) DEFAULT 0,
    gross_earnings DECIMAL(12,2) DEFAULT 0,
    late_deduction DECIMAL(12,2) DEFAULT 0,
    gross_pay DECIMAL(12,2) DEFAULT 0,
    salary_advance DECIMAL(12,2) DEFAULT 0,
    loan_deduction DECIMAL(12,2) DEFAULT 0,
    apit DECIMAL(12,2) DEFAULT 0,
    epf_employee DECIMAL(12,2) DEFAULT 0,
    stamp_duty DECIMAL(12,2) DEFAULT 0,
    net_pay DECIMAL(12,2) DEFAULT 0,
    bank_account TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(month, year)
);

-- Budgets table
CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    year INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(category, month, year)
);

-- Accounts table
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    bank TEXT NOT NULL,
    bank_class TEXT,
    type TEXT NOT NULL,
    number TEXT,
    branch TEXT,
    balance DECIMAL(12,2) DEFAULT 0,
    updated_at TIMESTAMPTZ
);

-- Allow public access (personal app, single user)
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all transactions" ON transactions FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all payslips" ON payslips FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all budgets" ON budgets FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all accounts" ON accounts FOR ALL USING (true) WITH CHECK (true);
