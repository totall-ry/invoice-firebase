// ============================================
// INVOICE TRACKER - FIREBASE/FIRESTORE VERSION
// Senior-friendly, real-time, multi-device
// ============================================

// --- State ---
let currentUser = null;
let currentView = 'dashboard';
let customersCache = [];
let invoicesCache = [];
let paymentsCache = [];
let companiesCache = [];
let settingsCache = {};

// --- DOM Elements ---
const loginView = document.getElementById('loginView');
const appView = document.getElementById('appView');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const logoutBtn = document.getElementById('logoutBtn');
const userName = document.getElementById('userName');
const userEmail = document.getElementById('userEmail');
const userAvatar = document.getElementById('userAvatar');

// --- Init ---
document.addEventListener('DOMContentLoaded', async () => {
  auth.onAuthStateChanged(async (user) => {
    if (user) {
      currentUser = user;
      await loadUserData();
      showApp();
    } else {
      showLogin();
    }
  });

  loginForm.addEventListener('submit', handleLogin);
  logoutBtn.addEventListener('click', handleLogout);

  document.querySelectorAll('.nav a').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(e.target.dataset.view);
    });
  });

  setupModals();

  document.getElementById('customerForm').addEventListener('submit', saveCustomer);
  document.getElementById('invoiceForm').addEventListener('submit', saveInvoice);
  document.getElementById('paymentForm').addEventListener('submit', savePayment);
  document.getElementById('changePasswordForm').addEventListener('submit', changePassword);
  document.getElementById('companyInfoForm').addEventListener('submit', saveCompanyInfo);

  document.getElementById('exportCustomersBtn').addEventListener('click', () => exportCSV('customers'));
  document.getElementById('exportInvoicesBtn').addEventListener('click', () => exportCSV('invoices'));
  document.getElementById('exportPaymentsBtn').addEventListener('click', () => exportCSV('payments'));
  document.getElementById('exportAllBtn').addEventListener('click', exportAll);
  document.getElementById('importBtn').addEventListener('click', importData);

  document.getElementById('clearAllDataBtn').addEventListener('click', () => confirmAction(
    'This will delete ALL your data (customers, invoices, payments, settings). This CANNOT be undone.',
    clearAllData
  ));

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('invoiceDate').value = today;
  document.getElementById('invoiceDueDate').value = today;
  document.getElementById('paymentDate').value = today;
});

// --- Auth ---
async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const btnText = document.getElementById('loginBtnText');
  const spinner = document.getElementById('loginSpinner');

  setLoginLoading(true);
  hideError();

  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (error) {
    showError(getAuthErrorMessage(error.code));
    setLoginLoading(false);
  }
}

function setLoginLoading(loading) {
  const btnText = document.getElementById('loginBtnText');
  const spinner = document.getElementById('loginSpinner');
  const btn = loginForm.querySelector('button');
  btn.disabled = loading;
  btnText.classList.toggle('hidden', loading);
  spinner.classList.toggle('hidden', !loading);
}

function showError(msg) {
  loginError.textContent = msg;
  loginError.classList.remove('hidden');
}

function hideError() {
  loginError.classList.add('hidden');
}

function getAuthErrorMessage(code) {
  const messages = {
    'auth/user-not-found': 'No account found with this email.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/too-many-requests': 'Too many failed attempts. Please try again later.',
    'auth/network-request-failed': 'Network error. Check your connection.'
  };
  return messages[code] || 'Login failed. Please try again.';
}

async function handleLogout() {
  await auth.signOut();
}

function showLogin() {
  loginView.classList.remove('hidden');
  appView.classList.add('hidden');
  currentUser = null;
  clearCaches();
}

async function showApp() {
  loginView.classList.add('hidden');
  appView.classList.remove('hidden');

  userName.textContent = currentUser.displayName || 'User';
  userEmail.textContent = currentUser.email;
  userAvatar.textContent = (currentUser.displayName || currentUser.email || 'U')[0].toUpperCase();

  switchView('dashboard');
  renderDashboard();
}

// --- Data Loading ---
async function loadUserData() {
  if (!currentUser) return;

  const userRef = db.collection('users').doc(currentUser.uid);

  const [customersSnap, invoicesSnap, paymentsSnap, settingsSnap] = await Promise.all([
    userRef.collection('customers').orderBy('code').get(),
    userRef.collection('invoices').orderBy('date', 'desc').get(),
    userRef.collection('payments').orderBy('date', 'desc').get(),
    userRef.collection('settings').doc('company').get()
  ]);

  customersCache = customersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  invoicesCache = invoicesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  paymentsCache = paymentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

  if (settingsSnap.exists) {
    settingsCache = settingsSnap.data();
  }

  rebuildCompaniesCache();
  setupRealtimeListeners();
}

