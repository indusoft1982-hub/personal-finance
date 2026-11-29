// ── Storage Layer (localStorage + optional Supabase) ──

const STORAGE_KEY = 'myfinance_data';

function getLocalData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const data = raw ? JSON.parse(raw) : {};
        return { transactions: [], payslips: [], budgets: [], accounts: [], profile: { name: 'Indunil R.', currency: 'LKR' }, ...data };
    } catch { return { transactions: [], payslips: [], budgets: [], accounts: [], profile: { name: 'Indunil R.', currency: 'LKR' } }; }
}

function saveLocalData(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

var supabaseClient = null;

function createSupabaseClient() {
    let url = localStorage.getItem('supabase_url');
    const key = localStorage.getItem('supabase_key');
    if (url && key && window.supabase) {
        url = url.replace(/\/+$/, '');
        supabaseClient = window.supabase.createClient(url, key);
        return true;
    }
    return false;
}

async function testSupabaseConnection() {
    if (!supabaseClient) return false;
    try {
        const { error } = await supabaseClient.from('transactions').select('id', { count: 'exact', head: true });
        if (error) throw error;
        return true;
    } catch (e) {
        console.error('Supabase test failed:', e);
        return false;
    }
}

function setConnectionUI(connected) {
    const el = document.getElementById('connectionStatus');
    if (connected) {
        el.textContent = 'Cloud';
        el.classList.add('connected');
    } else {
        el.textContent = 'Local';
        el.classList.remove('connected');
    }
}

async function syncDeletesForTable(table, localIds) {
    const { data: cloudRows } = await supabaseClient.from(table).select('id');
    if (!cloudRows) return;
    const toDelete = cloudRows.filter(r => !localIds.has(r.id)).map(r => r.id);
    if (toDelete.length) {
        await supabaseClient.from(table).delete().in('id', toDelete);
    }
}

async function syncToCloud() {
    if (!supabaseClient) return;
    try {
        const localTxnIds = new Set(DB.data.transactions.map(t => t.id));
        if (DB.data.transactions.length) {
            const rows = DB.data.transactions.map(t => ({
                id: t.id, category: t.category, type: t.type,
                amount: t.amount, description: t.description || '',
                date: t.date, account: t.account || '', created_at: t.created_at
            }));
            const { error } = await supabaseClient.from('transactions').upsert(rows, { onConflict: 'id' });
            if (error) console.error('Sync transactions:', error);
        }
        await syncDeletesForTable('transactions', localTxnIds);

        const localPsIds = new Set(DB.data.payslips.map(p => p.id));
        if (DB.data.payslips.length) {
            const rows = DB.data.payslips.map(p => ({
                id: p.id, month: p.month, year: p.year,
                basic_salary: p.basic_salary || 0, incentive: p.incentive || 0,
                performance_pay: p.performance_pay || 0, gross_earnings: p.gross_earnings || 0,
                late_deduction: p.late_deduction || 0, gross_pay: p.gross_pay || 0,
                salary_advance: p.salary_advance || 0, loan_deduction: p.loan_deduction || 0,
                apit: p.apit || 0, epf_employee: p.epf_employee || 0,
                stamp_duty: p.stamp_duty || 0, net_pay: p.net_pay || 0,
                bank_account: p.bank_account || '', created_at: p.created_at
            }));
            const { error } = await supabaseClient.from('payslips').upsert(rows, { onConflict: 'id' });
            if (error) console.error('Sync payslips:', error);
        }
        await syncDeletesForTable('payslips', localPsIds);

        const localAccIds = new Set(DB.data.accounts.map(a => a.id));
        if (DB.data.accounts.length) {
            const rows = DB.data.accounts.map(a => ({
                id: a.id, bank: a.bank, bank_class: a.bankClass || '',
                type: a.type, number: a.number || '', branch: a.branch || '',
                balance: a.balance || 0, updated_at: a.updated_at
            }));
            const { error } = await supabaseClient.from('accounts').upsert(rows, { onConflict: 'id' });
            if (error) console.error('Sync accounts:', error);
        }
        await syncDeletesForTable('accounts', localAccIds);

        const localBudIds = new Set(DB.data.budgets.map(b => b.id));
        if (DB.data.budgets.length) {
            const rows = DB.data.budgets.map(b => ({
                id: b.id, category: b.category, amount: b.amount,
                month: b.month, year: b.year
            }));
            const { error } = await supabaseClient.from('budgets').upsert(rows, { onConflict: 'id' });
            if (error) console.error('Sync budgets:', error);
        }
        await syncDeletesForTable('budgets', localBudIds);
    } catch (e) { console.error('syncToCloud error:', e); }
}

async function syncFromCloud() {
    if (!supabaseClient) return false;
    try {
        const [txnRes, psRes, accRes, budRes] = await Promise.all([
            supabaseClient.from('transactions').select('*'),
            supabaseClient.from('payslips').select('*'),
            supabaseClient.from('accounts').select('*'),
            supabaseClient.from('budgets').select('*')
        ]);

        let changed = false;

        if (txnRes.data) {
            const cloudIds = new Set(txnRes.data.map(t => t.id));
            const local = new Map(DB.data.transactions.map(t => [t.id, t]));
            txnRes.data.forEach(t => { if (!local.has(t.id)) { DB.data.transactions.push(t); changed = true; } });
            const before = DB.data.transactions.length;
            DB.data.transactions = DB.data.transactions.filter(t => cloudIds.has(t.id));
            if (DB.data.transactions.length !== before) changed = true;
        }
        if (psRes.data) {
            const cloudIds = new Set(psRes.data.map(p => p.id));
            const local = new Map(DB.data.payslips.map(p => [p.id, p]));
            psRes.data.forEach(p => { if (!local.has(p.id)) { DB.data.payslips.push(p); changed = true; } });
            const before = DB.data.payslips.length;
            DB.data.payslips = DB.data.payslips.filter(p => cloudIds.has(p.id));
            if (DB.data.payslips.length !== before) changed = true;
        }
        if (accRes.data) {
            const cloudIds = new Set(accRes.data.map(a => a.id));
            accRes.data.forEach(a => {
                const existing = DB.data.accounts.find(x => x.id === a.id);
                if (existing) {
                    if (a.balance !== existing.balance) { existing.balance = a.balance; existing.updated_at = a.updated_at; changed = true; }
                } else {
                    DB.data.accounts.push({ ...a, bankClass: a.bank_class });
                    changed = true;
                }
            });
            const before = DB.data.accounts.length;
            DB.data.accounts = DB.data.accounts.filter(a => cloudIds.has(a.id));
            if (DB.data.accounts.length !== before) changed = true;
        }
        if (budRes.data) {
            const cloudIds = new Set(budRes.data.map(b => b.id));
            const local = new Map(DB.data.budgets.map(b => [b.id, b]));
            budRes.data.forEach(b => { if (!local.has(b.id)) { DB.data.budgets.push(b); changed = true; } });
            const before = DB.data.budgets.length;
            DB.data.budgets = DB.data.budgets.filter(b => cloudIds.has(b.id));
            if (DB.data.budgets.length !== before) changed = true;
        }

        if (changed) saveLocalData(DB.data);
        return true;
    } catch (e) {
        console.error('syncFromCloud error:', e);
        return false;
    }
}

function queueCloudSync() {
    if (!supabaseClient) return;
    if (queueCloudSync._timer) clearTimeout(queueCloudSync._timer);
    queueCloudSync._timer = setTimeout(() => syncToCloud(), 500);
}

// ── Data Access ──

const DB = {
    data: getLocalData(),

    save() { saveLocalData(this.data); queueCloudSync(); },

    addTransaction(t) {
        t.id = t.id || crypto.randomUUID();
        t.created_at = t.created_at || new Date().toISOString();
        this.data.transactions.push(t);
        this.save();
        return t;
    },

    deleteTransaction(id) {
        this.data.transactions = this.data.transactions.filter(t => t.id !== id);
        this.save();
        if (supabaseClient) supabaseClient.from('transactions').delete().eq('id', id).then(() => {});
    },

    getTransactions(filters = {}) {
        let txns = [...this.data.transactions];
        if (filters.type && filters.type !== 'all') txns = txns.filter(t => t.type === filters.type);
        if (filters.month && filters.month !== 'all') txns = txns.filter(t => t.date && t.date.startsWith(filters.month));
        if (filters.search) {
            const q = filters.search.toLowerCase();
            txns = txns.filter(t => (t.category + ' ' + (t.description || '')).toLowerCase().includes(q));
        }
        return txns.sort((a, b) => new Date(b.date) - new Date(a.date));
    },

    addPayslip(p) {
        p.id = p.id || crypto.randomUUID();
        p.created_at = p.created_at || new Date().toISOString();
        const existing = this.data.payslips.findIndex(x => x.month === p.month && x.year === p.year);
        if (existing >= 0) this.data.payslips[existing] = p;
        else this.data.payslips.push(p);
        this.save();
        return p;
    },

    getPayslips() {
        return [...this.data.payslips].sort((a, b) => (b.year * 100 + b.month) - (a.year * 100 + a.month));
    },

    setBudget(category, amount, month, year) {
        const existing = this.data.budgets.findIndex(b => b.category === category && b.month === month && b.year === year);
        if (existing >= 0) this.data.budgets[existing].amount = amount;
        else this.data.budgets.push({ id: crypto.randomUUID(), category, amount, month, year });
        this.save();
    },

    getBudgets(month, year) {
        return this.data.budgets.filter(b => b.month === month && b.year === year);
    },

    getAccounts() {
        return this.data.accounts || [];
    },

    updateAccountBalance(id, balance) {
        const acc = this.data.accounts.find(a => a.id === id);
        if (acc) {
            acc.balance = balance;
            acc.updated_at = new Date().toISOString();
            this.save();
        }
    },

    getMonthlyTotals() {
        const months = {};
        this.data.transactions.forEach(t => {
            const key = t.date ? t.date.substring(0, 7) : 'unknown';
            if (!months[key]) months[key] = { income: 0, expense: 0 };
            months[key][t.type] += parseFloat(t.amount) || 0;
        });
        this.data.payslips.forEach(p => {
            const key = `${p.year}-${String(p.month).padStart(2, '0')}`;
            if (!months[key]) months[key] = { income: 0, expense: 0 };
            months[key].income += parseFloat(p.net_pay) || 0;
        });
        return months;
    },

    getExpenseByCategory(month, year) {
        const prefix = `${year}-${String(month).padStart(2, '0')}`;
        const cats = {};
        this.data.transactions.filter(t => t.type === 'expense' && t.date && t.date.startsWith(prefix)).forEach(t => {
            cats[t.category] = (cats[t.category] || 0) + (parseFloat(t.amount) || 0);
        });
        return cats;
    }
};

// ── Formatting ──

function fmt(n) {
    return 'LKR ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtShort(n) {
    const v = Number(n || 0);
    if (v >= 1000000) return 'LKR ' + (v / 1000000).toFixed(1) + 'M';
    if (v >= 1000) return 'LKR ' + (v / 1000).toFixed(0) + 'K';
    return 'LKR ' + v.toFixed(0);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const EXPENSE_CATEGORIES = ['Rent', 'Groceries', 'Transport', 'Utilities', 'Dining', 'Shopping', 'Healthcare', 'Education', 'Entertainment', 'Savings', 'Loan Payment', 'Insurance', 'Clothing', 'Personal Care', 'Gifts', 'Other'];
const INCOME_CATEGORIES = ['Salary', 'Incentive', 'Performance Pay', 'Freelance', 'Investment', 'Other Income'];

const CAT_COLORS = {
    Rent: '#ef4444', Groceries: '#f59e0b', Transport: '#3b82f6', Utilities: '#8b5cf6',
    Dining: '#ec4899', Shopping: '#f97316', Healthcare: '#10b981', Education: '#06b6d4',
    Entertainment: '#a855f7', Savings: '#14b8a6', 'Loan Payment': '#64748b', Insurance: '#6366f1',
    Clothing: '#e11d48', 'Personal Care': '#d946ef', Gifts: '#fb923c', Other: '#94a3b8'
};

// ── Charts ──

let charts = {};

function destroyCharts() {
    Object.values(charts).forEach(c => c.destroy());
    charts = {};
}

const chartDefaults = {
    color: '#94a3b8',
    borderColor: '#334155',
    font: { family: '-apple-system, BlinkMacSystemFont, sans-serif' }
};

Chart.defaults.color = chartDefaults.color;
Chart.defaults.borderColor = chartDefaults.borderColor;

function renderDashboardCharts() {
    destroyCharts();
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    // Income vs Expense (last 6 months)
    const monthLabels = [];
    const incomeData = [];
    const expenseData = [];
    const totals = DB.getMonthlyTotals();

    for (let i = 5; i >= 0; i--) {
        const d = new Date(currentYear, currentMonth - 1 - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthLabels.push(MONTH_SHORT[d.getMonth()] + ' ' + d.getFullYear());
        incomeData.push(totals[key]?.income || 0);
        expenseData.push(totals[key]?.expense || 0);
    }

    const ctx1 = document.getElementById('chartIncomeExpense');
    if (ctx1) {
        charts.incomeExpense = new Chart(ctx1, {
            type: 'bar',
            data: {
                labels: monthLabels,
                datasets: [
                    { label: 'Income', data: incomeData, backgroundColor: 'rgba(16, 185, 129, 0.7)', borderRadius: 6 },
                    { label: 'Expenses', data: expenseData, backgroundColor: 'rgba(239, 68, 68, 0.7)', borderRadius: 6 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: { legend: { position: 'top', labels: { boxWidth: 12, padding: 16 } } },
                scales: {
                    y: { ticks: { callback: v => fmtShort(v) }, grid: { color: '#1e293b' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }

    // Salary Composition (from latest payslip)
    const payslips = DB.getPayslips();
    const latest = payslips[0];
    const ctx2 = document.getElementById('chartSalaryBreakdown');
    if (ctx2 && latest) {
        charts.salary = new Chart(ctx2, {
            type: 'doughnut',
            data: {
                labels: ['Basic Salary', 'Incentive', 'Performance Pay'],
                datasets: [{
                    data: [latest.basic_salary || 0, latest.incentive || 0, latest.performance_pay || 0],
                    backgroundColor: ['#3b82f6', '#8b5cf6', '#10b981'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                cutout: '65%',
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 12 } } }
            }
        });
    } else if (ctx2) {
        charts.salary = new Chart(ctx2, {
            type: 'doughnut',
            data: { labels: ['No data'], datasets: [{ data: [1], backgroundColor: ['#334155'], borderWidth: 0 }] },
            options: { responsive: true, maintainAspectRatio: true, cutout: '65%', plugins: { legend: { display: false } } }
        });
    }

    // Deductions Breakdown
    const ctx3 = document.getElementById('chartDeductions');
    if (ctx3 && latest) {
        charts.deductions = new Chart(ctx3, {
            type: 'bar',
            data: {
                labels: ['Late Ded.', 'Sal. Advance', 'Loan', 'APIT', 'EPF 8%', 'Stamp'],
                datasets: [{
                    label: 'Deductions',
                    data: [
                        latest.late_deduction || 0, latest.salary_advance || 0,
                        latest.loan_deduction || 0, latest.apit || 0,
                        latest.epf_employee || 0, latest.stamp_duty || 0
                    ],
                    backgroundColor: ['#f59e0b', '#f97316', '#ef4444', '#8b5cf6', '#3b82f6', '#64748b'],
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: true,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { callback: v => fmtShort(v) }, grid: { color: '#1e293b' } },
                    y: { grid: { display: false } }
                }
            }
        });
    }

    // Expense Categories
    const expCats = DB.getExpenseByCategory(currentMonth, currentYear);
    const ctx4 = document.getElementById('chartExpenseCategories');
    if (ctx4 && Object.keys(expCats).length > 0) {
        const labels = Object.keys(expCats);
        charts.expCat = new Chart(ctx4, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{ data: labels.map(l => expCats[l]), backgroundColor: labels.map(l => CAT_COLORS[l] || '#64748b'), borderWidth: 0 }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                cutout: '60%',
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10 } } }
            }
        });
    } else if (ctx4) {
        charts.expCat = new Chart(ctx4, {
            type: 'doughnut',
            data: { labels: ['No expenses yet'], datasets: [{ data: [1], backgroundColor: ['#334155'], borderWidth: 0 }] },
            options: { responsive: true, maintainAspectRatio: true, cutout: '60%', plugins: { legend: { display: false } } }
        });
    }
}

// ── Dashboard Stats ──

function updateDashboardStats() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const y = now.getFullYear();
    const prefix = `${y}-${String(m).padStart(2, '0')}`;

    const payslips = DB.getPayslips();
    const latest = payslips.find(p => p.month === m && p.year === y) || payslips[0];

    const netPay = latest ? parseFloat(latest.net_pay) || 0 : 0;
    document.getElementById('statNetPay').textContent = fmt(netPay);

    const monthExpenses = DB.data.transactions
        .filter(t => t.type === 'expense' && t.date && t.date.startsWith(prefix))
        .reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
    document.getElementById('statExpenses').textContent = fmt(monthExpenses);

    const savings = netPay - monthExpenses;
    document.getElementById('statSavings').textContent = fmt(savings);
    const rate = netPay > 0 ? ((savings / netPay) * 100).toFixed(0) : 0;
    document.getElementById('statSavingsRate').textContent = `${rate}% savings rate`;
    document.getElementById('statSavingsRate').className = 'stat-change ' + (savings >= 0 ? 'positive' : 'negative');

    const deductions = latest ? (parseFloat(latest.apit) || 0) + (parseFloat(latest.epf_employee) || 0) + (parseFloat(latest.stamp_duty) || 0) : 0;
    document.getElementById('statDeductions').textContent = fmt(deductions);

    // Recent transactions
    const recent = DB.getTransactions().slice(0, 5);
    const container = document.getElementById('recentTransactions');
    if (recent.length === 0) {
        container.innerHTML = '<p class="empty-state">No transactions yet. Add your first expense!</p>';
    } else {
        container.innerHTML = recent.map(t => `
            <div class="transaction-item">
                <div class="transaction-info">
                    <span class="transaction-category">${escHtml(t.category)}</span>
                    <span class="transaction-desc">${escHtml(t.description || '')}</span>
                </div>
                <div>
                    <div class="transaction-amount ${t.type}">${t.type === 'income' ? '+' : '-'} ${fmt(t.amount)}</div>
                    <div class="transaction-date">${t.date}</div>
                </div>
            </div>
        `).join('');
    }
}

// ── Transactions View ──

let txnPage = 1;
const TXN_PER_PAGE = 15;

function renderTransactions() {
    const filters = {
        type: document.getElementById('filterType').value,
        month: document.getElementById('filterMonth').value,
        search: document.getElementById('filterSearch').value
    };

    const all = DB.getTransactions(filters);
    const totalPages = Math.max(1, Math.ceil(all.length / TXN_PER_PAGE));
    txnPage = Math.min(txnPage, totalPages);
    const start = (txnPage - 1) * TXN_PER_PAGE;
    const page = all.slice(start, start + TXN_PER_PAGE);

    const tbody = document.getElementById('transactionTableBody');
    if (page.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No transactions found</td></tr>';
    } else {
        tbody.innerHTML = page.map(t => `
            <tr>
                <td>${t.date}</td>
                <td>${escHtml(t.category)}</td>
                <td>${escHtml(t.description || '-')}</td>
                <td><span class="type-badge ${t.type}">${t.type}</span></td>
                <td class="text-right" style="color: ${t.type === 'income' ? 'var(--green)' : 'var(--red)'}">
                    ${t.type === 'income' ? '+' : '-'} ${Number(t.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </td>
                <td><button class="action-btn" onclick="deleteTransaction('${t.id}')">Delete</button></td>
            </tr>
        `).join('');
    }

    // Pagination
    const pagDiv = document.getElementById('transactionPagination');
    if (totalPages <= 1) { pagDiv.innerHTML = ''; return; }
    let html = '';
    for (let i = 1; i <= totalPages; i++) {
        html += `<button class="${i === txnPage ? 'active' : ''}" onclick="goToTxnPage(${i})">${i}</button>`;
    }
    pagDiv.innerHTML = html;
}

window.goToTxnPage = function(p) { txnPage = p; renderTransactions(); };

window.deleteTransaction = function(id) {
    if (confirm('Delete this transaction?')) {
        DB.deleteTransaction(id);
        renderTransactions();
        updateDashboardStats();
        renderDashboardCharts();
    }
};

function populateMonthFilter() {
    const sel = document.getElementById('filterMonth');
    const now = new Date();
    sel.innerHTML = '<option value="all">All Months</option>';
    for (let i = 0; i < 12; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        sel.innerHTML += `<option value="${val}">${MONTHS[d.getMonth()]} ${d.getFullYear()}</option>`;
    }
}

// ── Payslips View ──

function renderPayslips() {
    const payslips = DB.getPayslips();
    const grid = document.getElementById('payslipGrid');

    if (payslips.length === 0) {
        grid.innerHTML = '<p class="empty-state">No payslips added yet. Click "+ Add Payslip" to enter your salary details.</p>';
        return;
    }

    grid.innerHTML = payslips.map(p => `
        <div class="payslip-card">
            <h4>${MONTHS[p.month - 1]} ${p.year}</h4>
            <div class="payslip-row"><span class="label">Basic Salary</span><span class="value">${fmt(p.basic_salary)}</span></div>
            <div class="payslip-row"><span class="label">Incentive</span><span class="value">${fmt(p.incentive)}</span></div>
            <div class="payslip-row"><span class="label">Performance Pay</span><span class="value">${fmt(p.performance_pay)}</span></div>
            <div class="payslip-row"><span class="label">Gross Earnings</span><span class="value">${fmt(p.gross_earnings)}</span></div>
            <div class="payslip-row"><span class="label">Late Deduction</span><span class="value negative">-${fmt(p.late_deduction)}</span></div>
            <div class="payslip-row"><span class="label">Gross Pay</span><span class="value">${fmt(p.gross_pay)}</span></div>
            <div class="payslip-row"><span class="label">Salary Advance</span><span class="value negative">-${fmt(p.salary_advance)}</span></div>
            <div class="payslip-row"><span class="label">Loan Deduction</span><span class="value negative">-${fmt(p.loan_deduction)}</span></div>
            <div class="payslip-row"><span class="label">APIT</span><span class="value negative">-${fmt(p.apit)}</span></div>
            <div class="payslip-row"><span class="label">EPF (8%)</span><span class="value negative">-${fmt(p.epf_employee)}</span></div>
            <div class="payslip-row"><span class="label">Stamp Duty</span><span class="value negative">-${fmt(p.stamp_duty)}</span></div>
            <div class="payslip-row total"><span class="label">Net Pay</span><span class="value positive">${fmt(p.net_pay)}</span></div>
            <div class="payslip-row"><span class="label">Bank</span><span class="value" style="font-size:11px">${escHtml(p.bank_account || '-')}</span></div>
        </div>
    `).join('');
}

// ── Budget View ──

function renderBudget() {
    const sel = document.getElementById('budgetMonth');
    const now = new Date();
    if (!sel.value) {
        sel.innerHTML = '';
        for (let i = 0; i < 6; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            sel.innerHTML += `<option value="${val}">${MONTHS[d.getMonth()]} ${d.getFullYear()}</option>`;
        }
    }

    const [year, month] = sel.value.split('-').map(Number);
    const budgets = DB.getBudgets(month, year);
    const spent = DB.getExpenseByCategory(month, year);

    let totalBudget = 0, totalSpent = 0;
    const container = document.getElementById('budgetCategories');

    if (budgets.length === 0) {
        container.innerHTML = '<p class="empty-state">No budget set for this month. Add categories below.</p>';
        document.getElementById('budgetTotal').textContent = fmt(0);
        document.getElementById('budgetSpent').textContent = fmt(0);
        document.getElementById('budgetRemaining').textContent = fmt(0);
        return;
    }

    container.innerHTML = budgets.map(b => {
        const s = spent[b.category] || 0;
        totalBudget += b.amount;
        totalSpent += s;
        const pct = b.amount > 0 ? Math.min((s / b.amount) * 100, 100) : 0;
        const cls = pct > 90 ? 'over' : pct > 70 ? 'warning' : 'ok';
        return `
            <div class="budget-item">
                <div class="budget-item-header">
                    <span class="budget-item-name">${escHtml(b.category)}</span>
                    <div class="budget-item-amounts">
                        <span>${fmt(s)} / ${fmt(b.amount)}</span>
                        <span>${pct.toFixed(0)}%</span>
                    </div>
                </div>
                <div class="budget-bar"><div class="budget-bar-fill ${cls}" style="width:${pct}%"></div></div>
            </div>
        `;
    }).join('');

    document.getElementById('budgetTotal').textContent = fmt(totalBudget);
    document.getElementById('budgetSpent').textContent = fmt(totalSpent);
    document.getElementById('budgetRemaining').textContent = fmt(totalBudget - totalSpent);
}

// ── Modal System ──

function openModal(title, bodyHtml) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalOverlay').classList.add('active');
}

function closeModal() {
    document.getElementById('modalOverlay').classList.remove('active');
}

function showTransactionForm() {
    openModal('Add Transaction', `
        <div class="form-group">
            <label>Type</label>
            <select id="txnType" onchange="updateCategoryOptions()">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
            </select>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Category</label>
                <select id="txnCategory"></select>
            </div>
            <div class="form-group">
                <label>Amount (LKR)</label>
                <input type="number" id="txnAmount" class="form-input" step="0.01" min="0">
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Date</label>
                <input type="date" id="txnDate" class="form-input" value="${new Date().toISOString().split('T')[0]}">
            </div>
            <div class="form-group">
                <label>Description</label>
                <input type="text" id="txnDescription" class="form-input" placeholder="Optional note">
            </div>
        </div>
        <div class="form-actions" style="margin-top:16px">
            <button class="btn btn-primary" id="btnSaveTransaction">Save Transaction</button>
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
    `);
    updateCategoryOptions();
    document.getElementById('btnSaveTransaction').addEventListener('click', saveTransaction);
}

window.updateCategoryOptions = function() {
    const type = document.getElementById('txnType').value;
    const sel = document.getElementById('txnCategory');
    const cats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    sel.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
};

function saveTransaction() {
    const amount = parseFloat(document.getElementById('txnAmount').value);
    if (!amount || amount <= 0) { alert('Enter a valid amount'); return; }

    DB.addTransaction({
        type: document.getElementById('txnType').value,
        category: document.getElementById('txnCategory').value,
        amount,
        date: document.getElementById('txnDate').value,
        description: document.getElementById('txnDescription').value
    });

    closeModal();
    renderTransactions();
    updateDashboardStats();
    renderDashboardCharts();
    renderBudget();
}

function showPayslipForm() {
    const now = new Date();
    openModal('Add Payslip', `
        <div class="form-row">
            <div class="form-group">
                <label>Month</label>
                <select id="psMonth">${MONTHS.map((m, i) =>
                    `<option value="${i + 1}" ${i + 1 === now.getMonth() + 1 ? 'selected' : ''}>${m}</option>`
                ).join('')}</select>
            </div>
            <div class="form-group">
                <label>Year</label>
                <input type="number" id="psYear" class="form-input" value="${now.getFullYear()}" min="2020" max="2030">
            </div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>Basic Salary</label><input type="number" id="psBasic" class="form-input" step="0.01"></div>
            <div class="form-group"><label>Incentive</label><input type="number" id="psIncentive" class="form-input" step="0.01"></div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>Performance Pay</label><input type="number" id="psPerformance" class="form-input" step="0.01"></div>
            <div class="form-group"><label>Gross Earnings</label><input type="number" id="psGross" class="form-input" step="0.01"></div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>Late Deduction</label><input type="number" id="psLate" class="form-input" step="0.01"></div>
            <div class="form-group"><label>Gross Pay</label><input type="number" id="psGrossPay" class="form-input" step="0.01"></div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>Salary Advance</label><input type="number" id="psAdvance" class="form-input" step="0.01"></div>
            <div class="form-group"><label>Loan Deduction</label><input type="number" id="psLoan" class="form-input" step="0.01"></div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>APIT</label><input type="number" id="psApit" class="form-input" step="0.01"></div>
            <div class="form-group"><label>EPF (8%)</label><input type="number" id="psEpf" class="form-input" step="0.01"></div>
        </div>
        <div class="form-row">
            <div class="form-group"><label>Stamp Duty</label><input type="number" id="psStamp" class="form-input" step="0.01"></div>
            <div class="form-group"><label>Net Pay</label><input type="number" id="psNet" class="form-input" step="0.01"></div>
        </div>
        <div class="form-group">
            <label>Bank Account</label>
            <input type="text" id="psBank" class="form-input" placeholder="Bank name and account">
        </div>
        <div class="form-actions" style="margin-top:16px">
            <button class="btn btn-primary" id="btnSavePayslip">Save Payslip</button>
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
    `);
    document.getElementById('btnSavePayslip').addEventListener('click', savePayslip);
}

function savePayslip() {
    const p = {
        month: parseInt(document.getElementById('psMonth').value),
        year: parseInt(document.getElementById('psYear').value),
        basic_salary: parseFloat(document.getElementById('psBasic').value) || 0,
        incentive: parseFloat(document.getElementById('psIncentive').value) || 0,
        performance_pay: parseFloat(document.getElementById('psPerformance').value) || 0,
        gross_earnings: parseFloat(document.getElementById('psGross').value) || 0,
        late_deduction: parseFloat(document.getElementById('psLate').value) || 0,
        gross_pay: parseFloat(document.getElementById('psGrossPay').value) || 0,
        salary_advance: parseFloat(document.getElementById('psAdvance').value) || 0,
        loan_deduction: parseFloat(document.getElementById('psLoan').value) || 0,
        apit: parseFloat(document.getElementById('psApit').value) || 0,
        epf_employee: parseFloat(document.getElementById('psEpf').value) || 0,
        stamp_duty: parseFloat(document.getElementById('psStamp').value) || 0,
        net_pay: parseFloat(document.getElementById('psNet').value) || 0,
        bank_account: document.getElementById('psBank').value
    };

    DB.addPayslip(p);
    closeModal();
    renderPayslips();
    updateDashboardStats();
    renderDashboardCharts();
}

function showBudgetForm() {
    const [year, month] = document.getElementById('budgetMonth').value.split('-').map(Number);
    openModal('Add Budget Category', `
        <div class="form-group">
            <label>Category</label>
            <select id="budgetCat">${EXPENSE_CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('')}</select>
        </div>
        <div class="form-group">
            <label>Monthly Budget (LKR)</label>
            <input type="number" id="budgetAmt" class="form-input" step="100" min="0" placeholder="e.g. 15000">
        </div>
        <div class="form-actions" style="margin-top:16px">
            <button class="btn btn-primary" id="btnSaveBudget">Save Budget</button>
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
    `);
    document.getElementById('btnSaveBudget').addEventListener('click', () => {
        const cat = document.getElementById('budgetCat').value;
        const amt = parseFloat(document.getElementById('budgetAmt').value);
        if (!amt || amt <= 0) { alert('Enter a valid amount'); return; }
        DB.setBudget(cat, amt, month, year);
        closeModal();
        renderBudget();
    });
}

// ── Settings ──

function initSettings() {
    const url = localStorage.getItem('supabase_url') || '';
    const key = localStorage.getItem('supabase_key') || '';
    document.getElementById('supabaseUrl').value = url;
    document.getElementById('supabaseKey').value = key;
    document.getElementById('settingsName').value = DB.data.profile?.name || 'Indunil R.';
}

async function connectSupabase() {
    const url = document.getElementById('supabaseUrl').value.trim();
    const key = document.getElementById('supabaseKey').value.trim();
    const status = document.getElementById('supabaseStatus');

    if (!url || !key) {
        status.textContent = 'Please enter both URL and Key';
        status.className = 'status-message error';
        return;
    }

    if (!url.includes('supabase.co')) {
        status.textContent = 'URL must be your Supabase project URL (e.g. https://xxxxx.supabase.co)';
        status.className = 'status-message error';
        return;
    }

    status.textContent = 'Connecting...';
    status.className = 'status-message';

    localStorage.setItem('supabase_url', url.replace(/\/+$/, ''));
    localStorage.setItem('supabase_key', key.trim());

    if (!createSupabaseClient()) {
        status.textContent = 'Supabase library not loaded. Try refreshing the page.';
        status.className = 'status-message error';
        return;
    }

    try {
        const { error } = await supabaseClient.from('transactions').select('id', { count: 'exact', head: true });
        if (error) throw error;
        setConnectionUI(true);
        status.textContent = 'Connected! Syncing data to cloud...';
        status.className = 'status-message success';
        await syncToCloud();
        await syncFromCloud();
        status.textContent = 'Connected and synced! All devices will share data.';
        refreshAll();
    } catch (e) {
        console.error('Connection test failed:', e);
        supabaseClient = null;
        status.innerHTML = 'Failed: ' + (e.message || e.code || 'Unknown error') + '<br>Check URL (no trailing slash) and anon key.';
        status.className = 'status-message error';
    }
}

function disconnectSupabase() {
    localStorage.removeItem('supabase_url');
    localStorage.removeItem('supabase_key');
    supabaseClient = null;
    document.getElementById('connectionStatus').textContent = 'Local';
    document.getElementById('connectionStatus').classList.remove('connected');
    document.getElementById('supabaseStatus').textContent = 'Disconnected from Supabase';
    document.getElementById('supabaseStatus').className = 'status-message success';
}

function exportData() {
    const blob = new Blob([JSON.stringify(DB.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `myfinance_export_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}

function importData() {
    document.getElementById('importFile').click();
}

function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const imported = JSON.parse(ev.target.result);
            if (imported.transactions && imported.payslips) {
                DB.data = imported;
                DB.save();
                alert('Data imported successfully!');
                refreshAll();
            } else {
                alert('Invalid file format');
            }
        } catch { alert('Failed to parse file'); }
    };
    reader.readAsText(file);
}

function saveProfile() {
    DB.data.profile = {
        name: document.getElementById('settingsName').value,
        currency: document.getElementById('settingsCurrency').value
    };
    DB.save();
    document.getElementById('userName').textContent = DB.data.profile.name;
    alert('Profile saved!');
}

// ── Utilities ──

function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
}

// ── Navigation ──

function switchView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    document.getElementById('view-' + viewId).classList.add('active');
    document.querySelector(`[data-view="${viewId}"]`).classList.add('active');

    const titles = { dashboard: 'Dashboard', transactions: 'Transactions', payslips: 'Payslips', accounts: 'Bank Accounts', budget: 'Budget', settings: 'Settings' };
    document.getElementById('pageTitle').textContent = titles[viewId] || 'Dashboard';

    if (viewId === 'dashboard') { updateDashboardStats(); renderDashboardCharts(); }
    if (viewId === 'transactions') renderTransactions();
    if (viewId === 'payslips') renderPayslips();
    if (viewId === 'accounts') renderAccounts();
    if (viewId === 'budget') renderBudget();
    if (viewId === 'settings') initSettings();

    // Close sidebar on mobile
    document.getElementById('sidebar').classList.remove('open');
}

function refreshAll() {
    DB.data = getLocalData();
    updateDashboardStats();
    renderDashboardCharts();
    renderTransactions();
    renderPayslips();
    renderBudget();
}

// ── Alert Parser ──

function parseAlert(text) {
    const result = { amount: 0, type: null, account: '', bank: '', date: '', description: '', balance: null, raw: text };
    const t = text.replace(/\s+/g, ' ').trim();

    // Extract amount — matches LKR/Rs/Rs./USD followed by number with commas
    const amtMatch = t.match(/(?:LKR|Rs\.?|USD)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (amtMatch) result.amount = parseFloat(amtMatch[1].replace(/,/g, ''));

    // If no currency prefix, try standalone large number
    if (!result.amount) {
        const numMatch = t.match(/(?:of|for|amount|sum)\s*([\d,]+\.\d{2})/i);
        if (numMatch) result.amount = parseFloat(numMatch[1].replace(/,/g, ''));
    }

    // Determine credit or debit
    if (/credited|received|deposit|salary|transfer\s*in|cr\b/i.test(t)) result.type = 'income';
    else if (/debited|spent|purchase|payment|withdraw|charged|used|deducted|dr\b/i.test(t)) result.type = 'expense';

    // Extract date — DD/MM/YYYY or DD-MM-YYYY or YYYY-MM-DD
    const dateMatch = t.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dateMatch) {
        const a = parseInt(dateMatch[1]), b = parseInt(dateMatch[2]), y = parseInt(dateMatch[3]);
        result.date = a > 12 ? `${y}-${String(b).padStart(2,'0')}-${String(a).padStart(2,'0')}` : `${y}-${String(a).padStart(2,'0')}-${String(b).padStart(2,'0')}`;
    }
    const isoMatch = t.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!result.date && isoMatch) result.date = isoMatch[0];
    if (!result.date) result.date = new Date().toISOString().split('T')[0];

    // Extract balance
    const balMatch = t.match(/(?:bal(?:ance)?|avl\.?\s*bal)[:\s]*(?:LKR|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (balMatch) result.balance = parseFloat(balMatch[1].replace(/,/g, ''));

    // Detect bank
    if (/NTB|nations?\s*trust/i.test(t)) result.bank = 'NTB';
    else if (/sampath/i.test(t)) result.bank = 'Sampath';
    else if (/commercial/i.test(t)) result.bank = 'Commercial';
    else if (/HNB/i.test(t)) result.bank = 'HNB';
    else if (/seylan/i.test(t)) result.bank = 'Seylan';
    else if (/BOC|bank\s*of\s*ceylon/i.test(t)) result.bank = 'BOC';
    else if (/peoples?\s*bank/i.test(t)) result.bank = 'Peoples';

    // Extract account number fragment
    const accMatch = t.match(/(?:a\/c|acct?|card|account)\s*(?:no\.?)?\s*[:\s]*([x\d*]{4,}[\s\-]?[\d]{2,})/i);
    if (accMatch) result.account = accMatch[1].trim();
    if (!result.account) {
        const xxMatch = t.match(/(x{3,4}[\s\-]?\d{3,4})/i);
        if (xxMatch) result.account = xxMatch[1];
    }

    // Extract merchant/description — text after "at" or "to" or "from"
    const descMatch = t.match(/(?:at|to|from|for|towards)\s+([A-Za-z0-9\s&\-'.]+?)(?:\s+on\s|\s+dated|\s+ref|\.|,|$)/i);
    if (descMatch) result.description = descMatch[1].trim();

    // If no description, try to extract something useful
    if (!result.description) {
        if (/salary/i.test(t)) result.description = 'Salary';
        else if (/transfer/i.test(t)) result.description = 'Transfer';
        else if (/withdraw/i.test(t)) result.description = 'ATM Withdrawal';
        else if (/purchase/i.test(t)) result.description = 'Purchase';
        else if (/payment/i.test(t)) result.description = 'Payment';
    }

    return result;
}

function guessCategory(parsed) {
    const d = (parsed.description || '').toLowerCase();
    if (parsed.type === 'income') {
        if (/salary/i.test(d)) return 'Salary';
        if (/interest/i.test(d)) return 'Investment';
        return 'Other Income';
    }
    if (/grocery|keells|cargills|arpico|food\s*city|laugfs/i.test(d)) return 'Groceries';
    if (/dialog|mobitel|slt|hutch|airtel|phone|telecom/i.test(d)) return 'Utilities';
    if (/fuel|petrol|diesel|ceypetco|ioc|laugfs/i.test(d)) return 'Transport';
    if (/pharmacy|hospital|medical|channeling/i.test(d)) return 'Healthcare';
    if (/restaurant|cafe|pizza|kfc|mcdonald/i.test(d)) return 'Dining';
    if (/insurance/i.test(d)) return 'Insurance';
    if (/loan|emi|installment/i.test(d)) return 'Loan Payment';
    if (/atm|withdraw|cash/i.test(d)) return 'Other';
    if (/transfer/i.test(d)) return 'Other';
    return 'Other';
}

function handleParseAlert() {
    const text = document.getElementById('alertInput').value.trim();
    if (!text) return;

    const parsed = parseAlert(text);
    const category = guessCategory(parsed);
    const resultDiv = document.getElementById('alertResult');

    if (!parsed.amount) {
        resultDiv.innerHTML = '<p style="color:var(--red);font-size:13px">Could not detect an amount. Try pasting the full bank SMS text.</p>';
        resultDiv.classList.add('active');
        return;
    }

    const typeLabel = parsed.type === 'income' ? 'Credit' : parsed.type === 'expense' ? 'Debit' : 'Unknown';
    const typeClass = parsed.type === 'income' ? 'credit' : 'debit';

    resultDiv.innerHTML = `
        <div class="alert-parsed">
            <div class="alert-parsed-row"><span class="label">Type</span><span class="value ${typeClass}">${typeLabel}</span></div>
            <div class="alert-parsed-row"><span class="label">Amount</span><span class="value ${typeClass}">${fmt(parsed.amount)}</span></div>
            <div class="alert-parsed-row"><span class="label">Bank</span><span class="value">${parsed.bank || 'Unknown'}</span></div>
            ${parsed.account ? `<div class="alert-parsed-row"><span class="label">Account</span><span class="value">${escHtml(parsed.account)}</span></div>` : ''}
            <div class="alert-parsed-row"><span class="label">Date</span><span class="value">${parsed.date}</span></div>
            <div class="alert-parsed-row"><span class="label">Description</span><span class="value">${escHtml(parsed.description || '-')}</span></div>
            <div class="alert-parsed-row"><span class="label">Category</span><span class="value">${category}</span></div>
            ${parsed.balance !== null ? `<div class="alert-parsed-row"><span class="label">Balance</span><span class="value">${fmt(parsed.balance)}</span></div>` : ''}
        </div>
        <div class="alert-actions">
            <button class="btn btn-primary" id="btnConfirmAlert">Save Transaction</button>
            ${parsed.type ? '' : `<button class="btn btn-secondary" id="btnAlertAsIncome">Save as Income</button><button class="btn btn-secondary" id="btnAlertAsExpense">Save as Expense</button>`}
            <button class="btn btn-secondary" id="btnClearAlert">Clear</button>
        </div>
    `;
    resultDiv.classList.add('active');

    const saveWith = (type) => {
        DB.addTransaction({
            type: type,
            category: type === 'income' ? guessCategory({ ...parsed, type: 'income' }) : category,
            amount: parsed.amount,
            date: parsed.date,
            description: (parsed.description || '') + (parsed.bank ? ' (' + parsed.bank + ')' : '')
        });

        // Update account balance if detected
        if (parsed.balance !== null && parsed.bank) {
            const accounts = DB.getAccounts();
            const matchAcc = accounts.find(a => a.bank.toLowerCase().includes(parsed.bank.toLowerCase()) ||
                (parsed.account && a.number.includes(parsed.account.slice(-4))));
            if (matchAcc) DB.updateAccountBalance(matchAcc.id, parsed.balance);
        }

        document.getElementById('alertInput').value = '';
        resultDiv.classList.remove('active');
        resultDiv.innerHTML = '';
        updateDashboardStats();
        renderDashboardCharts();
    };

    if (parsed.type) {
        document.getElementById('btnConfirmAlert').addEventListener('click', () => saveWith(parsed.type));
    } else {
        document.getElementById('btnConfirmAlert').style.display = 'none';
        document.getElementById('btnAlertAsIncome').addEventListener('click', () => saveWith('income'));
        document.getElementById('btnAlertAsExpense').addEventListener('click', () => saveWith('expense'));
    }
    document.getElementById('btnClearAlert').addEventListener('click', () => {
        document.getElementById('alertInput').value = '';
        resultDiv.classList.remove('active');
    });
}

// ── Screenshot OCR ──

async function handleScreenshotUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    const status = document.getElementById('ocrStatus');
    const textarea = document.getElementById('alertInput');
    const resultDiv = document.getElementById('alertResult');

    // Show image preview
    const imgUrl = URL.createObjectURL(file);
    let preview = document.getElementById('alertPreviewImg');
    if (!preview) {
        preview = document.createElement('img');
        preview.id = 'alertPreviewImg';
        preview.className = 'alert-preview-img';
        document.querySelector('.alert-upload-row').after(preview);
    }
    preview.src = imgUrl;

    status.textContent = 'Reading image... (first time may take 10-20s)';
    status.className = 'ocr-status processing';
    resultDiv.classList.remove('active');

    try {
        const result = await Tesseract.recognize(file, 'eng', {
            logger: m => {
                if (m.status === 'recognizing text') {
                    const pct = Math.round((m.progress || 0) * 100);
                    status.textContent = `Reading... ${pct}%`;
                }
            }
        });

        const text = result.data.text.trim();
        if (text) {
            textarea.value = text;
            status.textContent = 'Text extracted! Click Import to parse.';
            status.className = 'ocr-status done';
        } else {
            status.textContent = 'Could not read text from image. Try a clearer screenshot.';
            status.className = 'ocr-status error';
        }
    } catch (err) {
        status.textContent = 'Error reading image. Try again.';
        status.className = 'ocr-status error';
    }

    e.target.value = '';
}

// ── Accounts View ──

const BANK_COLORS = { ntb: '#e63946', sampath: '#f4a261', commercial: '#2a9d8f', hnb: '#e76f51', seylan: '#264653' };

function renderAccounts() {
    const accounts = DB.getAccounts();
    const grid = document.getElementById('accountsGrid');

    grid.innerHTML = accounts.map(a => {
        const typeClass = a.type === 'Credit Card' ? 'credit' : a.type === 'Current' ? 'current' : 'savings';
        const balLabel = a.type === 'Credit Card' ? 'Outstanding' : 'Balance';
        const updated = a.updated_at ? new Date(a.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not updated';
        return `
            <div class="account-card ${a.bankClass}">
                <div class="account-card-header">
                    <span class="account-bank">${escHtml(a.bank)}</span>
                    <span class="account-type ${typeClass}">${a.type}</span>
                </div>
                <div class="account-number">${escHtml(a.number)}</div>
                <div class="account-balance-label">${balLabel}</div>
                <div class="account-balance ${a.type === 'Credit Card' ? 'negative' : ''}">${fmt(a.balance || 0)}</div>
                <div class="account-updated">Updated: ${updated}</div>
            </div>
        `;
    }).join('');

    const totalBalance = accounts.reduce((sum, a) => {
        return sum + (a.type === 'Credit Card' ? -(parseFloat(a.balance) || 0) : (parseFloat(a.balance) || 0));
    }, 0);
    document.getElementById('accountsTotal').textContent = fmt(totalBalance);
}

function showUpdateBalancesForm() {
    const accounts = DB.getAccounts();
    openModal('Update Balances', `
        ${accounts.map(a => `
            <div class="form-group">
                <label>${escHtml(a.bank)} (${escHtml(a.number)})</label>
                <input type="number" class="form-input balance-input" data-id="${a.id}" step="0.01" value="${a.balance || 0}" placeholder="0.00">
            </div>
        `).join('')}
        <div class="form-actions" style="margin-top:16px">
            <button class="btn btn-primary" id="btnSaveBalances">Save All</button>
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
    `);
    document.getElementById('btnSaveBalances').addEventListener('click', () => {
        document.querySelectorAll('.balance-input').forEach(inp => {
            DB.updateAccountBalance(inp.dataset.id, parseFloat(inp.value) || 0);
        });
        closeModal();
        renderAccounts();
    });
}

// ── Seed Data ──

function seedAccounts() {
    if (DB.data.accounts && DB.data.accounts.length > 0) return;
    DB.data.accounts = [
        { id: 'ntb-1', bank: 'Nations Trust Bank', bankClass: 'ntb', type: 'Savings', number: 'xxxx xxxx xxxx 4000', branch: 'Piliyandala', balance: 0, updated_at: null },
        { id: 'sampath-1', bank: 'Sampath Bank', bankClass: 'sampath', type: 'Savings', number: 'xxxx xxxx 6026', branch: '', balance: 0, updated_at: null },
        { id: 'sampath-2', bank: 'Sampath Bank', bankClass: 'sampath', type: 'Savings', number: 'xxxx xxxx 9219', branch: '', balance: 0, updated_at: null },
        { id: 'commercial-1', bank: 'Commercial Bank', bankClass: 'commercial', type: 'Savings', number: 'xxxxx 47385', branch: '', balance: 0, updated_at: null },
        { id: 'hnb-cc', bank: 'HNB', bankClass: 'hnb', type: 'Credit Card', number: 'xxxx 1072', branch: '', balance: 0, updated_at: null },
        { id: 'seylan-cc', bank: 'Seylan Bank', bankClass: 'seylan', type: 'Credit Card', number: 'xxxx 7262', branch: '', balance: 0, updated_at: null }
    ];
    DB.save();
}

function seedPayslipData() {
    if (DB.data.payslips.length > 0) return;
    DB.addPayslip({
        month: 11,
        year: 2026,
        basic_salary: 70000,
        incentive: 40000,
        performance_pay: 154600,
        gross_earnings: 264600,
        late_deduction: 9095.63,
        gross_pay: 255504.37,
        salary_advance: 26000,
        loan_deduction: 25682.24,
        apit: 8990.79,
        epf_employee: 5407.50,
        stamp_duty: 25,
        net_pay: 189398.84,
        bank_account: 'Nations Trust Bank - Piliyandala - 200400084000'
    });
}

// ── Init ──

document.addEventListener('DOMContentLoaded', () => {
    // Set date
    document.getElementById('currentDate').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });

    // User name from profile
    if (DB.data.profile?.name) {
        document.getElementById('userName').textContent = DB.data.profile.name;
    }

    // Seed data
    seedAccounts();
    seedPayslipData();

    // Try Supabase
    if (createSupabaseClient()) {
        testSupabaseConnection().then(async ok => {
            if (ok) {
                setConnectionUI(true);
                await syncToCloud();
                await syncFromCloud();
                refreshAll();
            } else {
                supabaseClient = null;
            }
        });
    }

    // Populate filters
    populateMonthFilter();

    // Navigation
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            switchView(link.dataset.view);
        });
    });

    // Mobile menu
    document.getElementById('menuToggle').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
    });

    // Modal
    document.getElementById('modalClose').addEventListener('click', closeModal);
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
        if (e.target === document.getElementById('modalOverlay')) closeModal();
    });

    // Buttons
    document.getElementById('btnAddTransaction').addEventListener('click', showTransactionForm);
    document.getElementById('btnAddPayslip').addEventListener('click', showPayslipForm);
    document.getElementById('btnAddBudgetCategory').addEventListener('click', showBudgetForm);
    document.getElementById('btnUpdateBalances').addEventListener('click', showUpdateBalancesForm);
    document.getElementById('btnParseAlert').addEventListener('click', handleParseAlert);
    document.getElementById('btnUploadScreenshot').addEventListener('click', () => document.getElementById('screenshotInput').click());
    document.getElementById('screenshotInput').addEventListener('change', handleScreenshotUpload);
    document.getElementById('btnConnectSupabase').addEventListener('click', connectSupabase);
    document.getElementById('btnDisconnectSupabase').addEventListener('click', disconnectSupabase);
    document.getElementById('btnSyncNow').addEventListener('click', async () => {
        const status = document.getElementById('supabaseStatus');
        if (!supabaseClient) { status.textContent = 'Not connected. Connect first.'; status.className = 'status-message error'; return; }
        status.textContent = 'Syncing...'; status.className = 'status-message';
        try {
            await syncToCloud();
            await syncFromCloud();
            refreshAll();
            status.textContent = 'Synced! Transactions: ' + DB.data.transactions.length + ', Payslips: ' + DB.data.payslips.length + ', Accounts: ' + DB.data.accounts.length;
            status.className = 'status-message success';
        } catch (e) {
            status.textContent = 'Sync failed: ' + e.message;
            status.className = 'status-message error';
        }
    });
    document.getElementById('btnExportData').addEventListener('click', exportData);
    document.getElementById('btnImportData').addEventListener('click', importData);
    document.getElementById('importFile').addEventListener('change', handleImport);
    document.getElementById('btnSaveProfile').addEventListener('click', saveProfile);
    document.getElementById('budgetMonth').addEventListener('change', renderBudget);

    // Filters
    document.getElementById('filterType').addEventListener('change', () => { txnPage = 1; renderTransactions(); });
    document.getElementById('filterMonth').addEventListener('change', () => { txnPage = 1; renderTransactions(); });
    document.getElementById('filterSearch').addEventListener('input', () => { txnPage = 1; renderTransactions(); });

    // Initial render
    switchView('dashboard');
});

// Expose closeModal globally for inline onclick
window.closeModal = closeModal;