function rebuildCompaniesCache() {
  const companiesMap = new Map();
  customersCache.forEach(customer => {
    if (customer.companies && Array.isArray(customer.companies)) {
      customer.companies.forEach(comp => {
        const key = comp.name.toLowerCase().trim();
        if (!companiesMap.has(key)) {
          companiesMap.set(key, { name: comp.name, points: comp.points || 0, customers: [] });
        }
        const entry = companiesMap.get(key);
        entry.points += comp.points || 0;
        entry.customers.push(customer.code);
      });
    }
  });
  companiesCache = Array.from(companiesMap.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function setupRealtimeListeners() {
  if (!currentUser) return;

  const userRef = db.collection('users').doc(currentUser.uid);

  userRef.collection('customers').onSnapshot(snap => {
    snap.docChanges().forEach(change => {
      if (change.type === 'added') {
        customersCache.push({ id: change.doc.id, ...change.doc.data() });
      } else if (change.type === 'modified') {
        const idx = customersCache.findIndex(c => c.id === change.doc.id);
        if (idx >= 0) customersCache[idx] = { id: change.doc.id, ...change.doc.data() };
      } else if (change.type === 'removed') {
        customersCache = customersCache.filter(c => c.id !== change.doc.id);
      }
    });
    customersCache.sort((a, b) => a.code.localeCompare(b.code));
    rebuildCompaniesCache();
    if (currentView === 'customers') renderCustomers();
    if (currentView === 'dashboard') renderDashboard();
    updateInvoiceCustomerSelect();
  });

  userRef.collection('invoices').onSnapshot(snap => {
    snap.docChanges().forEach(change => {
      if (change.type === 'added') {
        invoicesCache.push({ id: change.doc.id, ...change.doc.data() });
      } else if (change.type === 'modified') {
        const idx = invoicesCache.findIndex(i => i.id === change.doc.id);
        if (idx >= 0) invoicesCache[idx] = { id: change.doc.id, ...change.doc.data() };
      } else if (change.type === 'removed') {
        invoicesCache = invoicesCache.filter(i => i.id !== change.doc.id);
      }
    });
    invoicesCache.sort((a, b) => new Date(b.date) - new Date(a.date));
    if (currentView === 'invoices') renderAllInvoices();
    if (currentView === 'dashboard') renderDashboard();
    if (currentView === 'customers') renderCustomers();
  });

  userRef.collection('payments').onSnapshot(snap => {
    snap.docChanges().forEach(change => {
      if (change.type === 'added') {
        paymentsCache.push({ id: change.doc.id, ...change.doc.data() });
      } else if (change.type === 'modified') {
        const idx = paymentsCache.findIndex(p => p.id === change.doc.id);
        if (idx >= 0) paymentsCache[idx] = { id: change.doc.id, ...change.doc.data() };
      } else if (change.type === 'removed') {
        paymentsCache = paymentsCache.filter(p => p.id !== change.doc.id);
      }
    });
    paymentsCache.sort((a, b) => new Date(b.date) - new Date(a.date));
    if (currentView === 'invoices') renderAllInvoices();
    if (currentView === 'dashboard') renderDashboard();
    if (currentView === 'customers') renderCustomers();
  });

  userRef.collection('settings').doc('company').onSnapshot(doc => {
    if (doc.exists) {
      settingsCache = doc.data();
    }
  });
}

function clearCaches() {
  customersCache = [];
  invoicesCache = [];
  paymentsCache = [];
  companiesCache = [];
  settingsCache = {};
}

// --- View Management ---
function switchView(viewName) {
  document.querySelectorAll('.nav a').forEach(link => {
    link.classList.toggle('active', link.dataset.view === viewName);
  });

  document.querySelectorAll('.view').forEach(view => view.classList.add('hidden'));

  const targetView = document.getElementById('view-' + viewName);
  if (targetView) {
    targetView.classList.remove('hidden');
    currentView = viewName;
  }

  switch (viewName) {
    case 'dashboard': renderDashboard(); break;
    case 'customers': renderCustomers(); break;
    case 'invoices': renderAllInvoices(); break;
    case 'export': renderExportView(); break;
    case 'settings': renderSettings(); break;
  }
}

// --- Dashboard ---
function renderDashboard() {
  const totalInvoiced = invoicesCache.reduce((sum, inv) => sum + (inv.amount || 0), 0);
  const totalPaid = paymentsCache.reduce((sum, pay) => sum + (pay.amount || 0), 0);
  const outstanding = totalInvoiced - totalPaid;
  const activeCustomers = customersCache.length;

  document.getElementById('statInvoiced').textContent = formatCurrency(totalInvoiced);
  document.getElementById('statPaid').textContent = formatCurrency(totalPaid);
  document.getElementById('statOutstanding').textContent = formatCurrency(outstanding);
  document.getElementById('statCustomers').textContent = activeCustomers;

  const recentInvoices = invoicesCache.slice(0, 10);
  const tbody = document.querySelector('#recentInvoicesTable tbody');
  const noRecent = document.getElementById('noRecentInvoices');

  if (recentInvoices.length === 0) {
    tbody.innerHTML = '';
    noRecent.classList.remove('hidden');
    return;
  }
  noRecent.classList.add('hidden');

  tbody.innerHTML = recentInvoices.map(inv => {
    const customer = customersCache.find(c => c.id === inv.customerId);
    const paid = getInvoicePaidAmount(inv.id);
    const balance = (inv.amount || 0) - paid;
    const status = getInvoiceStatus(inv.amount || 0, paid);

    return '<tr>' +
      '<td>' + (inv.invoiceNumber || '—') + '</td>' +
      '<td>' + (customer ? customer.code + ' - ' + customer.name : 'Unknown') + '</td>' +
      '<td>' + formatDate(inv.date) + '</td>' +
      '<td>' + formatCurrency(inv.amount) + '</td>' +
      '<td><span class="badge ' + statusClass(status) + '">' + status + '</span></td>' +
      '<td><button class="btn btn-sm btn-primary" onclick="openCustomerDetail(\'' + (customer?.id || '') + '\')">View</button></td>' +
    '</tr>';
  }).join('');

  const customerBalances = customersCache.map(c => {
    const customerInvoices = invoicesCache.filter(i => i.customerId === c.id);
    const invoiced = customerInvoices.reduce((sum, i) => sum + (i.amount || 0), 0);
    const paid = customerInvoices.reduce((sum, i) => sum + getInvoicePaidAmount(i.id), 0);
    return { customer: c, balance: invoiced - paid, invoiced, paid };
  }).filter(c => c.balance > 0.01).sort((a, b) => b.balance - a.balance);

  const outTbody = document.querySelector('#outstandingCustomersTable tbody');
  const noOutstanding = document.getElementById('noOutstanding');

  if (customerBalances.length === 0) {
    outTbody.innerHTML = '';
    noOutstanding.classList.remove('hidden');
    return;
  }
  noOutstanding.classList.add('hidden');

  outTbody.innerHTML = customerBalances.map(({ customer, balance, invoiced, paid }) =>
    '<tr>' +
      '<td>' + customer.code + '</td>' +
      '<td>' + customer.name + '</td>' +
      '<td>' + (customer.phone || '—') + '</td>' +
      '<td class="balance-negative">' + formatCurrency(balance) + '</td>' +
      '<td><button class="btn btn-sm btn-primary" onclick="openCustomerDetail(\'' + customer.id + '\')">View</button></td>' +
    '</tr>'
  ).join('');
}

// --- Customers View ---
function renderCustomers() {
  const tbody = document.querySelector('#customersTable tbody');
  const noCustomers = document.getElementById('noCustomers');

  if (customersCache.length === 0) {
    tbody.innerHTML = '';
    noCustomers.classList.remove('hidden');
    return;
  }
  noCustomers.classList.add('hidden');

  tbody.innerHTML = customersCache.map(customer => {
    const customerInvoices = invoicesCache.filter(i => i.customerId === customer.id);
    const invoiced = customerInvoices.reduce((sum, i) => sum + (i.amount || 0), 0);
    const paid = customerInvoices.reduce((sum, i) => sum + getInvoicePaidAmount(i.id), 0);
    const balance = invoiced - paid;
    const companies = customer.companies ? customer.companies.map(c => c.name).join(', ') : '—';

    const balanceClass = balance > 0.01 ? 'balance-negative' : (balance < -0.01 ? 'balance-positive' : 'balance-zero');

    return '<tr>' +
      '<td><strong>' + customer.code + '</strong></td>' +
      '<td>' + customer.name + '</td>' +
      '<td>' + (customer.phone || '—') + '</td>' +
      '<td>' + (customer.email || '—') + '</td>' +
      '<td>' + companies + '</td>' +
      '<td>' + formatCurrency(invoiced) + '</td>' +
      '<td>' + formatCurrency(paid) + '</td>' +
      '<td class="' + balanceClass + '">' + formatCurrency(balance) + '</td>' +
      '<td>' +
        '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
          '<button class="btn btn-sm btn-primary" onclick="openCustomerDetail(\'' + customer.id + '\')">View</button>' +
          '<button class="btn btn-sm btn-success" onclick="openAddInvoiceModal(\'' + customer.id + '\')">+ Invoice</button>' +
          '<button class="btn btn-sm btn-secondary" onclick="editCustomer(\'' + customer.id + '\')">Edit</button>' +
          '<button class="btn btn-sm btn-danger" onclick="confirmDeleteCustomer(\'' + customer.id + '\')">Delete</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');
}

// --- All Invoices View ---
function renderAllInvoices() {
  const tbody = document.querySelector('#allInvoicesTable tbody');
  const noInvoices = document.getElementById('noInvoices');

  if (invoicesCache.length === 0) {
    tbody.innerHTML = '';
    noInvoices.classList.remove('hidden');
    return;
  }
  noInvoices.classList.add('hidden');

  tbody.innerHTML = invoicesCache.map(inv => {
    const customer = customersCache.find(c => c.id === inv.customerId);
    const paid = getInvoicePaidAmount(inv.id);
    const balance = (inv.amount || 0) - paid;
    const status = getInvoiceStatus(inv.amount || 0, paid);

    return '<tr>' +
      '<td>' + (inv.invoiceNumber || '—') + '</td>' +
      '<td>' + (customer ? customer.code + ' - ' + customer.name : 'Unknown') + '</td>' +
      '<td>' + formatDate(inv.date) + '</td>' +
      '<td>' + (inv.dueDate ? formatDate(inv.dueDate) : '—') + '</td>' +
      '<td>' + formatCurrency(inv.amount) + '</td>' +
      '<td>' + formatCurrency(paid) + '</td>' +
      '<td class="' + (balance > 0.01 ? 'balance-negative' : balance < -0.01 ? 'balance-positive' : 'balance-zero') + '">' + formatCurrency(balance) + '</td>' +
      '<td><span class="badge ' + statusClass(status) + '">' + status + '</span></td>' +
      '<td>' +
        '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
          '<button class="btn btn-sm btn-success" onclick="openPaymentModal(\'' + inv.id + '\')">Payment</button>' +
          '<button class="btn btn-sm btn-secondary" onclick="editInvoice(\'' + inv.id + '\')">Edit</button>' +
          '<button class="btn btn-sm btn-danger" onclick="confirmDeleteInvoice(\'' + inv.id + '\')">Delete</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');
}

// --- Export View ---
function renderExportView() {}

function renderSettings() {
  document.getElementById('companyName').value = settingsCache.companyName || '';
  document.getElementById('companyAddress').value = settingsCache.companyAddress || '';
  document.getElementById('companyPhone').value = settingsCache.companyPhone || '';
  document.getElementById('companyEmail').value = settingsCache.companyEmail || '';
}

// --- Customer Detail Modal ---
window.openCustomerDetail = function(customerId) {
  const customer = customersCache.find(c => c.id === customerId);
  if (!customer) return;

  document.getElementById('customerDetailTitle').textContent = customer.code + ' - ' + customer.name;
  document.getElementById('customerDetailInfo').innerHTML =
    '<strong>Code:</strong> ' + customer.code + ' | ' +
    '<strong>Phone:</strong> ' + (customer.phone || '—') + ' | ' +
    '<strong>Email:</strong> ' + (customer.email || '—');

  const customerInvoices = invoicesCache.filter(i => i.customerId === customerId).sort((a, b) => new Date(b.date) - new Date(a.date));
  const tbody = document.querySelector('#customerInvoicesTable tbody');
  const noInvoices = document.getElementById('noCustomerInvoices');

  if (customerInvoices.length === 0) {
    tbody.innerHTML = '';
    noInvoices.classList.remove('hidden');
  } else {
    noInvoices.classList.add('hidden');
    tbody.innerHTML = customerInvoices.map(inv => {
      const paid = getInvoicePaidAmount(inv.id);
      const balance = (inv.amount || 0) - paid;
      const status = getInvoiceStatus(inv.amount || 0, paid);
      return '<tr>' +
        '<td>' + (inv.invoiceNumber || '—') + '</td>' +
        '<td>' + formatDate(inv.date) + '</td>' +
        '<td>' + (inv.dueDate ? formatDate(inv.dueDate) : '—') + '</td>' +
        '<td>' + formatCurrency(inv.amount) + '</td>' +
        '<td>' + formatCurrency(paid) + '</td>' +
        '<td class="' + (balance > 0.01 ? 'balance-negative' : balance < -0.01 ? 'balance-positive' : 'balance-zero') + '">' + formatCurrency(balance) + '</td>' +
        '<td><span class="badge ' + statusClass(status) + '">' + status + '</span></td>' +
        '<td>' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '<button class="btn btn-sm btn-success" onclick="openPaymentModal(\'' + inv.id + '\')">Payment</button>' +
            '<button class="btn btn-sm btn-secondary" onclick="editInvoice(\'' + inv.id + '\')">Edit</button>' +
            '<button class="btn btn-sm btn-danger" onclick="confirmDeleteInvoice(\'' + inv.id + '\')">Delete</button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  const companiesDiv = document.getElementById('customerCompaniesList');
  if (customer.companies && customer.companies.length > 0) {
    companiesDiv.innerHTML = customer.companies.map(comp =>
      '<div style="background:#f8f9fa; border:1px solid #e0e0e0; border-radius:6px; padding:12px 16px; min-width:200px;">' +
        '<div style="font-weight:600; color:#2c3e50;">' + comp.name + '</div>' +
        '<div style="color:#27ae60; font-weight:700; font-size:18px;">' + (comp.points || 0) + ' pts</div>' +
      '</div>'
    ).join('');
  } else {
    companiesDiv.innerHTML = '<p style="color:#7f8c8d;">No partner companies added.</p>';
  }

  document.getElementById('addInvoiceForCustomerBtn').onclick = () => {
    closeModal('customerDetailModal');
    openAddInvoiceModal(customerId);
  };

  openModal('customerDetailModal');
};

// --- Customer CRUD ---
function editCustomer(customerId) {
  const customer = customersCache.find(c => c.id === customerId);
  if (!customer) return;

  document.getElementById('customerModalTitle').textContent = 'Edit Customer';
  document.getElementById('customerId').value = customer.id;
  document.getElementById('customerCode').value = customer.code;
  document.getElementById('customerCode').readOnly = true;
  document.getElementById('customerName').value = customer.name;
  document.getElementById('customerPhone').value = customer.phone || '';
  document.getElementById('customerEmail').value = customer.email || '';
  document.getElementById('customerCompanies').value = customer.companies ? customer.companies.map(c => c.name).join(', ') : '';

  openModal('customerModal');
}

function confirmDeleteCustomer(customerId) {
  const customer = customersCache.find(c => c.id === customerId);
  if (!customer) return;

  const hasInvoices = invoicesCache.some(i => i.customerId === customerId);
  const msg = hasInvoices
    ? 'Delete "' + customer.name + '" (' + customer.code + ')? This will also delete ' + invoicesCache.filter(i => i.customerId === customerId).length + ' invoice(s) and all related payments.'
    : 'Delete customer "' + customer.name + '" (' + customer.code + ')?';

  confirmAction(msg, () => deleteCustomer(customerId));
}

async function deleteCustomer(customerId) {
  if (!currentUser) return;

  const batch = db.batch();
  const userRef = db.collection('users').doc(currentUser.uid);

  batch.delete(userRef.collection('customers').doc(customerId));

  const customerInvoices = invoicesCache.filter(i => i.customerId === customerId);
  customerInvoices.forEach(inv => {
    batch.delete(userRef.collection('invoices').doc(inv.id));
  });

  const invoiceIds = customerInvoices.map(i => i.id);
  const relatedPayments = paymentsCache.filter(p => invoiceIds.includes(p.invoiceId));
  relatedPayments.forEach(pay => {
    batch.delete(userRef.collection('payments').doc(pay.id));
  });

  await batch.commit();
  showToast('Customer and related data deleted');
}

async function saveCustomer(e) {
  e.preventDefault();
  if (!currentUser) return;

  const id = document.getElementById('customerId').value;
  const code = document.getElementById('customerCode').value.trim().toUpperCase();
  const name = document.getElementById('customerName').value.trim();
  const phone = document.getElementById('customerPhone').value.trim();
  const email = document.getElementById('customerEmail').value.trim();
  const companiesStr = document.getElementById('customerCompanies').value.trim();

  if (!code || !name) {
    alert('Code and Name are required');
    return;
  }

  const existing = customersCache.find(c => c.code === code && c.id !== id);
  if (existing) {
    alert('Customer code already exists');
    return;
  }

  const companies = companiesStr.split(',').map(s => s.trim()).filter(Boolean).map(name => ({
    name: name,
    points: 0
  }));

  const data = { code: code, name: name, phone: phone, email: email, companies: companies, updatedAt: new Date().toISOString() };

  try {
    const userRef = db.collection('users').doc(currentUser.uid);
    if (id) {
      await userRef.collection('customers').doc(id).update(data);
      showToast('Customer updated');
    } else {
      await userRef.collection('customers').add({ ...data, createdAt: new Date().toISOString() });
      showToast('Customer added');
    }
    closeModal('customerModal');
  } catch (error) {
    console.error(error);
    alert('Failed to save customer: ' + error.message);
  }
}

window.openAddInvoiceModal = function(customerId) {
  document.getElementById('invoiceModalTitle').textContent = 'Add Invoice';
  document.getElementById('invoiceId').value = '';
  document.getElementById('invoiceCustomerId').value = customerId || '';
  document.getElementById('invoiceForm').reset();
  document.getElementById('invoiceDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('invoiceDueDate').value = new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0];
  updateInvoiceCustomerSelect(customerId);
  openModal('invoiceModal');
};

function updateInvoiceCustomerSelect(selectedId) {
  const select = document.getElementById('invoiceCustomerSelect');
  const currentVal = select.value;
  select.innerHTML = '<option value="">Select a customer...</option>' +
    customersCache.map(c => '<option value="' + c.id + '"' + (c.id === selectedId ? ' selected' : '') + '>' + c.code + ' - ' + c.name + '</option>').join('');
  if (currentVal && !selectedId) select.value = currentVal;
}

// --- Invoice CRUD ---
function editInvoice(invoiceId) {
  const inv = invoicesCache.find(i => i.id === invoiceId);
  if (!inv) return;

  document.getElementById('invoiceModalTitle').textContent = 'Edit Invoice';
  document.getElementById('invoiceId').value = inv.id;
  document.getElementById('invoiceCustomerId').value = inv.customerId;
  document.getElementById('invoiceNumber').value = inv.invoiceNumber || '';
  document.getElementById('invoiceDate').value = inv.date ? inv.date.split('T')[0] : '';
  document.getElementById('invoiceDueDate').value = inv.dueDate ? inv.dueDate.split('T')[0] : '';
  document.getElementById('invoiceAmount').value = inv.amount || '';
  document.getElementById('invoiceNotes').value = inv.notes || '';
  updateInvoiceCustomerSelect(inv.customerId);

  openModal('invoiceModal');
}

function confirmDeleteInvoice(invoiceId) {
  const inv = invoicesCache.find(i => i.id === invoiceId);
  if (!inv) return;

  const hasPayments = paymentsCache.some(p => p.invoiceId === invoiceId);
  const msg = hasPayments
    ? 'Delete invoice "' + inv.invoiceNumber + '"? This will also delete ' + paymentsCache.filter(p => p.invoiceId === invoiceId).length + ' payment record(s).'
    : 'Delete invoice "' + inv.invoiceNumber + '"?';

  confirmAction(msg, () => deleteInvoice(invoiceId));
}

async function deleteInvoice(invoiceId) {
  if (!currentUser) return;

  const batch = db.batch();
  const userRef = db.collection('users').doc(currentUser.uid);

  batch.delete(userRef.collection('invoices').doc(invoiceId));

  paymentsCache.filter(p => p.invoiceId === invoiceId).forEach(pay => {
    batch.delete(userRef.collection('payments').doc(pay.id));
  });

  await batch.commit();
  showToast('Invoice deleted');
}

async function saveInvoice(e) {
  e.preventDefault();
  if (!currentUser) return;

  const id = document.getElementById('invoiceId').value;
  const customerId = document.getElementById('invoiceCustomerSelect').value || document.getElementById('invoiceCustomerId').value;
  const invoiceNumber = document.getElementById('invoiceNumber').value.trim();
  const date = document.getElementById('invoiceDate').value;
  const dueDate = document.getElementById('invoiceDueDate').value || null;
  const amount = parseFloat(document.getElementById('invoiceAmount').value);
  const notes = document.getElementById('invoiceNotes').value.trim();

  if (!customerId || !invoiceNumber || !date || isNaN(amount)) {
    alert('Please fill all required fields');
    return;
  }

  const data = { customerId: customerId, invoiceNumber: invoiceNumber, date: date, dueDate: dueDate, amount: amount, notes: notes, updatedAt: new Date().toISOString() };

  try {
    const userRef = db.collection('users').doc(currentUser.uid);
    if (id) {
      await userRef.collection('invoices').doc(id).update(data);
      showToast('Invoice updated');
    } else {
      await userRef.collection('invoices').add({ ...data, createdAt: new Date().toISOString() });
      showToast('Invoice added');
    }
    closeModal('invoiceModal');
  } catch (error) {
    console.error(error);
    alert('Failed to save invoice: ' + error.message);
  }
}

// --- Payment CRUD ---
window.openPaymentModal = function(invoiceId) {
  const inv = invoicesCache.find(i => i.id === invoiceId);
  if (!inv) return;

  const customer = customersCache.find(c => c.id === inv.customerId);
  const paid = getInvoicePaidAmount(invoiceId);
  const outstanding = (inv.amount || 0) - paid;

  document.getElementById('paymentModalTitle').textContent = 'Record Payment';
  document.getElementById('paymentInvoiceId').value = invoiceId;
  document.getElementById('paymentInvoiceInfo').value = (inv.invoiceNumber || '') + ' - ' + (customer?.name || 'Unknown') + ' (' + formatCurrency(inv.amount) + ')';
  document.getElementById('paymentOutstanding').value = formatCurrency(outstanding);
  document.getElementById('paymentForm').reset();
  document.getElementById('paymentInvoiceId').value = invoiceId;
  document.getElementById('paymentDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('paymentAmount').max = outstanding.toFixed(2);
  document.getElementById('paymentAmount').placeholder = 'Max: ' + formatCurrency(outstanding);

  openModal('paymentModal');
};

async function savePayment(e) {
  e.preventDefault();
  if (!currentUser) return;

  const invoiceId = document.getElementById('paymentInvoiceId').value;
  const amount = parseFloat(document.getElementById('paymentAmount').value);
  const date = document.getElementById('paymentDate').value;
  const method = document.getElementById('paymentMethod').value;
  const reference = document.getElementById('paymentReference').value.trim();
  const notes = document.getElementById('paymentNotes').value.trim();

  if (!invoiceId || !date || isNaN(amount) || amount <= 0) {
    alert('Please fill all required fields');
    return;
  }

  const inv = invoicesCache.find(i => i.id === invoiceId);
  if (inv) {
    const paid = getInvoicePaidAmount(invoiceId);
    const outstanding = (inv.amount || 0) - paid;
    if (amount > outstanding + 0.01) {
      if (!confirm('Payment (' + formatCurrency(amount) + ') exceeds outstanding (' + formatCurrency(outstanding) + '). Continue?')) return;
    }
  }

  const data = { invoiceId: invoiceId, amount: amount, date: date, method: method, reference: reference, notes: notes, createdAt: new Date().toISOString() };

  try {
    await db.collection('users').doc(currentUser.uid).collection('payments').add(data);
    showToast('Payment recorded');
    closeModal('paymentModal');
  } catch (error) {
    console.error(error);
    alert('Failed to record payment: ' + error.message);
  }
}

// --- Helpers ---
function getInvoicePaidAmount(invoiceId) {
  return paymentsCache
    .filter(p => p.invoiceId === invoiceId)
    .reduce((sum, p) => sum + (p.amount || 0), 0);
}

function getInvoiceStatus(amount, paid) {
  if (paid >= amount - 0.01) return 'paid';
  if (paid > 0.01) return 'partial';
  return 'pending';
}

function statusClass(status) {
  return 'badge-' + status;
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(amount || 0);
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// --- Modals ---
function setupModals() {
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });

  document.getElementById('cancelCustomerBtn').addEventListener('click', () => closeModal('customerModal'));
  document.getElementById('cancelInvoiceBtn').addEventListener('click', () => closeModal('invoiceModal'));
  document.getElementById('cancelPaymentBtn').addEventListener('click', () => closeModal('paymentModal'));
  document.getElementById('closeCustomerDetailBtn').addEventListener('click', () => closeModal('customerDetailModal'));
  document.getElementById('confirmCancelBtn').addEventListener('click', () => closeModal('confirmModal'));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(m => closeModal(m.id));
    }
  });
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
  setTimeout(() => {
    const input = document.querySelector('#' + id + ' input:not([type=hidden]), #' + id + ' select, #' + id + ' textarea');
    if (input) input.focus();
  }, 50);
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'customerModal') {
    document.getElementById('customerForm').reset();
    document.getElementById('customerId').value = '';
    document.getElementById('customerCode').readOnly = false;
    document.getElementById('customerModalTitle').textContent = 'Add Customer';
  }
  if (id === 'invoiceModal') {
    document.getElementById('invoiceForm').reset();
    document.getElementById('invoiceId').value = '';
    document.getElementById('invoiceCustomerId').value = '';
    document.getElementById('invoiceModalTitle').textContent = 'Add Invoice';
  }
  if (id === 'paymentModal') {
    document.getElementById('paymentForm').reset();
  }
  if (id === 'confirmModal') {
    window.confirmCallback = null;
  }
}

let confirmCallback = null;
function confirmAction(message, callback) {
  document.getElementById('confirmMessage').textContent = message;
  confirmCallback = callback;
  openModal('confirmModal');
}

document.getElementById('confirmOkBtn').addEventListener('click', () => {
  if (confirmCallback) {
    confirmCallback();
    confirmCallback = null;
  }
  closeModal('confirmModal');
});

// --- Export/Import ---
function exportCSV(type) {
  let data, filename, headers;

  switch (type) {
    case 'customers':
      data = customersCache.map(c => {
        const invs = invoicesCache.filter(i => i.customerId === c.id);
        const invoiced = invs.reduce((s, i) => s + (i.amount || 0), 0);
        const paid = invs.reduce((s, i) => s + getInvoicePaidAmount(i.id), 0);
        return {
          Code: c.code,
          Name: c.name,
          Phone: c.phone || '',
          Email: c.email || '',
          Companies: c.companies ? c.companies.map(comp => comp.name).join('; ') : '',
          Total_Invoiced: invoiced.toFixed(2),
          Total_Paid: paid.toFixed(2),
          Balance: (invoiced - paid).toFixed(2)
        };
      });
      headers = ['Code', 'Name', 'Phone', 'Email', 'Companies', 'Total_Invoiced', 'Total_Paid', 'Balance'];
      filename = 'customers.csv';
      break;

    case 'invoices':
      data = invoicesCache.map(inv => {
        const customer = customersCache.find(c => c.id === inv.customerId);
        const paid = getInvoicePaidAmount(inv.id);
        return {
          Invoice_Number: inv.invoiceNumber || '',
          Customer_Code: customer?.code || '',
          Customer_Name: customer?.name || '',
          Date: inv.date ? inv.date.split('T')[0] : '',
          Due_Date: inv.dueDate ? inv.dueDate.split('T')[0] : '',
          Amount: (inv.amount || 0).toFixed(2),
          Paid: paid.toFixed(2),
          Balance: ((inv.amount || 0) - paid).toFixed(2),
          Status: getInvoiceStatus(inv.amount || 0, paid),
          Notes: inv.notes || ''
        };
      });
      headers = ['Invoice_Number', 'Customer_Code', 'Customer_Name', 'Date', 'Due_Date', 'Amount', 'Paid', 'Balance', 'Status', 'Notes'];
      filename = 'invoices.csv';
      break;

    case 'payments':
      data = paymentsCache.map(pay => {
        const inv = invoicesCache.find(i => i.id === pay.invoiceId);
        const customer = inv ? customersCache.find(c => c.id === inv.customerId) : null;
        return {
          Payment_ID: pay.id,
          Invoice_Number: inv?.invoiceNumber || '',
          Customer_Code: customer?.code || '',
          Customer_Name: customer?.name || '',
          Date: pay.date ? pay.date.split('T')[0] : '',
          Amount: (pay.amount || 0).toFixed(2),
          Method: pay.method || '',
          Reference: pay.reference || '',
          Notes: pay.notes || ''
        };
      });
      headers = ['Payment_ID', 'Invoice_Number', 'Customer_Code', 'Customer_Name', 'Date', 'Amount', 'Method', 'Reference', 'Notes'];
      filename = 'payments.csv';
      break;
  }

  const csv = [headers.join(','), ...data.map(row => headers.map(h => '"' + String(row[h] || '').replace(/"/g, '""') + '"').join(','))].join('\n');
  downloadBlob(csv, filename, 'text/csv');
  showToast('Exported ' + filename);
}

function exportAll() {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    user: currentUser.email,
    customers: customersCache,
    invoices: invoicesCache,
    payments: paymentsCache,
    settings: settingsCache
  };
  const json = JSON.stringify(backup, null, 2);
  downloadBlob(json, 'invoice-backup-' + new Date().toISOString().split('T')[0] + '.json', 'application/json');
  showToast('Full backup exported');
}

function importData() {
  const file = document.getElementById('importFile').files[0];
  if (!file) {
    alert('Please select a file');
    return;
  }

  if (!confirm('Import will ADD data (not replace). Continue?')) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const backup = JSON.parse(e.target.result);
      if (!backup.customers || !backup.invoices || !backup.payments) {
        alert('Invalid backup file format');
        return;
      }

      if (!currentUser) return;
      const userRef = db.collection('users').doc(currentUser.uid);
      const batch = db.batch();

      for (const c of backup.customers) {
        const exists = customersCache.find(existing => existing.code === c.code);
        if (!exists) {
          const { id, ...data } = c;
          const ref = userRef.collection('customers').doc();
          batch.set(ref, { ...data, createdAt: new Date().toISOString() });
        }
      }

      for (const inv of backup.invoices) {
        const { id, ...data } = inv;
        const ref = userRef.collection('invoices').doc();
        batch.set(ref, { ...data, createdAt: new Date().toISOString() });
      }

      for (const pay of backup.payments) {
        const { id, ...data } = pay;
        const ref = userRef.collection('payments').doc();
        batch.set(ref, { ...data, createdAt: new Date().toISOString() });
      }

      await batch.commit();
      showToast('Data imported successfully');
      document.getElementById('importFile').value = '';
    } catch (error) {
      console.error(error);
      alert('Import failed: ' + error.message);
    }
  };
  reader.readAsText(file);
}

function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type: type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Settings ---
async function changePassword(e) {
  e.preventDefault();
  const current = document.getElementById('currentPassword').value;
  const newPass = document.getElementById('newPassword').value;
  const confirm = document.getElementById('confirmPassword').value;

  if (newPass !== confirm) {
    alert('New passwords do not match');
    return;
  }
  if (newPass.length < 6) {
    alert('Password must be at least 6 characters');
    return;
  }

  try {
    await currentUser.updatePassword(newPass);
    showToast('Password changed successfully');
    document.getElementById('changePasswordForm').reset();
  } catch (error) {
    console.error(error);
    if (error.code === 'auth/requires-recent-login') {
      alert('Please log out and log in again before changing password');
    } else {
      alert('Failed to change password: ' + error.message);
    }
  }
}

async function saveCompanyInfo(e) {
  e.preventDefault();
  if (!currentUser) return;

  const data = {
    companyName: document.getElementById('companyName').value.trim(),
    companyAddress: document.getElementById('companyAddress').value.trim(),
    companyPhone: document.getElementById('companyPhone').value.trim(),
    companyEmail: document.getElementById('companyEmail').value.trim(),
    updatedAt: new Date().toISOString()
  };

  try {
    await db.collection('users').doc(currentUser.uid).collection('settings').doc('company').set(data, { merge: true });
    settingsCache = data;
    showToast('Company info saved');
  } catch (error) {
    console.error(error);
    alert('Failed to save: ' + error.message);
  }
}

async function clearAllData() {
  if (!currentUser) return;

  const userRef = db.collection('users').doc(currentUser.uid);
  const collections = ['customers', 'invoices', 'payments', 'settings'];

  for (const coll of collections) {
    const snap = await userRef.collection(coll).get();
    const batch = db.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }

  showToast('All data cleared');
}

// --- Toast ---
function showToast(message) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.style.cssText =
    'position: fixed; bottom: 24px; right: 24px; z-index: 2000;' +
    'background: #2c3e50; color: white; padding: 16px 24px;' +
    'border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.2);' +
    'font-size: 16px; font-weight: 500; animation: slideIn 0.3s ease;';
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideOut 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

const style = document.createElement('style');
style.textContent =
  '@keyframes slideIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }' +
  '@keyframes slideOut { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(20px); } }';
document.head.appendChild(style);

// --- Expose functions to window for inline onclick ---
window.openCustomerDetail = openCustomerDetail;
window.openAddInvoiceModal = openAddInvoiceModal;
window.openPaymentModal = openPaymentModal;
window.editCustomer = editCustomer;
window.editInvoice = editInvoice;
window.confirmDeleteCustomer = confirmDeleteCustomer;
window.confirmDeleteInvoice = confirmDeleteInvoice;